// Local stereo matching. Horizontal displacement is reserved for reference lookup.
const MANIFEST: &[u8] = include_bytes!("local.json");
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

type Pixel = [f32;4];

// Keep fractional disparities through the final lookup. Interpolate premultiplied
// RGBA and clamp the footprint to the reference half of the stereo frame.
fn reference_pixel(rows: &[&[Pixel]], width: usize, height: usize,
                   x: f32, y: f32) -> Option<Pixel> {
    if !(x >= -0.5 && x < width as f32 - 0.5 && y >= -0.5 && y < height as f32 - 0.5) {
        return None;
    }
    let x = x.clamp(0., (width - 1) as f32);
    let y = y.clamp(0., (height - 1) as f32);
    let left = x as usize;
    let top = y as usize;
    let right = (left + 1).min(width - 1);
    let bottom = (top + 1).min(height - 1);
    let a = rows[top][left];
    let fx = x - left as f32;
    let fy = y - top as f32;
    if fx == 0. && fy == 0. { return Some(a); }
    let b = rows[top][right];
    let c = rows[bottom][left];
    let d = rows[bottom][right];
    Some(std::array::from_fn(|k| {
        let upper = a[k] + fx * (b[k] - a[k]);
        let lower = c[k] + fx * (d[k] - c[k]);
        upper + fy * (lower - upper)
    }))
}

#[test]
fn fractional_reference_preserves_alpha_and_eye_boundary() {
    let frame = [[0.;4], [1.;4], [9.;4], [9.;4],
                 [0.5;4], [0.5;4], [9.;4], [9.;4]];
    let rows = [&frame[..2], &frame[4..6]];
    assert_eq!(reference_pixel(&rows,2,2,0.25,0.5),Some([0.375;4]));
    assert_eq!(reference_pixel(&rows,2,2,1.4,0.),Some([1.;4]));
    assert_eq!(reference_pixel(&rows,2,2,1.6,0.),None);
}

struct Eye {
    width: usize,
    height: usize,
    rgb: Vec<Pixel>,
    light: Vec<f32>,
    statistics: Vec<(f32, f32)>,
}

impl Eye {
    fn reduce(frame: &[Pixel], width: usize, height: usize, offset: usize, scale: usize) -> Self {
        let mut rgb = Vec::new();
        let mut light = Vec::new();
        for y in (0..height).step_by(scale) {
            for x in (0..width).step_by(scale) {
                let mut sum = [0.0;4];
                for row in y..(y+scale).min(height) {
                    let start = row*width*2+offset+x;
                    for pixel in &frame[start..start+scale.min(width-x)] {
                        for k in 0..4 { sum[k]+=pixel[k]; }
                    }
                }
                let alpha=sum[3];
                if alpha>0.0 { for v in &mut sum[..3] { *v/=alpha; } }
                rgb.push(sum);
                light.push(0.2126*sum[0]+0.7152*sum[1]+0.0722*sum[2]);
            }
        }
        let width = width.div_ceil(scale);
        let height = height.div_ceil(scale);
        // Each patch participates in many searches. Keep the original summation
        // order so the cached variances give the same scores near the threshold.
        let mut statistics = vec![(0., 0.); light.len()];
        for y in 2..height.saturating_sub(2) {
            for x in 3..width.saturating_sub(3) {
                let mut sum = 0.;
                let mut squares = 0.;
                for row in y-2..=y+2 {
                    let start = row*width+x-3;
                    for &value in &light[start..start+7] {
                        sum += value;
                        squares += value*value;
                    }
                }
                statistics[y*width+x] = (sum, squares-sum*sum/35.);
            }
        }
        Self {width,height,rgb,light,statistics}
    }

    fn correlation(&self, other:&Eye, a:usize, b:usize) -> f32 {
        let (sx,vx) = self.statistics[a];
        let (sy,vy) = other.statistics[b];
        if vy<0.0005 { return -1.; }
        let mut xy=0.;
        for row in 0..5 {
            let i=a+row*self.width-2*self.width-3;
            let j=b+row*self.width-2*self.width-3;
            let left = &self.light[i..i+7];
            let right = &other.light[j..j+7];
            for col in 0..7 { xy += left[col]*right[col]; }
        }
        (xy-sx*sy/35.)/(vx*vy).sqrt()
    }

