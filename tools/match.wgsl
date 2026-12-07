struct Geometry {
    width: u32, height: u32, columns: u32, rows: u32,
    spacing: u32, rx: u32, ry: u32, first: u32,
}
@group(0) @binding(0) var<uniform> g: Geometry;
@group(0) @binding(1) var<storage,read> left: array<vec4f>;
@group(0) @binding(2) var<storage,read> right: array<vec4f>;
@group(0) @binding(3) var<storage,read_write> matches: array<vec4f>;

fn pixel(i: i32, backwards: bool) -> vec4f {
    if backwards { return left[i]; }
    return right[i];
}

fn locate(p: vec2i, backwards: bool) -> vec3f {
    let width = i32(g.width);
    let center = p.y * width + p.x;
    let a = pixel(center, backwards);
    if a.w <= 0 || a.z < 0.0005 { return vec3f(0); }
    let radius = vec2i(i32(g.rx),i32(g.ry));
    let low = max(p-radius,vec2i(3,2));
    let high = min(p+radius,vec2i(width-4,i32(g.height)-3));
    var best = vec2i(0);
    var score = -1.0;
    var second = -1.0;
    for (var y=low.y; y<=high.y; y++) {
        for (var x=low.x; x<=high.x; x++) {
            let candidate = y*width+x;
            let b = pixel(candidate,!backwards);
            if b.w <= 0 || b.z < 0.0005 { continue; }
            var product = 0.0;
            for (var v=-2; v<=2; v++) {
                for (var u=-3; u<=3; u++) {
                    let delta = v*width+u;
                    product += pixel(center+delta,backwards).x * pixel(candidate+delta,!backwards).x;
                }
            }
            let value = (product-a.y*b.y/35.0)/sqrt(a.z*b.z);
            let separate = any(abs(vec2i(x,y)-best)>vec2i(2,1));
            if value>score {
                if separate { second=max(second,score); }
                score=value;
                best=vec2i(x,y);
            } else if separate { second=max(second,value); }
        }
    }
    let confidence = clamp((score-0.55)/0.4,0.0,1.0)*clamp((score-second)/0.08,0.0,1.0);
    return vec3f(vec2f(best),confidence);
}

@compute @workgroup_size(8,8)
fn main(@builtin(global_invocation_id) id: vec3u) {
    if id.x>=g.columns || id.y>=g.rows { return; }
    var p=clamp(vec2i(id.xy*g.spacing),vec2i(3,2),vec2i(i32(g.width)-4,i32(g.height)-3));
    if g.spacing==0u {
        p=clamp(vec2i(id.xy)*4+vec2i(2),vec2i(3),vec2i(i32(g.width)-4,i32(g.height)-4));
    }
    let forward=locate(p,false);
    var confidence=0.0;
    if forward.z>0 {
        let back=locate(vec2i(forward.xy),true);
        if all(abs(back.xy-vec2f(p))<=vec2f(1)) { confidence=min(forward.z,back.z); }
    }
    matches[id.y*g.columns+id.x]=vec4f(forward.xy,confidence,0);
}
