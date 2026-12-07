//! Frame-local stereo analysis. The host supplies an uncorrected full SBS frame.
//! ScriptUI consumes the result via post-effect sampleImage in a temporary comp.
const MANIFEST: &[u8] = include_bytes!("analysis.json");
type Pixel = [f32; 4];
type Color = [f64; 4];
type Key = [f64; 13];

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

struct Grid {
    w: usize,
    h: usize,
    pixels: Vec<Color>,
}

impl Grid {
    fn sample(frame: &[Pixel], width: usize, height: usize, eye: usize, w: usize, h: usize) -> Self {
        let mut pixels = Vec::with_capacity(w*h);
        for y in 0..h {
            for x in 0..w {
                let mut color = [0.; 4];
                let mut count = 0.;
                for row in y*height/h..(((y+1)*height/h)+1).min(height) {
                    let base = row*width*2 + eye*width;
                    for p in &frame[base+x*width/w..base+(((x+1)*width/w)+1).min(width)] {
                        for k in 0..3 { color[k] += p[k] as f64; }
                        count += 1.;
                    }
                }
                for channel in &mut color[..3] {
                    *channel = (*channel/count*4096.).round()/4096.;
                }
                color[3] = 0.299*color[0]+0.587*color[1]+0.114*color[2];
                pixels.push(color);
            }
        }
        Self { w, h, pixels }
    }

    fn half(&self) -> Self {
        let mut pixels = Vec::new();
        for y in 0..self.h/2 {
            for x in 0..self.w/2 {
                let i = 2*y*self.w+2*x;
                let mut mean = [0.;4];
                for j in [i,i+1,i+self.w,i+self.w+1] {
                    for k in 0..4 { mean[k] += self.pixels[j][k]*0.25; }
                }
                pixels.push(mean);
            }
        }
        Self { w:self.w/2, h:self.h/2, pixels }
    }

    fn score(&self, other:&Grid, a:usize, b:usize) -> f64 {
        let (mut x,mut y,mut xx,mut yy,mut xy) = (0.,0.,0.,0.,0.);
        for row in 0..5 {
            let offset = row*self.w;
            for col in 0..5 {
                let u = self.pixels[a+offset+col-2*self.w-2][3];
                let v = other.pixels[b+offset+col-2*self.w-2][3];
                x+=u; y+=v; xx+=u*u; yy+=v*v; xy+=u*v;
            }
        }
        xx-=x*x/25.;
        yy-=y*y/25.;
        if xx<0.002 || yy<0.002 { return -1.; }
        (xy-x*y/25.)/(xx*yy).sqrt()
    }

    fn matches(&self, right:&Grid, stride:usize) -> Vec<Pair> {
        let (w,h) = (self.w,self.h);
        let rx = (w*15).div_ceil(100);
        let ry = w.div_ceil(20);
        let mut pairs = Vec::new();
        let mut candidates = Vec::new();
        for y in (3..h-3).step_by(stride) {
            'point: for x in (3..w-3).step_by(stride) {
                let a = y*w+x;
                let (mut best,mut bx,mut by) = (-1.,0,0);
                candidates.clear();
                for v in y.saturating_sub(ry).max(3)..=(y+ry).min(h-4) {
                    for u in x.saturating_sub(rx).max(2)..=(x+rx).min(w-3) {
                        let score = self.score(right,a,v*w+u);
                        if score>0.75 { candidates.push((u,v,score)); }
                        if score>best { best=score; bx=u; by=v; }
                    }
                }
                if best<0.85 || candidates.iter().any(|&(u,v,s)|
                    s>best-0.035 && (u.abs_diff(bx)>1 || v.abs_diff(by)>1)) { continue; }
                let b = by*w+bx;
                for row in by.saturating_sub(ry).max(2)..=(by+ry).min(h-3) {
                    for col in bx.saturating_sub(rx).max(2)..=(bx+rx).min(w-3) {
                        if row.abs_diff(y)<=1 && col.abs_diff(x)<=1 { continue; }
                        if self.score(right,row*w+col,b)>best-0.01 { continue 'point; }
                    }
                }
                let refine = |stride| {
                    let low = self.score(right,a,b-stride);
                    let high = self.score(right,a,b+stride);
                    ((high-low)/(2.*(2.*best-low-high)+1e-9)).clamp(-0.5,0.5)
                };
                let dx = if bx>2 && bx<w-3 { refine(1) } else { 0. };
                let dy = refine(w);
                pairs.push(Pair {
                    x:(bx as f64+dx+0.5)/w as f64-0.5,
                    y:(by as f64+dy+0.5-h as f64/2.)/w as f64,
                    target:(y as f64+0.5-h as f64/2.)/w as f64,
                    left:self.pixels[a], right:right.pixels[b],
                    grid:[x as u16,y as u16,((bx as f64+dx)*256.).round() as u16,
                          ((by as f64+dy)*256.).round() as u16],
                });
            }
        }
        pairs
    }
}

