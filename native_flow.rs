use super::{fit_match, Eye, Match, Pixel};

#[cfg(ecs_gpu)]
pub(super) fn gpu_matches(left:&Eye, right:&Eye, grid:[usize;5]) -> Option<Vec<Pixel>> {
    #[cfg(not(ecs_portable))]
    extern "C" {
        fn ecs_match(code:*const u8, length:usize, geometry:*const u32,
                     left:*const Pixel, right:*const Pixel, output:*mut Pixel) -> i32;
    }
    #[cfg(not(ecs_portable))]
    const SHADER:&[u8] = include_bytes!(env!("ECS3D_SHADER"));
    let [cols,rows,step,rx,ry] = grid;
    let geometry = [left.width,left.height,cols,rows,step,rx,ry,0].map(|v|v as u32);
    if left.light.len().max(cols*rows) > u32::MAX as usize/16 {return None;}
    let pack = |eye:&Eye| -> Vec<Pixel> {
        (0..eye.light.len()).map(|i| {
            let (sum,variance)=eye.statistics[i];
            [eye.light[i],sum,variance,eye.rgb[i][3]]
        }).collect()
    };
    let first=pack(left);
    let second=pack(right);
    #[cfg(ecs_portable)]
    { super::portable_gpu::render(&geometry,&first,&second) }
    #[cfg(not(ecs_portable))]
    {
    let mut output=vec![[0.;4];cols*rows];
    let ok=unsafe {ecs_match(SHADER.as_ptr(),SHADER.len(),geometry.as_ptr(),
                             first.as_ptr(),second.as_ptr(),output.as_mut_ptr())};
    if ok==0 {None} else {Some(output)}
    }
}

pub(super) fn parallel_rows<T: Send>(grid: &mut [T], cols: usize, fill: impl Fn(usize, &mut [T]) + Sync) {
    let workers = std::thread::available_parallelism().map_or(1, usize::from).min(8);
    let band = (grid.len() / cols).div_ceil(workers);
    std::thread::scope(|scope| {
        for (index, cells) in grid.chunks_mut(band * cols).enumerate() {
            let render = &fill;
            scope.spawn(move || render(index * band, cells));
        }
    });
}

fn partner(x: usize, y: usize, sample: Match, scale: usize, eye: &Eye) -> Option<(usize, usize)> {
    let u = x.checked_add_signed((sample.dx / scale as f32).round() as isize)?;
    let v = y.checked_add_signed((sample.dy / scale as f32).round() as isize)?;
    (u >= 3 && u < eye.width - 3 && v >= 2 && v < eye.height - 2).then_some((u, v))
}

// Check the reverse displacement independently around the expected return point.
pub(super) fn inconsistency(left: &Eye, right: &Eye, x: usize, y: usize, sample: Match, scale: usize) -> f32 {
    let Some((u, v)) = partner(x, y, sample, scale, left) else { return 1.; };
    let source = v * left.width + u;
    if left.statistics[source].1 < 0.0005 { return 1.; }
    let mut best = (-1., x, y);
    for row in y.saturating_sub(2).max(2)..=(y+2).min(right.height-3) {
        for col in x.saturating_sub(2).max(3)..=(x+2).min(right.width-4) {
            let score = left.correlation(right, source, row*right.width+col);
            if score > best.0 { best = (score, col, row); }
        }
    }
    let (dx, dy) = left.refine(right, source, best.2*right.width+best.1);
    let error_x = best.1 as f32 + dx - u as f32 + sample.dx / scale as f32;
    let error_y = best.2 as f32 + dy - v as f32 + sample.dy / scale as f32;
    ((error_x.hypot(error_y)-0.35)/0.9).clamp(0.,1.)
}

fn track(current: &Eye, adjacent: &Eye, x: usize, y: usize) -> Option<(usize, usize, f32)> {
    let (u,v,forward) = current.locate(adjacent,x,y,4,4)?;
    let (a,b,reverse) = adjacent.locate(current,u,v,4,4)?;
    if x.abs_diff(a)>1 || y.abs_diff(b)>1 { return None; }
    Some((u,v,forward.min(reverse)))
}

// Follow both eyes separately, then check that the tracked pair still agrees.
// Never average image pixels or horizontal disparity across time.
fn tracked_match(current: (&Eye,&Eye), adjacent: (&Eye,&Eye), x:usize, y:usize,
                 sample:Match, scale:usize) -> Option<Match> {
    let (u,v) = partner(x,y,sample,scale,current.0)?;
    let (a,b,right_score) = track(current.1,adjacent.1,x,y)?;
    let (c,d,left_score) = track(current.0,adjacent.0,u,v)?;
    let score = adjacent.1.correlation(adjacent.0,b*adjacent.1.width+a,d*adjacent.0.width+c);
    if score < 0.7 { return None; }
    let mut result = fit_match(adjacent.0,adjacent.1,a,b,c,d,score.min(left_score).min(right_score),scale as f32);
    let change = (sample.dx-result.dx).hypot(sample.dy-result.dy)/scale as f32;
    result.confidence *= (1.-change/3.).clamp(0.,1.);
    (result.confidence>0.).then_some(result)
}

