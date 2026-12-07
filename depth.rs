// Compare small patches along an epipolar line. Normalization tolerates
// different exposure. Reject weak texture and competing matches.
fn correspondence(gray: &[f32], stride: usize, eye: usize, x: usize, y: usize,
                  radius: usize) -> Option<f32> {
    let w = stride/2;
    let other = w-eye;
    let mut reference = [0.;49];
    let mut sum = 0.;
    for (k,value) in reference.iter_mut().enumerate() {
        *value = gray[(y-3+k/7)*stride+eye+x-3+k%7];
        sum += *value;
    }
    let mut energy = 0.;
    for value in &mut reference {
        *value -= sum/49.;
        energy += *value * *value;
    }
    if energy < 0.002 { return None; }
    let first = x.saturating_sub(radius).max(3);
    let last = (x+radius).min(w-4);
    let mut scores = Vec::with_capacity(last-first+1);
    let mut best = (0.,x);
    for candidate in first..=last {
        let (mut total,mut square,mut dot) = (0.,0.,0.);
        for row in 0..7 {
            let start = (y-3+row)*stride+other+candidate-3;
            for col in 0..7 {
                let value = gray[start+col];
                total += value;
                square += value*value;
                dot += value*reference[row*7+col];
            }
        }
        let variance = square-total*total/49.;
        let score = if variance>0.002 { dot/(energy*variance).sqrt() } else { 0. };
        scores.push(score);
        if score>best.0 { best=(score,candidate); }
    }
    if best.0<0.78 || scores.iter().enumerate().any(|(i,s)|
        (first+i).abs_diff(best.1)>2 && *s>best.0-0.055) { return None; }
    let i = best.1-first;
    let mut offset = 0.;
    if i>0 && i+1<scores.len() {
        let curvature = 2.*scores[i]-scores[i-1]-scores[i+1];
        if curvature>0.0001 {
            offset = (0.5*(scores[i+1]-scores[i-1])/curvature).clamp(-0.5,0.5);
        }
    }
    Some(best.1 as f32+offset)
}

const STEP: usize = 4;

struct DepthGrid {
    cols: usize,
    rows: usize,
    // Signed displacement from this eye to its partner, in pixels.
    offsets: Vec<Option<f32>>,
}

impl DepthGrid {
    fn measure(gray: &[f32], stride: usize, height: usize, eye: usize) -> Self {
        let w=stride/2;
        let cols=w.div_ceil(STEP);
        let rows=height.div_ceil(STEP);
        let mut offsets=vec![None;cols*rows];
        let radius=(w/16).max(8);
        if w>=7 && height>=7 {
            let fill = |start:usize, band:&mut [Option<f32>]| {
              for (index,line) in band.chunks_mut(cols).enumerate() {
                let row=start+index;
                let y=(row*STEP+STEP/2).clamp(3,height-4);
                for col in 0..cols {
                    let x=(col*STEP+STEP/2).clamp(3,w-4);
                    let Some(other)=correspondence(gray,stride,eye,x,y,radius) else {continue};
                    let partner=other.round() as usize;
                    if let Some(back)=correspondence(gray,stride,w-eye,partner,y,radius) {
                        if (back-x as f32).abs()<=1.25 {
                            line[col]=Some(other-x as f32);
                        }
                    }
                }
              }
            };
            #[cfg(target_arch="wasm32")]
            fill(0,&mut offsets);
            #[cfg(not(target_arch="wasm32"))]
            {
                let workers=std::thread::available_parallelism().map_or(1,usize::from).min(8);
                let lines=rows.div_ceil(workers);
                std::thread::scope(|scope|{
                    for (index,band) in offsets.chunks_mut(lines*cols).enumerate(){
                        scope.spawn(move ||fill(index*lines,band));
                    }
                });
            }
        }
        Self{cols,rows,offsets}
    }

    fn index(&self,x:usize,y:usize)->usize { (y/STEP)*self.cols+x/STEP }

