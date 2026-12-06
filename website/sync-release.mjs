import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import fs from "node:fs";

const {version}=JSON.parse(fs.readFileSync(new URL("../package.json",import.meta.url),"utf8"));
const tag="v"+version;
const base="https://github.com/mamekudz/ECS3D/releases/download/"+tag+"/";

async function get(name) {
    const response=await fetch(base+name,{signal:AbortSignal.timeout(60000)});
    if (!response.ok) throw Error(name+" HTTP "+response.status);
    return response;
}

try {
    const sums=(await (await get("SHA256SUMS")).text()).split(/\r?\n/);
    for (const name of ["ECS3D-"+tag+".zip","ECS3D-"+tag+"-Windows-x64-Setup.exe"]) {
        const bytes=await (await get(name)).arrayBuffer();
        const hash=createHash("sha256").update(new Uint8Array(bytes)).digest("hex");
        assert(bytes.byteLength>0 && sums.includes(hash+"  "+name),"Release checksum mismatch: "+name);
    }
    console.log("Verified public downloads for "+tag);
} catch (error) {
    console.warn("::warning::"+tag+" / "+error.message+". Linking to GitHub Releases.");
    process.env.ECS3D_RELEASE_UNAVAILABLE="1";
}
const {Build}=await import("./build.mjs");
Build();