#[derive(Clone,Copy)]
struct Pair {
    x:f64, y:f64, target:f64,
    left:Color, right:Color,
    grid:[u16;4],
}

// Refine disparity in source pixels. Keep the left grid anchor and transfer
// the measured displacement so rounding the patch centre introduces no bias.
fn refine_source(frame:&[Pixel], width:usize, height:usize, w:usize, h:usize, p:&mut Pair) -> bool {
    let sx=width as f64/w as f64;
    let sy=height as f64/h as f64;
    let lx=((p.grid[0] as f64+0.5)*sx).floor() as isize;
    let ly=((p.grid[1] as f64+0.5)*sy).floor() as isize;
    let rx=((p.x+0.5)*width as f64).floor() as isize;
    let ry=(p.y*width as f64+height as f64/2.).floor() as isize;
    let radius=(sx*0.75).ceil().clamp(2.,16.) as isize;
    // Sample every other pixel across a 25 x 25 source patch.
    const SIDE:usize=13;
    const HALF:isize=(SIDE-1) as isize;
    const COUNT:f64=(SIDE*SIDE) as f64;
    let margin=radius+HALF+1;
    if lx.min(rx)<margin || ly.min(ry)<margin ||
        lx.max(rx)+margin>=width as isize || ly.max(ry)+margin>=height as isize {return false;}
    let luminance=|x:isize,y:isize| {
        let pixel=frame[y as usize*2*width+x as usize];
        (0.299*pixel[0]+0.587*pixel[1]+0.114*pixel[2]) as f64
    };
    let mut patch=[0.;SIDE*SIDE];
    let mut mean=0.;
    for (i,v) in patch.iter_mut().enumerate() {
        *v=luminance(lx+2*(i%SIDE) as isize-HALF,ly+2*(i/SIDE) as isize-HALF);
        mean+=*v/COUNT;
    }
    let mut energy=0.;
    for v in &mut patch { *v-=mean; energy+=v.powi(2); }
    if energy<0.002 {return false;}
    // Adjacent search windows overlap. Convert the right-eye neighbourhood
    // once, including the one-pixel border needed for subpixel refinement.
    let span=(2*margin+1) as usize;
    let mut tile=Vec::with_capacity(span*span);
    for y in ry-margin..=ry+margin {
        for x in rx-margin..=rx+margin {
            tile.push(luminance(width as isize+x,y));
        }
    }
    let score=|x:isize,y:isize| {
        let (mut sum,mut square,mut cross)=(0.,0.,0.);
        let start=(y-ry+margin-HALF) as usize*span+(x-rx+margin-HALF) as usize;
        for row in 0..SIDE {
            let base=start+2*row*span;
            for col in 0..SIDE {
                let b=tile[base+2*col];
                sum+=b; square+=b*b; cross+=patch[row*SIDE+col]*b;
            }
        }
        cross/(energy*(square-sum*sum/COUNT).max(1e-12)).sqrt()
    };
    let (mut best,mut x,mut y)=(-1.,rx,ry);
    for j in ry-radius..=ry+radius {
        for i in rx-radius..=rx+radius {
            let value=score(i,j);
            if value>best {best=value;x=i;y=j;}
        }
    }
    if best<0.90 || (x-rx).abs()==radius || (y-ry).abs()==radius {return false;}
    let offset=|a:f64,b:f64| ((b-a)/(2.*(2.*best-a-b)+1e-12)).clamp(-0.5,0.5);
    let dx=(x-lx) as f64+offset(score(x-1,y),score(x+1,y));
    let dy=(y-ly) as f64+offset(score(x,y-1),score(x,y+1));
    p.x=(p.grid[0] as f64+0.5)/w as f64-0.5+dx/width as f64;
    p.y=p.target+dy/width as f64;
    p.grid[2]=((p.grid[0] as f64+dx/sx)*256.).round() as u16;
    p.grid[3]=((p.grid[1] as f64+dy/sy)*256.).round() as u16;
    true
}