    // Bilinear interpolation. Unsupported areas fade to the original image.
    fn shift(&self,x:f32,y:f32)->f32 {
        let u=(x/STEP as f32-0.5).clamp(0.,(self.cols-1) as f32);
        let v=(y/STEP as f32-0.5).clamp(0.,(self.rows-1) as f32);
        let sample=|i:usize,j:usize| self.offsets[j.min(self.rows-1)*self.cols+i.min(self.cols-1)].unwrap_or(0.);
        let i=u as usize;
        let j=v as usize;
        let row=|r| sample(i,r)*(1.-u.fract())+sample(i+1,r)*u.fract();
        row(j)*(1.-v.fract())+row(j+1)*v.fract()
    }

    // Grow only the foreground region nearest the animated subject position.
    fn foreground(&self,cx:f32,cy:f32,sign:f32)->Vec<bool> {
        let mut selected=vec![false;self.offsets.len()];
        let mut closest=64.0_f32.powi(2);
        let mut seed=None;
        for (i,d) in self.offsets.iter().enumerate() {
            if d.unwrap_or(0.)*sign>=-0.75 {continue;}
            let dx=((i%self.cols)*STEP+STEP/2) as f32-cx;
            let dy=((i/self.cols)*STEP+STEP/2) as f32-cy;
            if dx*dx+dy*dy<closest {closest=dx*dx+dy*dy;seed=Some(i);}
        }
        let Some(first)=seed else {return selected};
        let mut stack=vec![first];
        selected[first]=true;
        while let Some(i)=stack.pop() {
            let x=i%self.cols;
            let y=i/self.cols;
            let d=self.offsets[i].unwrap();
            for row in y.saturating_sub(1)..=(y+1).min(self.rows-1) {
                for col in x.saturating_sub(1)..=(x+1).min(self.cols-1) {
                    let j=row*self.cols+col;
                    if let Some(next)=self.offsets[j] {
                        if !selected[j] && sign*next < -0.75 && (next-d).abs()<2.+0.15*d.abs() {
                            selected[j]=true;
                            stack.push(j);
                        }
                    }
                }
            }
        }
        selected
    }
}

fn luminance(frame:&[[f32;4]])->Vec<f32> {
    frame.iter().map(|p|0.213*p[0]+0.715*p[1]+0.072*p[2]).collect()
}

fn apply_depth(frame:&mut [[f32;4]],stride:usize,height:usize,p:&[f64], grids:Option<&[DepthGrid;2]>) {
    let w=stride/2;
    let compression=p[7].clamp(0.,80.) as f32/200.;
    let bars=p[8].clamp(0.,45.) as f32*height as f32/100.;
    if compression==0. && bars==0. {return;}
    let mask=p[9] as usize;
    let source=frame.to_vec();

    for side in 0..2 {
        let eye=side*w;
        let cx=p[10+side] as f32*w as f32/100.;
        let cy=p[12+side] as f32*height as f32/100.;
        let rx=(p[14] as f32*w as f32/200.).max(0.5);
        let ry=(p[15] as f32*height as f32/200.).max(0.5);
        let feather=(p[16] as f32).max(0.01);
        let grid=grids.map(|pair| &pair[side]);
        let selected=(mask==2).then(||grid.as_ref().unwrap().foreground(cx,cy,if side==0 {1.} else {-1.}));
        for y in 0..height {
            for x in 0..w {
                let mut u=x as f32;
                if compression>0. {
                    let flow=grid.as_ref().unwrap();
                    for _ in 0..3 {
                        u=(x as f32-compression*flow.shift(u,y as f32)).clamp(0.,(w-1) as f32);
                    }
                }
                let base=y*stride+eye;
                let a=source[base+u as usize];
                let b=source[base+(u as usize+1).min(w-1)];
                let mut visibility=1.;
                if ((y.min(height-1-y)) as f32+0.5)<bars {
                    visibility=0.;
                    if mask!=0 {
                        let distance=(((u-cx)/rx).powi(2)+((y as f32-cy)/ry).powi(2)).sqrt();
                        visibility=(0.5+(1.-distance)*rx.min(ry)/feather).clamp(0.,1.);
                        if let Some(region)=&selected {
                            if !region[grid.as_ref().unwrap().index(u as usize,y)] {visibility=0.;}
                        }
                    }
                }
                for c in 0..4 {
                    let background=if c==3 {1.} else {0.};
                    frame[base+x][c]=background*(1.-visibility)+visibility*(a[c]+u.fract()*(b[c]-a[c]));
                }
            }
        }
    }
}