pub(super) fn smooth(left:&Eye,right:&Eye,grid:&mut [Match],cols:usize,step:usize,scale:usize,
                     width:usize,height:usize,frames:[Option<&[Pixel]>;2],strength:f32) {
    let valid = grid.iter().filter(|m|m.confidence>0.).count();
    if valid==0 {return;}
    let mut sums = vec![Match::default();grid.len()];
    for frame in frames.iter().flatten() {
        let l = Eye::reduce(frame,width,height,0,scale);
        let r = Eye::reduce(frame,width,height,width,scale);
        let mut tracks = vec![Match::default(); grid.len()];
        parallel_rows(&mut tracks, cols, |start, cells| {
            for (index, target) in cells.iter_mut().enumerate() {
                let sample = grid[start * cols + index];
                if sample.confidence <= 0. { continue; }
                let x = (index % cols * step).clamp(3, left.width - 4);
                let y = ((start + index / cols) * step).clamp(2, left.height - 3);
                *target = tracked_match((left,right),(&l,&r),x,y,sample,scale).unwrap_or_default();
            }
        });
        // Reject cuts and large camera jumps with little surviving correspondence.
        if tracks.iter().filter(|m| m.confidence > 0.).count() * 5 < valid { continue; }
        for ((sum, found), current) in sums.iter_mut().zip(tracks).zip(grid.iter()) {
            if found.confidence <= 0. { continue; }
            let weight = strength*found.confidence;
            sum.confidence += weight;
            sum.dy += weight*found.dy;
            // Reject transient colour changes independently of vertical tracking.
            // Compare the two fitted curves at shadows and highlights.
            let mut change=0_f32;
            for k in 0..3 {
                let offset=found.offset[k]-current.offset[k];
                let gain=found.gain[k]-current.gain[k];
                change=change.max((offset+0.2*gain).abs()).max((offset+0.8*gain).abs());
            }
            let color_weight=weight*(1.-(change-0.04)/0.16).clamp(0.,1.);
            for k in 0..3 {
                sum.gain[k] += color_weight*(found.gain[k]-current.gain[k]);
                sum.offset[k] += color_weight*(found.offset[k]-current.offset[k]);
            }
        }
    }
    for (sample,sum) in grid.iter_mut().zip(sums) {
        if sum.confidence==0. {continue;}
        let weight = 1.+sum.confidence;
        sample.dy = (sample.dy+sum.dy)/weight;
        for k in 0..3 {
            sample.gain[k] += sum.gain[k]/weight;
            sample.offset[k] += sum.offset[k]/weight;
        }
    }
}

#[test]
fn temporal_filter_reduces_vertical_noise_without_changing_depth() {
    let width = 48;
    let height = 36;
    let mut frame = Vec::new();
    for y in 0..height {
        for x in 0..2*width {
            let u = if x < width { x } else { x - width + 3 };
            let light = 0.5 + 0.4 * ((u*7 + y*y + u*y) as f32).sin();
            frame.push([light,light,light,1.]);
        }
    }
    let left = Eye::reduce(&frame,width,height,0,1);
    let right = Eye::reduce(&frame,width,height,width,1);
    let mut grid = vec![Match { dx:3., dy:0.4, confidence:1., ..Match::default() }; width*height];
    smooth(&left,&right,&mut grid,width,1,1,width,height,[Some(&frame),Some(&frame)],1.);
    let center = grid[18*width+24];
    assert!(center.dy.abs() < 0.2);
    assert_eq!(center.dx,3.);
    // The adjacent fit has unit gain. The deliberately different current
    // colour curve must survive even though the vertical match is reliable.
    assert_eq!(center.gain,[0.;3]);
    for sample in &mut grid {
        sample.gain=[0.98;3];
    }
    smooth(&left,&right,&mut grid,width,1,1,width,height,[Some(&frame),Some(&frame)],1.);
    assert!(grid[18*width+24].gain[0]>0.98);
    assert!(inconsistency(&left,&right,24,18,center,1) < 0.1);
    let wrong = Match { dx:5., ..center };
    assert!(inconsistency(&left,&right,24,18,wrong,1) > 0.9);
}