fn median(mut values:Vec<f64>) -> f64 {
    values.sort_unstable_by(f64::total_cmp);
    (values[values.len()/2]+values[(values.len()-1)/2])*0.5
}

fn enabled(mask:u32,id:usize) -> bool { mask & (1<<(id-1)) != 0 }

fn match_color(points:&[Pair],key:&mut Key,mask:u32) {
    for k in 0..3 {
        let gain_id=7+k;
        let offset_id=10+k;
        if !enabled(mask,gain_id) && !enabled(mask,offset_id) { continue; }
        let samples:Vec<_>=points.iter().map(|p|(p.right[k],p.left[k]))
            .filter(|&(x,y)|x>0.01 && y>0.01 && x<0.99 && y<0.99).collect();
        if samples.len()<6 { continue; }
        let (mut gain,mut offset)=(key[gain_id],key[offset_id]);
        if enabled(mask,gain_id) {
            let mut slopes=Vec::new();
            for (i,&(x,y)) in samples.iter().enumerate() {
                if enabled(mask,offset_id) {
                    for &(u,v) in &samples[..i] {
                        if (x-u).abs()>0.1 { slopes.push((y-v)/(x-u)); }
                    }
                } else if x>0.05 { slopes.push((y-offset)/x); }
            }
            if slopes.len()>=5 { gain=median(slopes).clamp(0.5,2.); }
        }
        if enabled(mask,offset_id) {
            offset=median(samples.iter().map(|&(x,y)|y-gain*x).collect()).clamp(-0.25,0.25);
        }
        let error=|g:f64,o:f64| median(samples.iter().map(|&(x,y)|(g*x+o-y).abs()).collect());
        if error(gain,offset)<error(key[gain_id],key[offset_id]) {
            key[gain_id]=gain;
            key[offset_id]=offset;
        }
    }
}

fn residual(key:&Key,width:f64) -> impl Fn(&Pair)->f64 {
    let (sin,cos)=key[1].to_radians().sin_cos();
    let k=*key;
    move |p| ((width*k[3]*(sin*p.x+cos*p.y)+k[2])/(1.+k[4]*p.x+k[5]*p.y)-width*p.target).abs()
}

struct Fit {
    key:Key,
    good:Vec<Pair>,
    generations:usize,
    seed_error:f64,
}