    fn locate(&self, other:&Eye, x:usize, y:usize, rx:usize, ry:usize) -> Option<(usize,usize,f32)> {
        let a=y*self.width+x;
        if self.rgb[a][3]<=0. || self.statistics[a].1<0.0005 {return None;}
        let mut best=(-1.0,0,0);
        let mut second=-1.0_f32;
        for v in y.saturating_sub(ry).max(2)..=(y+ry).min(self.height-3) {
            for u in x.saturating_sub(rx).max(3)..=(x+rx).min(self.width-4) {
                let b=v*self.width+u;
                if other.rgb[b][3]<=0. {continue;}
                let score=self.correlation(other,a,b);
                let separate=u.abs_diff(best.1)>2 || v.abs_diff(best.2)>1;
                if score>best.0 {
                    if separate {second=second.max(best.0);}
                    best=(score,u,v);
                } else if separate {second=second.max(score);}
            }
        }
        let confidence=((best.0-0.55)/0.4).clamp(0.,1.)*((best.0-second)/0.08).clamp(0.,1.);
        if confidence<=0. {None} else {Some((best.1,best.2,confidence))}
    }

    fn moments(&self,x:usize,y:usize,k:usize)->(f32,f32) {
        let mut sum=0.; let mut square=0.; let mut count=0.;
        for row in y-2..=y+2 {
            for col in x-3..=x+3 {
                let p=self.rgb[row*self.width+col];
                if p[3]>0. {sum+=p[k];square+=p[k]*p[k];count+=1.;}
            }
        }
        let mean=sum/count;
        (mean,(square/count-mean*mean).max(0.))
    }

    // One Lucas-Kanade step around the mutually verified integer match.
    // Remove the mean brightness difference before fitting the displacement.
    fn refine(&self, other:&Eye, a:usize, b:usize) -> (f32,f32) {
        let mut mean=0.;
        for row in 0..3 {
            for col in 0..5 {
                let i=a+row*self.width+col-self.width-2;
                let j=b+row*self.width+col-self.width-2;
                mean+=self.light[i]-other.light[j];
            }
        }
        mean/=15.;
        let (mut xx,mut xy,mut yy,mut xt,mut yt)=(0.,0.,0.,0.,0.);
        for row in 0..3 {
            for col in 0..5 {
                let i=a+row*self.width+col-self.width-2;
                let j=b+row*self.width+col-self.width-2;
                let gx=(other.light[j+1]-other.light[j-1])*0.5;
                let gy=(other.light[j+self.width]-other.light[j-self.width])*0.5;
                let residual=self.light[i]-other.light[j]-mean;
                xx+=gx*gx;
                xy+=gx*gy;
                yy+=gy*gy;
                xt+=gx*residual;
                yt+=gy*residual;
            }
        }
        let det=xx*yy-xy*xy;
        if det<1e-8 {return (0.,0.);}
        (((yy*xt-xy*yt)/det).clamp(-0.5,0.5),((xx*yt-xy*xt)/det).clamp(-0.5,0.5))
    }
}

#[derive(Clone,Copy,Default)]
struct Match {
    dx:f32, dy:f32, confidence:f32, gain:[f32;3], offset:[f32;3]
}

fn correspondence(left:&Eye,right:&Eye,x:usize,y:usize,rx:usize,ry:usize,scale:f32)->Match {
    let Some((u,v,forward))=right.locate(left,x,y,rx,ry) else {return Match::default()};
    let Some((back_x,back_y,reverse))=left.locate(right,u,v,rx,ry) else {return Match::default()};
    if x.abs_diff(back_x)>1 || y.abs_diff(back_y)>1 {return Match::default();}
    fit_match(left,right,x,y,u,v,forward.min(reverse),scale)
}

