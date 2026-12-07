use super::Pixel;
use std::sync::{Arc,Mutex};

include!("depth.rs");

struct Cached {
    width:usize,
    scale:usize,
    processor:usize,
    pixels:Vec<Pixel>,
    grids:Arc<[DepthGrid;2]>,
}
static LAST:Mutex<Option<Cached>>=Mutex::new(None);

#[cfg(ecs_gpu)]
fn gpu(source:&super::Eye,target:&super::Eye)->Option<DepthGrid>{
    let (w,h)=(source.width,source.height);
    let (cols,rows)=(w.div_ceil(STEP),h.div_ceil(STEP));
    // The shader searches from its right input into its left input.
    let matches=super::native_flow::gpu_matches(target,source,[cols,rows,0,(w/16).max(8),0])?;
    let offsets=matches.iter().enumerate().map(|(i,m)|{
        if m[2]<0.55{return None}
        let x=(i%cols*STEP+2).clamp(3,w-4);
        let y=(i/cols*STEP+2).clamp(3,h-4);
        let u=m[0] as usize;
        if u<3 || u>w-4{return None}
        let (dx,_)=source.refine(target,y*w+x,y*w+u);
        Some(u as f32-x as f32+dx)
    }).collect();
    Some(DepthGrid{cols,rows,offsets})
}

fn measure(frame:&[Pixel],width:usize,height:usize,scale:usize,processor:usize)->Option<[DepthGrid;2]>{
    let w=width/2;
    let (sw,sh)=(w.div_ceil(scale),height.div_ceil(scale));
    let mut result=None;
    #[cfg(ecs_gpu)]
    if processor!=1 && sw>=7 && sh>=7 {
        let left=super::Eye::reduce(frame,w,height,0,scale);
        let right=super::Eye::reduce(frame,w,height,w,scale);
        result=gpu(&left,&right).zip(gpu(&right,&left)).map(|(a,b)|[a,b]);
    }
    if processor==2 && result.is_none(){return None}
    let pair=result.take().unwrap_or_else(||{
        let gray=if scale==1 {luminance(frame)} else {
            let eyes=[0,w].map(|eye|super::Eye::reduce(frame,w,height,eye,scale));
            let mut values=Vec::with_capacity(sw*sh*2);
            for y in 0..sh {
                for eye in &eyes { values.extend_from_slice(&eye.light[y*sw..(y+1)*sw]); }
            }
            values
        };
        [0,sw].map(|eye|DepthGrid::measure(&gray,2*sw,sh,eye))
    });
    if scale==1{return Some(pair)}
    let (cols,rows)=(w.div_ceil(STEP),height.div_ceil(STEP));
    Some(pair.map(|small|{
        let offsets=(0..cols*rows).map(|i|{
            let x=(i%cols*STEP+2) as f32/scale as f32;
            let y=(i/cols*STEP+2) as f32/scale as f32;
            Some(small.shift(x,y)*scale as f32)
        }).collect();
        DepthGrid{cols,rows,offsets}
    }))
}

pub(super) fn render(frame:&mut [Pixel],width:usize,height:usize,p:&[f64])->i32{
    let mut controls=[0.;17];
    controls[7..].copy_from_slice(&p[20..30]);
    let processor=p[18] as usize;
    let scale=if p[30]==1. {2}else{1};
    let mut grids=None;
    if controls[7]>0. || (controls[8]>0. && controls[9]==2.) {
        if let Ok(cache)=LAST.lock(){
            if let Some(old)=cache.as_ref(){
                if old.width==width && old.scale==scale && old.processor==processor && old.pixels==frame {
                    grids=Some(old.grids.clone());
                }
            }
        }
        if grids.is_none(){
            let Some(pair)=measure(frame,width,height,scale,processor) else{return 2};
            let pair=Arc::new(pair);
            if frame.len()<=8_388_608 {
                if let Ok(mut cache)=LAST.lock(){
                    *cache=Some(Cached{width,scale,processor,pixels:frame.to_vec(),grids:pair.clone()});
                }
            }
            grids=Some(pair);
        }
    }
    apply_depth(frame,width,height,&controls,grids.as_deref());
    0
}