fn fit(points:&[Pair],width:f64,mask:u32,initial:Key,seed:Option<Key>) -> Option<Fit> {
    if points.len()<10 { return None; }
    let loss=|k:&Key| points.iter().map(residual(k,width)).map(|e|(e*e/9.).ln_1p()).sum::<f64>();
    let mut key=seed.filter(|s|loss(s)<loss(&initial)).unwrap_or(initial);
    let mut steps=[0.,2.,width*0.025,0.04,0.04,0.04];
    let mut best=loss(&key);
    let genes:Vec<_>=(1..=5).filter(|&id|enabled(mask,id)).collect();
    for _ in 0..20 {
        for &id in &genes {
            let center=key[id];
            let mut chosen=center;
            for sign in [-1.,1.] {
                key[id]=center+sign*steps[id];
                let value=loss(&key);
                if value<best {best=value;chosen=key[id];}
            }
            key[id]=chosen;
            steps[id]*=0.72;
        }
    }
    if !genes.is_empty() {
        let numerical=spatial_candidate(points,width,mask,initial);
        if loss(&numerical)<best { key=numerical; }
    }
    let error=residual(&key,width);
    let middle=median(points.iter().map(&error).collect());
    if middle>width*0.005 { return None; }
    let good:Vec<_>=points.iter().copied().filter(|p|error(p)<=(middle*3.).max(3.)).collect();
    if good.len()<8 { return None; }
    let vertical=|k:&Key| good.iter().map(residual(k,width)).sum::<f64>()/good.len() as f64;
    // Match the panel fallback. Bound the preference for simpler transforms in pixels.
    let fitness=|k:&Key| {
        let distortion=(k[3]-1.).abs()+0.25*(k[4].abs()+k[5].abs());
        vertical(k)+(0.004*width*distortion).min(0.1)
    };
    let seed_error=vertical(&key);
    let mut population=vec![(fitness(&key),key)];
    let mut state=42u32;
    let mut random=|| {
        state=state.wrapping_mul(1664525).wrapping_add(1013904223);
        state as f64/4294967296.
    };
    let spread=[0.,0.5,width/200.,0.015,0.025,0.025];
    let low=[0.,-10.,-width*0.12,0.85,-0.2,-0.2];
    let high=[0.,10.,width*0.12,1.15,0.2,0.2];
    let mut generations=0;
    let mut stagnant=0;
    let mut checkpoint=population[0].0;
    while !genes.is_empty() && generations<500 && stagnant<60 && vertical(&population[0].1)>0.15 {
        let mut next:Vec<_>=population.iter().take(5).copied().collect();
        let radius=0.985_f64.powi(generations as i32);
        let parents=population.len().min(5) as f64;
        while next.len()<16 {
            let a=population[(random()*parents) as usize].1;
            let b=population[(random()*parents) as usize].1;
            let mut child=key;
            for &id in &genes {
                let choice=random();
                let mut value=a[id]+random()*(b[id]-a[id]);
                if choice>0.5 { value+=(2.*random()-1.)*spread[id]*radius; }
                else if choice>0.25 { value=if random()<0.5 {a[id]} else {b[id]}; }
                child[id]=value.clamp(low[id],high[id]);
            }
            next.push((fitness(&child),child));
        }
        next.sort_by(|a,b|a.0.total_cmp(&b.0));
        if checkpoint-next[0].0>0.0001 {
            checkpoint=next[0].0;
            stagnant=0;
        } else {
            stagnant+=1;
        }
        population=next;
        generations+=1;
    }
    key=population[0].1;
    match_color(&good,&mut key,mask);
    Some(Fit {key,good,generations,seed_error})
}

fn spatial_candidate(good:&[Pair],width:f64,mask:u32,mut key:Key)->Key {
    let genes:Vec<_>=(1..=5).filter(|&id|enabled(mask,id)).collect();
    let low=[0.,-10.,-width*0.12,0.85,-0.2,-0.2];
    let high=[0.,10.,width*0.12,1.15,0.2,0.2];
    // Reduce the influence of densely textured regions without giving an
    // isolated correspondence more than three times the weight of another.
    let cell=|p:&Pair| {
        let bin=|v:f64| ((v+0.5)*8.).floor().clamp(0.,7.) as usize;
        bin(p.x)+8*bin(p.y)
    };
    let mut counts=[0usize;64];
    for p in good { counts[cell(p)]+=1; }
    let weights:Vec<_>=good.iter().map(|p|1./(counts[cell(p)] as f64).sqrt().min(3.)).collect();
    let score=|k:&Key| good.iter().map(residual(k,width)).zip(&weights)
        .map(|(e,w)|w*(1.+e*e).sqrt()).sum::<f64>();
    let mut best=score(&key);
    // Solve the coupled rotation, scale and perspective increments together.
    // Damping keeps nearly collinear feature sets from producing huge steps.
    let mut damping=0.001;
    for _ in 0..20 {
        let mut normal=[[0.;7];6];
        let (sin,cos)=key[1].to_radians().sin_cos();
        for (p,weight) in good.iter().zip(&weights) {
            let d=1.+key[4]*p.x+key[5]*p.y;
            let y=width*(sin*p.x+cos*p.y);
            let predicted=(key[3]*y+key[2])/d;
            let e=predicted-width*p.target;
            let jac=[0.,(width*key[3]*(cos*p.x-sin*p.y)).to_radians()/d,
                1./d,y/d,-predicted*p.x/d,-predicted*p.y/d];
            let w=weight/(1.+e*e).sqrt();
            for &i in &genes {
                for &j in &genes { normal[i][j]+=w*jac[i]*jac[j]; }
                normal[i][6]-=w*jac[i]*e;
            }
        }
        for &i in &genes { normal[i][i]=normal[i][i]*(1.+damping)+1e-8; }
        for &i in &genes {
            let pivot=normal[i][i];
            for j in i..=6 { normal[i][j]/=pivot; }
            for &row in &genes {
                if row==i { continue; }
                let factor=normal[row][i];
                for j in i..=6 { normal[row][j]-=factor*normal[i][j]; }
            }
        }
        let mut candidate=key;
        for &id in &genes { candidate[id]=(key[id]+normal[id][6]).clamp(low[id],high[id]); }
        let value=score(&candidate);
        if !value.is_finite() || value>=best {
            damping*=10.;
            if damping>1e6 { break; }
            continue;
        }
        damping=(damping/3.).max(1e-8);
        key=candidate;
        if best-value<1e-9 { break; }
        best=value;
    }
    key
}

