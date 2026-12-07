const MANIFEST: &[u8] = include_bytes!("preview.json");
#[no_mangle]
pub extern "C" fn ec_api_version() -> i32 { 1 }
#[no_mangle]
pub extern "C" fn ec_manifest_ptr() -> *const u8 { MANIFEST.as_ptr() }
#[no_mangle]
pub extern "C" fn ec_manifest_len() -> usize { MANIFEST.len() }

thread_local! {
    static BUFFER: std::cell::RefCell<Vec<u64>> = Default::default();
}

#[no_mangle]
pub extern "C" fn ec_alloc(bytes: usize) -> *mut u64 {
    BUFFER.with(|storage| {
        let mut buffer = storage.borrow_mut();
        buffer.resize(bytes.div_ceil(8), 0);
        buffer.as_mut_ptr()
    })
}

// Sample both eyes around their own optical centers, without crossing the seam.
fn crop_stereo(frame: &mut [[f32;4]], width: usize, height: usize, zoom: f64, shift: [f64;2]) {
    if zoom <= 1.0 || width % 2 != 0 { return; }
    let eye = width / 2;
    let source = frame.to_vec();
    let axis = |pos: usize, size: usize, offset: f64| {
        let center = (size - 1) as f64 * 0.5;
        let sample = (center + offset*size as f64 + (pos as f64 - center) / zoom)
            .clamp(0.0, 2.0*center);
        (sample as usize, sample.fract() as f32)
    };
    for y in 0..height {
        let (sy,fy) = axis(y,height,shift[1]);
        let next_y = (sy+1).min(height-1);
        for x in 0..eye {
            let (sx,fx) = axis(x,eye,shift[0]);
            let next_x = (sx+1).min(eye-1);
            for offset in [0,eye] {
                let top = sy*width+offset;
                let bottom = next_y*width+offset;
                for k in 0..4 {
                    let a = source[top+sx][k]*(1.0-fx)+source[top+next_x][k]*fx;
                    let b = source[bottom+sx][k]*(1.0-fx)+source[bottom+next_x][k]*fx;
                    frame[y*width+offset+x][k] = a*(1.0-fy)+b*fy;
                }
            }
        }
    }
}

// Inverse radial projection on a padded, isolated eye. Fit both axes at
// their midpoints, where the required source extent is greatest.
fn rectify(frame: &mut [[f32;4]], width: usize, height: usize, strength: f64, fraction: f64, optics: [f64;4]) {
    let source = frame.to_vec();
    let radius = width as f64 * fraction / 2.0;
    let aspect = height as f64 / (2.0 * radius);
    let fit = (1.0-strength).sqrt() / fraction;
    let scale = fit.max((1.0-strength*aspect*aspect).max(0.0).sqrt());
    let cx = (width as f64-1.0)/2.0+2.*radius*optics[0];
    let cy = (height as f64-1.0)/2.0+height as f64*optics[1];
    for y in 0..height {
        let dy = y as f64-cy;
        for x in 0..width {
            let dx = x as f64-cx;
            let divisor = (scale*scale+strength*(dx*dx+dy*dy)/(radius*radius)).sqrt();
            let nx=dx/(radius*divisor);
            let ny=dy/(radius*divisor);
            let r2=nx*nx+ny*ny;
            let tx=2.*optics[2]*nx*ny+optics[3]*(r2+2.*nx*nx);
            let ty=optics[2]*(r2+2.*ny*ny)+2.*optics[3]*nx*ny;
            let u=(cx+radius*(nx+tx)).clamp(0.,(width-1) as f64);
            let v=(cy+radius*(ny+ty)).clamp(0.,(height-1) as f64);
            let left = u as usize;
            let right = (left+1).min(width-1);
            let top = v as usize*width;
            let bottom = (v as usize+1).min(height-1)*width;
            let fx = u.fract() as f32;
            let fy = v.fract() as f32;
            for channel in 0..4 {
                let row = |base:usize| source[base+left][channel]*(1.0-fx)+source[base+right][channel]*fx;
                frame[y*width+x][channel] = row(top)*(1.0-fy)+row(bottom)*fy;
            }
        }
    }
}

include!("depth.rs");

