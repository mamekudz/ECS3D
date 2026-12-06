import assert from "node:assert/strict";
import {execFileSync, spawn} from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {createInterface} from "node:readline";
import {once} from "node:events";

// Supply independent timestamps for cameras that did not start together.
const [left,right,leftTime="1",rightTime=leftTime] = process.argv.slice(2);
if (!right) throw Error("Usage: node tools/benchmark-native.mjs left.mp4 right.mp4 [leftSeconds rightSeconds]");
const height=Number(process.env.ECS3D_BENCH_HEIGHT || 360);
assert([360,1080,2160].includes(height),"Use 360, 1080 or 2160 lines per eye");
const width=2*height*16/9;
const size=(width/2)+":"+height;
console.log("Per eye:",size);
const rgb=execFileSync(process.env.FFMPEG || "ffmpeg", [
    "-v","error","-ss",leftTime,"-i",left,"-ss",rightTime,"-i",right,
    "-filter_complex","[0:v]scale="+size+"[l];[1:v]scale="+size+"[r];[l][r]hstack",
    "-frames:v","1","-pix_fmt","rgba","-f","rawvideo","pipe:1"
],{maxBuffer:width*height*4+1024,windowsHide:true});
assert.equal(rgb.length,width*height*4);
const input=Float32Array.from(rgb,value=>value/255);
const manifest=JSON.parse(fs.readFileSync("local.json"));
const edgeProtection=Number(process.env.ECS3D_EDGE_PROTECTION || 0);
assert(edgeProtection>=0 && edgeProtection<=100);
const settings={verticalCorrection:100,depthEdgeProtection:edgeProtection,
    highlightProtection:Number(process.env.ECS3D_HIGHLIGHT_PROTECTION || 0)};
const params=Float64Array.from(manifest.params,p=>settings[p.id] ?? p.default);
const {instance:{exports:wasm}}=await WebAssembly.instantiate(fs.readFileSync("ECS3DLocal.wasm"));
const ptr=wasm.ec_alloc(input.byteLength+params.byteLength);
const values=ptr+input.byteLength;
new Float64Array(wasm.memory.buffer,values,params.length).set(params);
const directory=fs.mkdtempSync(path.join(os.tmpdir(),"ecs3d-bench-"));
const frames=path.join(directory,"frame");
fs.writeFileSync(frames,input);
const helper=spawn(path.resolve("dist/native/effectcraft-helper-ecs3d.exe"),["--effectcraft-helper"],
    {stdio:["pipe","pipe","inherit"],timeout:600000,windowsHide:true});
const closed=once(helper,"close");
const replies=createInterface({input:helper.stdout})[Symbol.asyncIterator]();
async function request(message,expected) {
    helper.stdin.write(JSON.stringify(message)+"\n");
    const {value}=await replies.next();
    const reply=JSON.parse(value.replace(/^@ec-helper /,""));
    assert.equal(reply.op,expected,reply.message);
}
try {
    await request({op:"hello",version:1,frames},"hello");
    await request({op:"describe"},"effects");
    const render={op:"render",effect:manifest.id+".native",flat:Array.from(params),frame:{offset:0,width,height,scale:1}};
    const compareGpu=process.env.ECS3D_BENCH_GPU==="1";
    const helperTimes={1:[],2:[]};
    async function nativeFrame(processor) {
        const fd=fs.openSync(frames,"r+");
        try {fs.writeFileSync(fd,input);} finally {fs.closeSync(fd);}
        const flat=compareGpu ? [...params,1,100,0,processor] : render.flat;
        const started=performance.now();
        await request({...render,flat},"done");
        helperTimes[processor].push(performance.now()-started);
        const data=fs.readFileSync(frames);
        return new Float32Array(data.buffer,data.byteOffset,input.length);
    }
    const native=[],portable=[];
    let totalError=0;
    let maxError=0,changed=0;
    for(let i=0;i<6;i++) {
        let start=performance.now();
        let output;
        if (compareGpu) {
            output=await nativeFrame(1);
        } else {
            new Float32Array(wasm.memory.buffer,ptr,input.length).set(input);
            assert.equal(wasm.ec_render(ptr,width,height,values,params.length,0,1),0);
            output=new Float32Array(wasm.memory.buffer,ptr,input.length).slice();
        }
        if(i) portable.push(performance.now()-start);
        start=performance.now();
        const result=await nativeFrame(2);
        if(i) native.push(performance.now()-start);
        for(let j=0;j<result.length;j++) {
            maxError=Math.max(maxError,Math.abs(result[j]-output[j]));
            totalError+=Math.abs(result[j]-output[j]);
            if(!i && Math.abs(result[j]-input[j])>1e-5) changed++;
        }
    }
    const median=times=>times.sort((a,b)=>a-b)[2].toFixed(2);
    const meanError=totalError/(6*input.length);
    const times=compareGpu ? {gpuMs:median(native),cpuMs:median(portable)} :
        {nativeMs:median(native),wasmMs:median(portable)};
    console.log({width,height,edgeProtection,...times,maxError,meanError,changed});
    if (compareGpu) console.log({
        cpuHelperMs:median(helperTimes[1].slice(1)),
        gpuHelperMs:median(helperTimes[2].slice(1))
    });
    assert(changed>0 && (compareGpu ? meanError<0.001 : maxError<1e-5));
} finally {
    helper.stdin.end('{"op":"shutdown"}\n');
    await closed;
    fs.rmSync(directory,{recursive:true});
}