// These control pairs select the model. Their scores are diagnostics,
// not an independent estimate of accuracy on unseen footage.
fn control_errors(points:&[(usize,Pair)],width:f64,key:&Key)->(f64,f64,f64) {
    let error=residual(key,width);
    let mut values:Vec<_>=points.iter().map(|(_,p)|error(p)).collect();
    values.sort_by(f64::total_cmp);
    let n=values.len();
    (values.iter().sum::<f64>()/n as f64,values[n/2],values[(95*n).div_ceil(100)-1])
}

// Twelve header bytes: magic, payload length and FNV-1a (little endian).
// A newline separates the numeric header from the nine-byte point records.
fn analyze(frame:&[Pixel],width:usize,height:usize,params:&[f64]) -> Vec<u8> {
    // The inspection grid differs from both alignment grids. Measure the
    // observed displacement directly, without solving another transform.
    let inspect=params[1].round()==4096.;
    let w=if inspect {144} else if params[0]>=0.5 {160} else {80};
    let h=2*((height as f64*w as f64/(2.*width as f64)).round() as usize).max(8);
    if h>254 {return b"unsupported aspect".to_vec();}
    let left=Grid::sample(frame,width,height,0,w,h);
    let right=Grid::sample(frame,width,height,1,w,h);
    let mask=params[1].round() as u32;
    let mut initial=[0.;13];
    initial[1..].copy_from_slice(&params[2..14]);
    if inspect {
        let mut points=left.matches(&right,3);
        points.retain_mut(|p| refine_source(frame,width,height,w,h,p));
        return packet(format!("{w},{h},0,0,0"),&initial,points,Vec::new());
    }
    let mut coarse=0;
    let mut seed=None;
    if w==160 {
        let pairs=left.half().matches(&right.half(),3);
        coarse=pairs.len();
        seed=fit(&pairs,width as f64,mask,initial,None).map(|f|f.key);
    }
    let mut pairs=left.matches(&right,3);
    if w>80 {
        let mut refined=pairs.clone();
        refined.retain_mut(|p| refine_source(frame,width,height,w,h,p));
        // Sparse shots otherwise fall back to coarse grid coordinates.
        // Re-sample rather than duplicating the original correspondences.
        if refined.len()<100 {
            let mut dense=left.matches(&right,1);
            dense.retain_mut(|p| refine_source(frame,width,height,w,h,p));
            if dense.len()>refined.len() { refined=dense; }
        }
        if refined.len()>=25 {pairs=refined;}
    }
    let reserve=pairs.len()>=25;
    let (validation,training):(Vec<_>,Vec<_>)=pairs.into_iter().enumerate()
        .partition(|(i,_)|reserve && i%5==2);
    let training:Vec<_>=training.into_iter().map(|(_,p)|p).collect();
    let Some(mut result)=fit(&training,width as f64,mask,initial,seed) else {
        return b"insufficient matches".to_vec();
    };
    if validation.len()>=20 {
        let candidate=spatial_candidate(&result.good,width as f64,mask,result.key);
        let (mean,mid,tail)=control_errors(&validation,width as f64,&result.key);
        let (new_mean,new_mid,new_tail)=control_errors(&validation,width as f64,&candidate);
        if new_mean<=mean && new_mid<=mid+0.05 && new_tail<=tail+0.05
            && new_mean+0.2*new_tail<mean+0.2*tail {
            result.key=candidate;
        }
    }
    packet(format!("{w},{h},{coarse},{},{}",result.generations,result.seed_error),
        &result.key,result.good,validation)
}

