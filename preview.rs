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

// The preview composition crops the left half of the full stereo layer.
#[no_mangle]
pub unsafe extern "C" fn ec_render(pixels: *mut f32, width: usize, height: usize,
    params: *const f64, count: usize, _time: f64, _preview: f64) -> i32 {
    if count < 2 || width < 2 || height == 0 { return 1; }
    let mode = *params as usize;
    let swap = *params.add(1) > 0.5;
    let frame = std::slice::from_raw_parts_mut(pixels.cast::<[f32;4]>(), width * height);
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