fn disparity(frame: &mut [[f32;4]], stride: usize, height: usize, swap: bool) {
    let w=stride/2;
    let left=if swap {w} else {0};
    let gray=luminance(frame);
    let grid=DepthGrid::measure(&gray,stride,height,left);
    let margin=(w/50).max(8) as f32;
    for y in 0..height {
        for x in 0..w {
            let tint=match grid.offsets[grid.index(x,y)] {
                None=>[0.;3],
                Some(d) if d.abs()<=0.75=>[0.,0.65,0.],
                Some(d) if d>0.=>[0.,0.18,0.85],
                Some(d) if x as f32+d<margin || (w-x) as f32<=margin=>[1.,0.55,0.],
                _=>[0.85,0.,0.],
            };
            let i=y*stride+x;
            let base=gray[i+left].clamp(0.,1.)*0.42;
            frame[i]=[(base+tint[0]).min(1.),(base+tint[1]).min(1.),(base+tint[2]).min(1.),1.];
        }
    }
}

// Experimental full-width SBS pass. Both views move toward their midpoint.
// Keep the full frame available behind the independently animated letterbox mask.
fn depth_effect(frame:&mut [[f32;4]],stride:usize,height:usize,p:&[f64]) {
    let grids=(p[7]>0. || (p[8]>0. && p[9]==2.)).then(|| {
        let gray=luminance(frame);
        [0,stride/2].map(|eye|DepthGrid::measure(&gray,stride,height,eye))
    });
    apply_depth(frame,stride,height,p,grids.as_ref());
}

// The preview composition crops the left half of the full stereo layer.
#[no_mangle]
pub unsafe extern "C" fn ec_render(pixels: *mut f32, width: usize, height: usize,
    params: *const f64, count: usize, _time: f64, _preview: f64) -> i32 {
    if count < 2 || width < 2 || height == 0 { return 1; }
    let mode = *params as usize;
    let swap = *params.add(1) > 0.5;
    let frame = std::slice::from_raw_parts_mut(pixels.cast::<[f32;4]>(), width * height);
    if mode == 15 {
        if count<22 {return 1;}
        let parity=(*params.add(21)>0.5) as usize;
        if height<2 {return 0;}
        for y in (1-parity..height).step_by(2) {
            let above=if y==0 {1} else {y-1};
            let below=if y+1==height {above} else {y+1};
            for x in 0..width {
                for c in 0..4 {
                    frame[y*width+x][c]=(frame[above*width+x][c]+frame[below*width+x][c])*0.5;
                }
            }
        }
        return 0;
    }
    if mode == 14 {
        if count<17 || width%2!=0 {return 1;}
        depth_effect(frame,width,height,std::slice::from_raw_parts(params,count));
        return 0;
    }
    if mode == 13 { disparity(frame,width,height,swap); return 0; }
    if mode == 12 {
        if count < 5 { return 1; }
        let mut optics=[0.;4];
        if count>=21 {for i in 0..4 {optics[i]=*params.add(17+i)/100.;}}
        rectify(frame,width,height,(*params.add(3)/100.0).clamp(0.0,0.95),
            (*params.add(4)/100.0).clamp(0.01,1.0),optics);
        return 0;
    }
    if mode == 11 {
        if count < 3 { return 1; }
        let shift = if count >= 7 { [*params.add(5)/100.0,*params.add(6)/100.0] } else { [0.0;2] };
        crop_stereo(frame,width,height,*params.add(2)/100.0,shift);
        return 0;
    }
    let w = width / 2;
    let packed = if mode >= 7 { frame.to_vec() } else { Vec::new() };
    for y in 0..height {
        for x in 0..w {
            let i = y * width + x;
            let (left,right) = if swap { (frame[i+w],frame[i]) } else { (frame[i],frame[i+w]) };
            let mut output = left;
            match mode {
                0 => output = [left[0],right[1],right[2],left[3].max(right[3])],
                1 | 2 => {
                    for k in 0..3 {
                        output[k] = if mode == 1 { (left[k]+right[k])*0.5 }
                            else { (left[k]-right[k]).abs() };
                    }
                    output[3] = left[3].max(right[3]);
                }
                3 => (),
                4 => output = right,
                5 => if y % 2 == 1 { output = right; },
                6 => if x % 2 == 1 { output = right; },
                7..=10 => {
                    let horizontal = mode == 7 || mode == 9;
                    let mut sx = if horizontal { x*2 } else { x };
                    let mut sy = if horizontal { y } else { y*2 };
                    let second = if horizontal { sx >= w } else { sy >= height };
                    sx %= w;
                    sy %= height;
                    if mode == 7 { sy = (2*y).wrapping_sub(height/2); }
                    if mode == 8 { sx = (2*x).wrapping_sub(w/2); }
                    output = if sx < w && sy < height {
                        packed[sy*width + sx + if second != swap { w } else { 0 }]
                    } else { [0.,0.,0.,1.] };
                }
                _ => return 1,
            }
            frame[i] = output;
        }
    }
    0
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shifted_crop_samples_each_eye_without_crossing_the_seam() {
        let mut frame = vec![[0.;4]; 16];
        for (i, pixel) in frame.iter_mut().enumerate() {
            pixel[0] = (i % 8) as f32;
        }
        crop_stereo(&mut frame,8,2,2.0,[0.125,0.0]);
        assert_eq!(frame[0][0],1.25);
        assert_eq!(frame[4][0],5.25);
        crop_stereo(&mut frame,8,2,2.0,[0.5,0.0]);
        assert!(frame[3][0] < 4.0);
        assert!(frame[4][0] >= 4.0);
    }

    #[test]
    fn legacy_three_parameter_crop_keeps_the_centre() {
        let mut frame = [[0f32;4];8];
        frame[1][0]=1.0;
        let params=[11.0,0.0,200.0];
        let result=unsafe { ec_render(frame.as_mut_ptr().cast(),4,2,params.as_ptr(),3,0.,1.) };
        assert_eq!(result,0);
        assert_eq!(frame[0][0],0.1875);
    }
}

