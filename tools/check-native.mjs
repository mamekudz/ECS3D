import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {execFileSync} from "node:child_process";

const executable = "effectcraft-helper-ecs3d" + (process.platform === "win32" ? ".exe" : "");
const helper = path.resolve(process.env.ECS3D_NATIVE_DIR || "dist/native", executable);

// Exercise the actual exchange file, including a nonzero offset and a failed request.
const width = 192, height = 64;
const pixels = new Float32Array(width*height*4);
for (let y=0; y<height; y++) {
    for (let x=0; x<width; x++) {
        const right = x>=width/2;
        const u = x%(width/2), v = right ? y-2 : y;
        const light = (0.5+0.4*Math.sin(u*7+v*v+u*v))*(right ? 0.8 : 1);
        pixels.set([light,light,light,1], (y*width+x)*4);
    }
}
const manifest = JSON.parse(fs.readFileSync("local.json"));
const params = Float64Array.from(manifest.params, p=>p.id==="verticalCorrection" ? 100 : p.default);
const {instance:{exports:wasm}} = await WebAssembly.instantiate(fs.readFileSync("ECS3DLocal.wasm"));
const ptr = wasm.ec_alloc(pixels.byteLength+params.byteLength);
const values = ptr+pixels.byteLength;
new Float32Array(wasm.memory.buffer,ptr,pixels.length).set(pixels);
new Float64Array(wasm.memory.buffer,values,params.length).set(params);
assert.equal(wasm.ec_render(ptr,width,height,values,params.length,0,1),0);
const expected = new Float32Array(wasm.memory.buffer,ptr,pixels.length);
assert(expected.some((value,i)=>value!==pixels[i]));

const directory = fs.mkdtempSync(path.join(os.tmpdir(),"ecs3d-"));
try {
    const frames = path.join(directory,"frames");
    const guard = Buffer.alloc(16,173);
    fs.writeFileSync(frames,Buffer.concat([guard,Buffer.from(pixels.buffer),guard]));
    const frame = {width,height,offset:16,scale:1};
    const render = {op:"render",effect:manifest.id+".native",flat:Array.from(params),frame};
    const requests = [{op:"hello",version:1,frames},{op:"describe"},
        {...render,frame:{...frame,height:height+1}},render,{op:"destroy"},{op:"ping"},{op:"shutdown"}];
    const output = execFileSync(helper,["--effectcraft-helper"],{
        input:requests.map(item=>JSON.stringify(item)).join("\n")+"\n", encoding:"utf8",timeout:30000
    });
    const replies = output.trim().split(/\r?\n/).map(line=>JSON.parse(line.replace(/^@ec-helper /,"")));
    assert.deepEqual(replies.map(item=>item.op),["hello","effects","error","done","pong"]);
    assert.equal(replies[1].effects[0].manifest.id,render.effect);
    assert.equal(replies[0].helper_version,manifest.version);
    const data = fs.readFileSync(frames);
    assert.deepEqual(data.subarray(0,16),guard);
    assert.deepEqual(data.subarray(-16),guard);
    const actual = new Float32Array(data.buffer,data.byteOffset+16,pixels.length);
    assert(actual.every((value,i)=>Math.abs(value-expected[i])<1e-5));
    console.log("Native and WASM Local Match agree within 0.00001.");

    const controls = replies[1].effects[0].manifest.params;
    assert.deepEqual(controls.slice(15,19).map(p=>p.id),["denseFlow","occlusion","temporal","processor"]);
    assert.equal(controls[19].id,"depthMode");
    const stereo=pixels.slice();
    for(let y=0;y<height;y++) {
        for(let x=0;x<width/2-4;x++) {
            const i=(y*width+x)*4;
            stereo.set(pixels.subarray(i,i+4),i+(width/2+4)*4);
        }
    }
    for(const processor of process.argv.includes("--gpu")?[1,2]:[1,0]) {
        const flat=controls.map(p=>p.default);
        flat[18]=processor;
        flat[19]=1;
        flat[20]=50;
        flat[21]=15;
        fs.writeFileSync(frames,Buffer.from(stereo.buffer));
        const messages=[requests[0],{...render,frame:{...frame,offset:0},flat},{op:"shutdown"}];
        const response=execFileSync(helper,["--effectcraft-helper"],{
            input:messages.map(m=>JSON.stringify(m)).join("\n")+"\n",encoding:"utf8",timeout:30000
        });
        assert.match(response,/"op":"done"/);
        const bytes=fs.readFileSync(frames);
        const result=new Float32Array(bytes.buffer,bytes.byteOffset,stereo.length);
        assert.deepEqual(Array.from(result.slice(0,4)),[0,0,0,1]);
        const center=(32*width+42)*4;
        assert(Math.abs(result[center]-stereo[center-4])<0.08);
    }
    const neighbor = pixels.slice();
    for (let y=1;y<height;y++) {
        const start=(y*width+width/2)*4;
        neighbor.set(pixels.subarray(start-width*4,start-width*4+width*2),start);
    }
    const blank = new Float32Array(pixels.length);
    const size = pixels.byteLength;
    function runFlow(strength, previous, next, protection=100, processor=1) {
        fs.writeFileSync(frames,Buffer.concat([pixels,previous,next].map(p=>Buffer.from(p.buffer))));
        const current = {...render,frame:{...frame,offset:0},time:1,frame_rate:25,frame_range:[0,2],
            flat:[...params,1,protection,strength,processor]};
        const messages=[{op:"hello",version:1,frames},current];
        if (strength) {
            messages.push({op:"padding"},{op:"image",image:{...frame,offset:size}},
                {op:"image",image:{...frame,offset:2*size}});
        }
        messages.push({op:"shutdown"});
        const response=execFileSync(helper,["--effectcraft-helper"],{
            input:messages.map(m=>JSON.stringify(m)).join("\n")+"\n",encoding:"utf8",timeout:30000
        }).trim().split(/\r?\n/).map(line=>JSON.parse(line.replace(/^@ec-helper /,"")));
        assert.deepEqual(response.map(r=>r.op),strength?["hello","input_at","padding","input_at","done"]:["hello","done"]);
        if (strength) assert.deepEqual([response[1].time,response[3].time],[0.96,1.04]);
        const bytes=fs.readFileSync(frames);
        return new Float32Array(bytes.buffer,bytes.byteOffset,pixels.length).slice();
    }
    const dense=runFlow(0,blank,blank);
    if (process.argv.includes("--gpu")) {
        const accelerated=runFlow(0,blank,blank,100,2);
        const error=accelerated.reduce((sum,value,i)=>sum+Math.abs(value-dense[i]),0)/dense.length;
        console.log("GPU mean absolute difference:",error);
        assert(error<0.001);
    }
    assert(dense.some((value,i)=>Math.abs(value-expected[i])>1e-5));
    assert.deepEqual(runFlow(100,blank,blank),dense);
    const smooth=runFlow(100,neighbor,blank);
    assert(smooth.some((value,i)=>Math.abs(value-dense[i])>1e-5));
    assert.deepEqual(runFlow(100,blank,neighbor),smooth);
    assert.deepEqual(runFlow(100,neighbor,blank),smooth);
    for (let y=0;y<height;y++) {
        const start=y*width*4;
        assert.deepEqual(smooth.subarray(start,start+width*2),pixels.subarray(start,start+width*2));
    }
    console.log("Dense flow, neighbor callbacks, cut fallback, reference eye and repeatability passed.");
} finally {
    fs.rmSync(directory,{recursive:true});
}
