const MANIFEST: &[u8] = include_bytes!("manifest.json");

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

#[no_mangle]
pub unsafe extern "C" fn ec_render(pixels: *mut f32, width: usize, height: usize,
    params: *const f64, count: usize, _time: f64, preview: f64) -> i32 {
    if count != 12 || width == 0 || height == 0 { return 1; }
    let p = std::slice::from_raw_parts(params, count);
    let output = std::slice::from_raw_parts_mut(pixels, width * height * 4);
    let source = output.to_vec();
    let (sin, cos) = p[0].to_radians().sin_cos();
    let (s, c) = (sin * p[2], cos * p[2]);
    let w = width as f64;
    let cy = height as f64 / 2.0;
    let dy = p[1] * preview / w;
    for (index, pixel) in output.chunks_exact_mut(4).enumerate() {
        let x = ((index % width) as f64 - p[5] * preview) / w - 0.5;
        let y = ((index / width) as f64 - cy) / w;
        // Solve the forward projective equations for the source coordinates.
        let (a,b) = (c-x*p[3], -s-x*p[4]);
        let (d,e) = (s-y*p[3], c-y*p[4]);
        let det = a*e-b*d;
        pixel.fill(0.0);
        if det.abs() < 1e-10 { continue; }
        let u = ((x*e-b*(y-dy))/det + 0.5)*w;
        let v = (a*(y-dy)-d*x)/det*w + cy;
        if u <= -1.0 || v <= -1.0 || u >= w || v >= height as f64 { continue; }
        let (ix,iy) = (u.floor() as isize,v.floor() as isize);
        let (fx,fy) = ((u-u.floor()) as f32,(v-v.floor()) as f32);
        for (row,wy) in [(iy,1.0-fy),(iy+1,fy)] {
            for (col,wx) in [(ix,1.0-fx),(ix+1,fx)] {
                if row < 0 || col < 0 || row >= height as isize || col >= width as isize { continue; }
                let start = (row as usize * width + col as usize)*4;
                for k in 0..4 { pixel[k] += source[start+k]*wx*wy; }
            }
        }
        for k in 0..3 {
            pixel[k] = pixel[k]*p[6+k] as f32 + pixel[3]*p[9+k] as f32;
        }
    }
    0
}
