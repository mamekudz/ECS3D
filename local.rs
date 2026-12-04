// Local photometric matching on a full side-by-side frame.
// Disparities locate reference samples only. The output retains right-eye geometry.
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
        Self {width:width.div_ceil(scale),height:height.div_ceil(scale),rgb,light}
    }

    fn correlation(&self, other:&Eye, a:usize, b:usize) -> f32 {
        let mut sx=0.; let mut sy=0.; let mut xx=0.; let mut yy=0.; let mut xy=0.;
        for row in 0..5 {
            let i=a+row*self.width-2*self.width-3;
            let j=b+row*self.width-2*self.width-3;
            for col in 0..7 {
                let x=self.light[i+col]; let y=other.light[j+col];
                sx+=x; sy+=y; xx+=x*x; yy+=y*y; xy+=x*y;
            }
        }
        let vx=xx-sx*sx/35.; let vy=yy-sy*sy/35.;
        if vx<0.0005 || vy<0.0005 { return -1.; }
        (xy-sx*sy/35.)/(vx*vy).sqrt()
    }

    fn locate(&self, other:&Eye, x:usize, y:usize, rx:usize, ry:usize) -> Option<(usize,usize,f32)> {
        let a=y*self.width+x;
        if self.rgb[a][3]<=0. {return None;}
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
}

#[derive(Clone,Copy,Default)]
struct Match {
    dx:f32, dy:f32, confidence:f32, gain:[f32;3], offset:[f32;3]
}

fn correspondence(left:&Eye,right:&Eye,x:usize,y:usize,rx:usize,ry:usize,scale:f32)->Match {
    let Some((u,v,forward))=right.locate(left,x,y,rx,ry) else {return Match::default()};
    let Some((back_x,back_y,reverse))=left.locate(right,u,v,rx,ry) else {return Match::default()};
    if x.abs_diff(back_x)>1 || y.abs_diff(back_y)>1 {return Match::default();}
    let mut result=Match {dx:(u as f32-x as f32)*scale,dy:(v as f32-y as f32)*scale,
        confidence:forward.min(reverse),..Match::default()};
    for k in 0..3 {
        let (target,tv)=left.moments(u,v,k);
        let (source,sv)=right.moments(x,y,k);
        let gain=((tv+0.001)/(sv+0.001)).sqrt().clamp(0.65,1.55);
        result.gain[k]=gain;
        result.offset[k]=(target-gain*source).clamp(-0.22,0.22);
    }
    result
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
 if count<11 || pixels.is_null() || params.is_null(){return 1;}
 let w=width/2;
 if width%2!=0 || w<7 || height<5{return 0;}
 let frame=std::slice::from_raw_parts_mut(pixels.cast::<Pixel>(),width*height);
 let p=std::slice::from_raw_parts(params,count);
 let scale=w.div_ceil(400);
 let left=Eye::reduce(frame,w,height,0,scale);
 let right=Eye::reduce(frame,w,height,w,scale);
 if left.width<7 || left.height<5{return 0;}
 let rx=(left.width as f64*p[2]/100.).ceil() as usize;
 let ry=(p[3]/scale as f64).ceil() as usize;
 let step=5;
 let cols=left.width.div_ceil(step)+1;
 let rows=left.height.div_ceil(step)+1;
 let mut grid=Vec::with_capacity(rows*cols);
 for j in 0..rows {
 for i in 0..cols {
 grid.push(correspondence(&left,&right,(i*step).clamp(3,left.width-4),(j*step).clamp(2,left.height-3),rx,ry,scale as f32));
 }}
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
 for (offset,factor) in [(0,(1.-a)*(1.-b)),(1,a*(1.-b)),(cols,(1.-a)*b),(cols+1,a*b)] {
 let m=grid[base+offset];
 if m.confidence<=0. || m.confidence*100.<p[4] as f32 {continue;}
 let u=x as isize+m.dx as isize;let v=y as isize+m.dy as isize;
 if u<0||v<0||u>=w as isize||v>=height as isize{continue;}
 let reference=frame[v as usize*width+u as usize];
 if reference[3]<=0.{continue;}
 let amount=factor*m.confidence;
 weight+=amount;disparity+=amount*m.dx;
 for k in 0..3 {
 let adjusted=original[k]+p[0] as f32*0.01*(original[k]*(m.gain[k]-1.)+alpha*m.offset[k]);
 let target=adjusted+p[1] as f32*0.01*(reference[k]*alpha/reference[3]-adjusted);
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
 0
}
