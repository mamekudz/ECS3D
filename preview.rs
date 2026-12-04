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
fn crop_stereo(frame: &mut [[f32;4]], width: usize, height: usize, zoom: f64) {
    if zoom <= 1.0 || width % 2 != 0 { return; }
    let eye = width / 2;
    let source = frame.to_vec();
    let axis = |pos: usize, size: usize| {
        let center = (size - 1) as f64 * 0.5;
        let sample = center + (pos as f64 - center) / zoom;
        (sample as usize, sample.fract() as f32)
    };
    for y in 0..height {
        let (sy,fy) = axis(y,height);
        let next_y = (sy+1).min(height-1);
        for x in 0..eye {
            let (sx,fx) = axis(x,eye);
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

// The preview composition crops the left half of the full stereo layer.
#[no_mangle]
pub unsafe extern "C" fn ec_render(pixels: *mut f32, width: usize, height: usize,
    params: *const f64, count: usize, _time: f64, _preview: f64) -> i32 {
    if count < 2 || width < 2 || height == 0 { return 1; }
    let mode = *params as usize;
    let swap = *params.add(1) > 0.5;
    let frame = std::slice::from_raw_parts_mut(pixels.cast::<[f32;4]>(), width * height);
    if mode == 11 {
        if count < 3 { return 1; }
        crop_stereo(frame,width,height,*params.add(2)/100.0);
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