#[test]
fn depth_sign_swap_window_and_unknown() {
    let mut source = vec![[0.;4];128*8];
    for y in 0..8 {
        for x in 0..64 {
            let v = ((x*37+y*73+x*y*17+x*x*13)%101) as f32/101.;
            source[y*128+x] = [v,v,v,1.];
        }
    }
    for shift in [0,4] {
        for y in 0..8 {
            for x in 0..64-shift { source[y*128+64+x]=source[y*128+x+shift]; }
        }
        let mut image=source.clone();
        disparity(&mut image,128,8,false);
        let p=image[32];
        if shift==0 { assert!(p[1]>p[0]); continue; }
        assert!(p[0]>p[1] && p[1]==p[2]);
        assert!(image[8][0]>image[8][1] && image[8][1]>image[8][2]);
        disparity(&mut source,128,8,true);
        assert!(source[32][2]>source[32][0]);
    }
    source.fill([0.5;4]);
    disparity(&mut source,128,8,false);
    assert_eq!(source[0][0],source[0][1]);
    assert_eq!(source[0][1],source[0][2]);
}

#[test]
fn separate_fields_and_frame_break_preserve_each_eye() {
    let mut frame=vec![[0.;4];32*16];
    for y in 0..16 {
        for x in 0..32 {frame[y*32+x]=[(y%2) as f32,(x/16) as f32,1.,1.];}
    }
    for parity in [0.,1.] {
        let mut image=frame.clone();
        let mut params=[0.;22];
        params[0]=15.;
        params[21]=parity;
        unsafe {ec_render(image.as_mut_ptr().cast(),32,16,params.as_ptr(),22,0.,1.);}
        assert!(image.iter().all(|p|p[0]==parity as f32));
    }
    let mut params=[0.;22];
    params[8]=25.;
    params[9]=1.;
    params[10]=25.;
    params[11]=75.;
    params[14]=30.;
    params[15]=50.;
    depth_effect(&mut frame,32,16,&params);
    assert_eq!(frame[4][2],1.);
    assert_eq!(frame[12][2],0.);
    assert_eq!(frame[20][2],0.);
    assert_eq!(frame[28][1],1.);
    assert_eq!(frame[8*32][2],1.);
}

#[test]
fn compression_reduces_disparity_on_a_textured_plane() {
    let mut frame=vec![[0.;4];256*32];
    for y in 0..32 {
        for x in 0..128 {
            let v=((x*37+y*73+x*y*17+x*x*13)%101) as f32/101.;
            frame[y*256+x]=[v,v,v,1.];
            if x>=4 {frame[y*256+128+x-4]=[v,v,v,1.];}
        }
    }
    let mut params=[0.;22];
    params[7]=50.;
    depth_effect(&mut frame,256,32,&params);
    let other=correspondence(&luminance(&frame),256,0,64,16,8).unwrap();
    assert!((other-62.).abs()<0.3);
}