fn fit_match(left:&Eye,right:&Eye,x:usize,y:usize,u:usize,v:usize,confidence:f32,scale:f32)->Match {
    let (sub_x,sub_y)=right.refine(left,y*right.width+x,v*left.width+u);
    let mut result=Match {dx:(u as f32-x as f32+sub_x)*scale,dy:(v as f32-y as f32+sub_y)*scale,
        confidence,..Match::default()};
    for k in 0..3 {
        let (target,tv)=left.moments(u,v,k);
        let (source,sv)=right.moments(x,y,k);
        let gain=((tv+0.001)/(sv+0.001)).sqrt().clamp(0.65,1.55);
        result.gain[k]=gain;
        result.offset[k]=(target-gain*source).clamp(-0.22,0.22);
    }
    result
}

// Disagreement between nearby horizontal disparities indicates a possible
// depth boundary. Fade corrections there without changing horizontal position.
fn depth_support(grid:&[Match], neighbors:&[(usize,f32);4], threshold:f32, scale:f32)->f32 {
    let mut weight = 0.;
    let mut mean = 0.;
    let mut variance = 0.;
    for &(offset, factor) in neighbors {
        let sample = grid[offset];
        if sample.confidence <= 0. || sample.confidence*100. < threshold || factor <= 0. {continue;}
        let contribution = factor*sample.confidence;
        let disparity = sample.dx/scale;
        let difference = disparity-mean;
        weight += contribution;
        mean += difference*contribution/weight;
        variance += contribution*difference*(disparity-mean);
    }
    if weight == 0. {return 0.;}
    // Half support at two analysis pixels of weighted standard deviation.
    1. / (1. + variance.max(0.)/(4.*weight))
}

#[test]
fn depth_edges_reduce_support_only_for_conflicting_valid_matches() {
    let neighbors = [(0,0.25),(1,0.25),(2,0.25),(3,0.25)];
    let mut grid = [Match {confidence:1.,dx:8.,..Match::default()};4];
    assert_eq!(depth_support(&grid,&neighbors,45.,1.),1.);
    grid[0].dx = -8.;
    assert!(depth_support(&grid,&neighbors,45.,1.) < 0.1);
    grid[0].confidence = 0.2;
    assert_eq!(depth_support(&grid,&neighbors,45.,1.),1.);
}

// Test whether two locally plausible depths explain the observed colour as
// a transparent mixture. A single good match takes precedence at opaque edges.
fn mixed_surface(a:[f32;3], b:[f32;3]) -> f32 {
    let mut length=0.;
    let mut projection=0.;
    let mut nearest_a=0.;
    let mut nearest_b=0.;
    for k in 0..3 {
        let direction=b[k]-a[k];
        length+=direction*direction;
        projection-=a[k]*direction;
        nearest_a+=a[k]*a[k];
        nearest_b+=b[k]*b[k];
    }
    let nearest=nearest_a.min(nearest_b);
    if length<0.01 || nearest<0.0025 {return 0.;}
    let fraction=(projection/length).clamp(0.,1.);
    let residual=(nearest_a-2.*projection*fraction+length*fraction*fraction).max(0.);
    let improvement=(1.-residual/nearest).clamp(0.,1.);
    let balance=4.*fraction*(1.-fraction);
    balance*improvement*((0.01-residual)/0.01).clamp(0.,1.)
}

#[test]
fn distinguish_mixed_surfaces_from_opaque_and_unmatched_pixels() {
    let a=[0.4,0.,-0.4];
    let b=[-0.4,0.,0.4];
    assert!(mixed_surface(a,b)>0.99);
    assert_eq!(mixed_surface(a,[0.;3]),0.);
    assert_eq!(mixed_surface(a,[0.,0.4,0.]),0.);
}

