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
 for y in 0..height {
 let mask_y=region(100.*(y as f32+0.5)/height as f32,p[6] as f32,p[8] as f32,p[9] as f32);
 if mask_y==0.{continue;}
 for x in 0..w {
 let mask=mask_y*region(100.*(x as f32+0.5)/w as f32,p[5] as f32,p[7] as f32,p[9] as f32);
 let index=y*width+w+x;
 let original=frame[index];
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
 for (offset,factor) in neighbors {
 let m=grid[base+offset];
 if m.confidence<=0. || m.confidence*100.<p[4] as f32 {continue;}
 let u=x as isize+m.dx.round() as isize;let v=y as isize+m.dy.round() as isize;
 if u<0||v<0||u>=w as isize||v>=height as isize{continue;}
 let reference=frame[v as usize*width+u as usize];
 if reference[3]<=0.{continue;}
 let mut amount=factor*m.confidence*support;
 if occlusion>0. {
     // Large residuals after local exposure compensation suggest a hidden surface.
     let mut residual=0_f32;
     for k in 0..3 {
         let predicted=original[k]/alpha*m.gain[k]+m.offset[k];
         residual=residual.max((reference[k]/reference[3]-predicted).abs());
     }
     amount*=1.-occlusion*((residual-0.10)/0.25).clamp(0.,1.);
 }
 if protection>0. {
     let peak=|p:Pixel| p[0].max(p[1]).max(p[2])/p[3];
     let l=peak(reference);
     let r=peak(original);
     let highlight=((l.max(r)-0.7)*4.).clamp(0.,1.);
     amount*=1.-protection*highlight*((l-r).abs()*3.).clamp(0.,1.);
 }
 if !shifts.is_empty() {shifts[y*w+x]+=mask*vertical*amount*m.dy;}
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
 for k in 0..3 {
 let output=match p[10] as usize {
 1=>alpha*[1.-weight,weight,0.][k],
 2=>alpha*(0.5+disparity/(2.*(rx*scale).max(1) as f32)),
 3=>delta[k].abs()*4.,
 _=>original[k]+delta[k]
 };
 frame[index][k]=original[k]+mask*(output-original[k]);
 }
 }}
 // Inverse vertical warp of the corrected right eye. Read a whole column
 // before writing it so that output never depends on traversal direction.
 if !shifts.is_empty() {
     let mut column=vec![[0.;4];height];
     for x in 0..w {
         for y in 0..height {column[y]=frame[y*width+w+x];}
         for y in 0..height {
             let shift=shifts[y*w+x];
             if shift==0. {continue;}
             let source=(y as f32-shift).clamp(0.,(height-1) as f32);
             let top=source as usize;
             let bottom=(top+1).min(height-1);
             for k in 0..4 {
                 frame[y*width+w+x][k]=column[top][k]+source.fract()*(column[bottom][k]-column[top][k]);
             }
         }
     }
 }
 0
}
