import {installers} from "./packages.mjs";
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

const available=[];
try {
    const sums=(await (await get("SHA256SUMS")).text()).split(/\r?\n/);
    for (const [key,[suffix]] of Object.entries({zip:[".zip"],...installers})) {
        const name="ECS3D-"+tag+suffix;
        if (key!=="zip" && !sums.some(line=>line.endsWith("  "+name))) continue;
        try {
            const bytes=await (await get(name)).arrayBuffer();
            const hash=createHash("sha256").update(new Uint8Array(bytes)).digest("hex");
            assert(bytes.byteLength>0 && sums.includes(hash+"  "+name),"Release checksum mismatch: "+name);
            available.push(key);
        } catch (error) {
            if (key==="zip") throw error;
            console.warn("::warning::Skipping "+name+" / "+error.message);
        }
    }
    console.log("Verified public downloads for "+tag);
} catch (error) {
    console.warn("::warning::"+tag+" / "+error.message+". Linking to GitHub Releases.");
    process.env.ECS3D_RELEASE_UNAVAILABLE="1";
}
const {Build}=await import("./build.mjs");
Build({available});