// A reflection can change hue without changing peak brightness. Compare the
// reference against the locally exposure-corrected prediction, including chroma.
fn mismatch(target: Pixel, reference: Pixel, m: Match, edges:f32, highlights:f32, occlusion:f32) -> f32 {
    let mut low=f32::INFINITY;
    let mut high=f32::NEG_INFINITY;
    let mut peak=0_f32;
    let inv_target=1./target[3];
    let inv_reference=1./reference[3];
    for k in 0..3 {
        let predicted=target[k]*inv_target*m.gain[k]+m.offset[k];
        let observed=reference[k]*inv_reference;
        peak=peak.max(predicted).max(observed);
        let difference=observed-predicted;
        low=low.min(difference);
        high=high.max(difference);
    }
    let residual=high.abs().max(low.abs());
    let hidden=((residual-0.10)/0.25).clamp(0.,1.);
    let chroma=((high-low-0.08)/0.32).clamp(0.,1.);
    let bright=((peak-0.65)/0.3).clamp(0.,1.);
    (hidden*edges.max(occlusion)).max(highlights*chroma.max(bright*hidden))
}

#[test]
fn protect_view_dependent_color_but_allow_exposure_matching() {
    let mut m=Match {gain:[1.;3],offset:[0.;3],..Match::default()};
    let red=[0.8,0.2,0.2,1.];
    let blue=[0.2,0.2,0.8,1.];
    assert_eq!(mismatch(red,blue,m,0.,1.,0.),1.);
    assert_eq!(mismatch(red,blue,m,1.,0.,0.),1.);
    assert_eq!(mismatch(red,blue,m,0.,0.,0.),0.);
    m.gain=[1.5;3];
    assert_eq!(mismatch([0.6,0.6,0.6,1.],[0.9,0.9,0.9,1.],m,1.,1.,1.),0.);
}

fn region(pos:f32,center:f32,size:f32,feather:f32)->f32 {
    if size<=0. {return 0.;}
    if size>=100. {return 1.;}
    let distance=size*0.5-(pos-center).abs();
    let t=(distance/(size*feather/100.).max(0.0001)).clamp(0.,1.);
    t*t*(3.-2.*t)
}

#[no_mangle]
pub unsafe extern "C" fn ec_render(pixels:*mut f32,width:usize,height:usize,params:*const f64,count:usize,_time:f64,_preview:f64)->i32 {
    render(pixels,width,height,params,count,[std::ptr::null();2])
}

#[cfg(not(target_arch="wasm32"))]
mod native_flow;
#[cfg(not(target_arch="wasm32"))]
mod native_depth;
#[cfg(ecs_portable)]
mod portable_gpu;

#[cfg(not(target_arch="wasm32"))]
#[no_mangle]
pub unsafe extern "C" fn ec_render_native(pixels:*mut f32,width:usize,height:usize,params:*const f64,count:usize,
    previous:*const Pixel,next:*const Pixel)->i32 {
    render(pixels,width,height,params,count,[previous,next])
}