fn packet(mut header:String,key:&Key,good:Vec<Pair>,validation:Vec<(usize,Pair)>)->Vec<u8> {
    for value in &key[1..] { header.push_str(&format!(",{value}")); }
    header.push('\n');
    let mut bytes=header.into_bytes();
    let mut append=|point:Pair,kind:u8| {
        bytes.push(kind);
        for value in point.grid {bytes.extend(value.to_le_bytes());}
    };
    for point in good {append(point,0);}
    for (_,point) in validation {append(point,1);}
    bytes
}

#[no_mangle]
pub unsafe extern "C" fn ec_render(pixels:*mut f32,width:usize,height:usize,params:*const f64,
    count:usize,_time:f64,_preview:f64)->i32 {
    if count<14 || width<4 || width%2!=0 || height<2 || pixels.is_null() || params.is_null() {return 1;}
    let frame=std::slice::from_raw_parts_mut(pixels.cast::<Pixel>(),width*height);
    let params=std::slice::from_raw_parts(params,count);
    let payload=analyze(frame,width/2,height,params);
    let hash=payload.iter().fold(2166136261u32,|h,b|(h ^ *b as u32).wrapping_mul(16777619));
    let mut bytes=b"ECS1".to_vec();
    bytes.extend((payload.len() as u32).to_le_bytes());
    bytes.extend(hash.to_le_bytes());
    bytes.extend(payload);
    if bytes.len()>width/2*(height/2)*3 {return 1;}
    bytes.resize(bytes.len().div_ceil(3)*3,0);
    // Constant 2x2 blocks avoid interpolation at the sample center.
    for (i,rgb) in bytes.chunks_exact(3).enumerate() {
        let pos=(i/(width/2))*2*width+(i%(width/2))*2;
        let color=[rgb[0] as f32/255.,rgb[1] as f32/255.,rgb[2] as f32/255.,1.];
        for offset in [0,1,width,width+1] {frame[pos+offset]=color;}
    }
    0
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn spatial_fit_recovers_height_and_rotation_without_touching_locked_channels() {
        let mut key=[0.;13];
        key[3]=1.;
        key[6]=12.;
        let mut points=Vec::new();
        for i in -4..=4 {
            for j in -2..=2 {
                let x=i as f64/10.;
                let y=j as f64/10.;
                let angle=0.4_f64.to_radians();
                let target=angle.sin()*x+angle.cos()*y+3./1920.;
                points.push(Pair{x,y,target,left:[0.;4],right:[0.;4],grid:[0;4]});
            }
        }
        let fitted=spatial_candidate(&points,1920.,3,key);
        assert!((fitted[1]-0.4).abs()<0.001);
        assert!((fitted[2]-3.).abs()<0.001);
        assert_eq!(fitted[3..],key[3..]);
    }

    #[test]
    fn source_refinement_separates_disparity_from_height() {
        let mut frame=vec![[0.;4];320*80];
        for y in 0..77 {
            for x in 0..155 {
                let value=((x*37+y*71+x*y*13)%251) as f32/251.;
                frame[y*320+x]=[value;4];
                frame[(y+3)*320+160+x+5]=[value;4];
            }
        }
        let mut point=Pair {
            x:0.04,y:0.02,target:0.0125,left:[0.;4],right:[0.;4],grid:[20,10,0,0],
        };
        assert!(refine_source(&frame,160,80,40,20,&mut point));
        assert!(((point.x-0.0125)*160.-5.).abs()<0.15);
        assert!(((point.y-point.target)*160.-3.).abs()<0.15);
        frame.fill([0.;4]);
        assert!(!refine_source(&frame,160,80,40,20,&mut point));
    }
}

