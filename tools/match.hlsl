// Per pixel: luminance, patch sum, centered sum of squares, alpha.
StructuredBuffer<float4> leftEye : register(t0);
StructuredBuffer<float4> rightEye : register(t1);
RWStructuredBuffer<float4> matches : register(u0);
cbuffer Geometry : register(b0) {
    uint width, height, columns, rows;
    uint stridePixels, radiusX, radiusY, firstRow;
};

float4 pixel(uint index, bool reverse) {
    return reverse ? leftEye[index] : rightEye[index];
}

float3 locate(int2 source, bool reverse) {
    int center = source.y * int(width) + source.x;
    float4 a = pixel(center, reverse);
    if (a.w <= 0 || a.z < 0.0005) return 0;
    int2 radius = int2(radiusX, radiusY);
    int2 low = max(source-radius, int2(3,2));
    int2 high = min(source+radius, int2(width,height)-int2(4,3));
    int2 best = 0;
    float score = -1, second = -1;
    for (int y=low.y; y<=high.y; ++y) {
        for (int x=low.x; x<=high.x; ++x) {
            int candidate = y * int(width) + x;
            float4 b = pixel(candidate, !reverse);
            if (b.w <= 0 || b.z < 0.0005) continue;
            precise float product = 0;
            [unroll] for (int v=-2; v<=2; ++v) {
                [unroll] for (int u=-3; u<=3; ++u) {
                    int offset = v * int(width) + u;
                    product += pixel(center+offset,reverse).x * pixel(candidate+offset,!reverse).x;
                }
            }
            precise float value = (product-a.y*b.y/35.0)/sqrt(a.z*b.z);
            bool separate = any(abs(int2(x,y)-best)>int2(2,1));
            if (value>score) {
                if (separate) second=max(second,score);
                score=value;
                best=int2(x,y);
            } else if (separate) second=max(second,value);
        }
    }
    return float3(best,saturate((score-0.55)/0.4)*saturate((score-second)/0.08));
}

[numthreads(8,8,1)]
void main(uint3 id : SV_DispatchThreadID) {
    uint row=id.y+firstRow;
    if (id.x>=columns || row>=rows) return;
    int2 p=clamp(int2(id.x,row)*int(stridePixels),int2(3,2),int2(width,height)-int2(4,3));
    // Zero spacing selects centered depth samples instead of the Local Match lattice.
    if (stridePixels==0) p=clamp(int2(id.x,row)*4+2,int2(3,3),int2(width,height)-4);
    float3 forward=locate(p,false);
    float confidence=0;
    if (forward.z>0) {
        float3 back=locate(int2(forward.xy),true);
        if (all(abs(back.xy-p)<=1)) confidence=min(forward.z,back.z);
    }
    matches[row*columns+id.x]=float4(forward.xy,confidence,0);
}