unsafe fn render(pixels:*mut f32,width:usize,height:usize,params:*const f64,count:usize,_neighbors:[*const Pixel;2])->i32 {
 if count<11 || pixels.is_null() || params.is_null(){return 1;}
 let w=width/2;
 if width%2!=0 || w<7 || height<5{return 0;}
 let frame=std::slice::from_raw_parts_mut(pixels.cast::<Pixel>(),width*height);
 let p=std::slice::from_raw_parts(params,count);
 #[cfg(not(target_arch="wasm32"))]
 if p.get(19)==Some(&1.) && count>=31 {return native_depth::render(frame,width,height,p);}
 let vertical=p.get(11).copied().unwrap_or(0.) as f32*0.01;
 let density=p.get(12).copied().unwrap_or(0.) as usize;
 let protection=p.get(13).copied().unwrap_or(0.) as f32*0.01;
 let edge_protection=(p.get(14).copied().unwrap_or(0.) as f32*0.01).clamp(0.,1.);
 if p[7]<=0. || p[8]<=0. || (p[10]==0. && p[0]==0. && p[1]==0. && vertical==0.) {
     return 0;
 }
 let strength=p[0] as f32*0.01;
 let detail=p[1] as f32*0.01;
 let scale=w.div_ceil(400);
 let left=Eye::reduce(frame,w,height,0,scale);
 let right=Eye::reduce(frame,w,height,w,scale);
 if left.width<7 || left.height<5{return 0;}
 let rx=(left.width as f64*p[2]/100.).ceil() as usize;
 let ry=(p[3]/scale as f64).ceil() as usize;
 let step=match density {1=>3,2=>2,_=>5};
 #[cfg(not(target_arch="wasm32"))]
 let step=if p.get(15)==Some(&1.) {1} else {step};
 let occlusion=(p.get(16).copied().unwrap_or(0.) as f32*0.01).clamp(0.,1.);
 let mut shifts=if vertical>0. && p[10]==0. {vec![0_f32;w*height]} else {Vec::new()};
 let cols=left.width.div_ceil(step)+1;
 let rows=left.height.div_ceil(step)+1;
 #[cfg(ecs_gpu)]
 let gpu = {
     let mode=p.get(18).copied().unwrap_or(0.) as usize;
     let matches=if mode==2 || (mode==0 && step==1) {
         native_flow::gpu_matches(&left,&right,[cols,rows,step,rx,ry])
     } else {None};
     if mode==2 && matches.is_none() {return 2;}
     matches
 };
 #[cfg(not(ecs_gpu))]
 let gpu:Option<Vec<Pixel>>=None;
 let mut grid=vec![Match::default(); rows*cols];
 let fill = |start:usize, cells:&mut [Match]| {
     for (index, cell) in cells.iter_mut().enumerate() {
         let x = (index % cols * step).clamp(3, left.width-4);
         let y = ((start + index / cols) * step).clamp(2, left.height-3);
         *cell = if let Some(matches)=&gpu {
             let [u,v,confidence,_]=matches[start*cols+index];
             let (u,v)=(u as usize,v as usize);
             if confidence>0. && u>=3 && u<left.width-3 && v>=2 && v<left.height-2 {
                 fit_match(&left,&right,x,y,u,v,confidence,scale as f32)
             } else {Match::default()}
         } else {
             correspondence(&left,&right,x,y,rx,ry,scale as f32)
         };
         #[cfg(not(target_arch="wasm32"))]
         if occlusion>0. && cell.confidence>0. {
             cell.confidence *= 1.-occlusion*native_flow::inconsistency(&left,&right,x,y,*cell,scale);
         }
     }
 };
 #[cfg(target_arch="wasm32")]
 fill(0, &mut grid);
 #[cfg(not(target_arch="wasm32"))]
 native_flow::parallel_rows(&mut grid, cols, fill);
 #[cfg(not(target_arch="wasm32"))]
 if let Some(&amount) = p.get(17).filter(|&&value|value>0.) {
     let frames = _neighbors.map(|ptr| {
         if ptr.is_null() {None} else {Some(std::slice::from_raw_parts(ptr,width*height))}
     });
     native_flow::smooth(&left,&right,&mut grid,cols,step,scale,w,height,frames,(amount as f32/100.).min(1.));
 }
 // Split each SBS row once. Workers share the reference eye and own disjoint
 // target and shift rows, so even UHD needs no additional frame copy.
 let mut references=Vec::with_capacity(height);
 let mut targets=Vec::with_capacity(height);
 let mut shift_rows=shifts.chunks_mut(w);
 for row in frame.chunks_exact_mut(width) {
     let (reference,target)=row.split_at_mut(w);
     references.push(&*reference);
     targets.push((target,shift_rows.next()));
 }
 let render=|start:usize, rows:&mut [(&mut [Pixel],Option<&mut [f32]>)]| {
     for (offset,(target,shift)) in rows.iter_mut().enumerate() {
         let y=start+offset;
         let mask_y=region(100.*(y as f32+0.5)/height as f32,p[6] as f32,p[8] as f32,p[9] as f32);
         if mask_y==0.{continue;}
         for x in 0..w {
             let mask=mask_y*region(100.*(x as f32+0.5)/w as f32,p[5] as f32,p[7] as f32,p[9] as f32);
             let original=target[x];
             let alpha=original[3];
             if mask==0. || alpha<=0.{continue;}
             let gx=x as f32/(step*scale) as f32;
             let gy=y as f32/(step*scale) as f32;
             let base=gy as usize*cols+gx as usize;
             let a=gx.fract();let b=gy.fract();
             let mut weight=0.;let mut disparity=0.;let mut delta=[0.;3];
             let neighbors=[(0,(1.-a)*(1.-b)),(1,a*(1.-b)),(cols,(1.-a)*b),(cols+1,a*b)];
             let mut support=1.;
             if edge_protection>0. {
                 support-=edge_protection*(1.-depth_support(&grid[base..],&neighbors,p[4] as f32,scale as f32));
             }
             let mut near=(f32::NEG_INFINITY,[0.;3]);
             let mut far=(f32::INFINITY,[0.;3]);
             let inspect_layers=support<0.99;
             let mut shift_delta=0.;
             for (offset,factor) in neighbors {
                 if factor==0. {continue;}
                 let m=grid[base+offset];
                 if m.confidence<=0. || m.confidence*100.<p[4] as f32 {continue;}
                 let Some(reference)=reference_pixel(&references,w,height,x as f32+m.dx,y as f32+m.dy) else {continue;};
                 if reference[3]<=0.{continue;}
                 if inspect_layers && factor*m.confidence>0.04 {
                     let error=std::array::from_fn(|k| {
                         (reference[k]/reference[3]-m.offset[k])/m.gain[k].max(0.01)-original[k]/alpha
                     });
                     if m.dx>near.0 {near=(m.dx,error);}
                     if m.dx<far.0 {far=(m.dx,error);}
                 }
                 let mut amount=factor*m.confidence*support;
                 if occlusion>0. || protection>0. || support<1. {
                     amount*=1.-mismatch(original,reference,m,1.-support,protection,occlusion);
                     if amount<=0. {continue;}
                 }
                 shift_delta+=amount*m.dy;
                 weight+=amount;disparity+=amount*m.dx;
                 for k in 0..3 {
                     let adjusted=original[k]+strength*(original[k]*(m.gain[k]-1.)+alpha*m.offset[k]);
                     let target=if detail>0. {
                         adjusted+detail*(reference[k]*alpha/reference[3]-adjusted)
                     } else {
                         adjusted
                     };
                     delta[k]+=amount*(target-original[k]);
                 }
             }
             if inspect_layers && near.0-far.0>scale as f32 {
                 let keep=1.-edge_protection*mixed_surface(near.1,far.1);
                 weight*=keep;
                 disparity*=keep;
                 shift_delta*=keep;
                 for channel in &mut delta {*channel*=keep;}
             }
             if let Some(row)=shift.as_deref_mut() {row[x]=mask*vertical*shift_delta;}
             for k in 0..3 {
                 let output=match p[10] as usize {
                     1=>alpha*[1.-weight,weight,0.][k],
                     2=>alpha*(0.5+disparity/(2.*(rx*scale).max(1) as f32)),
                     3=>delta[k].abs()*4.,
                     _=>original[k]+delta[k]
                 };
                 target[x][k]=original[k]+mask*(output-original[k]);
             }
         }
     }
 };
 #[cfg(not(target_arch="wasm32"))]
 native_flow::parallel_rows(&mut targets,1,render);
 #[cfg(target_arch="wasm32")]
 render(0,&mut targets);
 // Copy narrow strips before warping. Consecutive pixels share cache lines,
 // and each strip contains every source row needed by the inverse mapping.
 if !shifts.is_empty() {
     const STRIP:usize=32;
     let mut source=vec![[0.;4];height*STRIP];
     for start in (0..w).step_by(STRIP) {
         let count=(w-start).min(STRIP);
         for y in 0..height {
             let index=y*width+w+start;
             source[y*STRIP..y*STRIP+count].copy_from_slice(&frame[index..index+count]);
         }
         for y in 0..height {
             for x in 0..count {
                 let shift=shifts[y*w+start+x];
                 if shift==0. {continue;}
                 let row=(y as f32-shift).clamp(0.,(height-1) as f32);
                 let top=row as usize;
                 let bottom=(top+1).min(height-1);
                 for k in 0..4 {
                     let a=source[top*STRIP+x][k];
                     let b=source[bottom*STRIP+x][k];
                     frame[y*width+w+start+x][k]=a+row.fract()*(b-a);
                 }
             }
         }
     }
 }
 0
}
