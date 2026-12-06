import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import fs from "node:fs";

const repository = "mamekudz/ECS3D";
const state = new URL("./release.json",import.meta.url);
const current = JSON.parse(fs.readFileSync(state,"utf8"));
const pattern = /^v(\d+)\.(\d+)\.(\d+)(-beta)?$/;
function compare(a,b) {
    const x=pattern.exec(a), y=pattern.exec(b);
    return x[1]-y[1] || x[2]-y[2] || x[3]-y[3] || Number(!!y[4])-Number(!!x[4]);
}
async function get(url) {
    const response=await fetch(url,{signal:AbortSignal.timeout(60000)});
    if (!response.ok) throw Error(url+" HTTP "+response.status);
    return response;
}
// Include public prereleases. Anonymous downloads verify what visitors can access.
let tag="v"+current.version;
for (let page=1; ; page++) {
    const response=await get("https://api.github.com/repos/"+repository+"/releases?per_page=100&page="+page);
    for (const release of await response.json()) {
        if (!release.draft && pattern.test(release.tag_name) && compare(release.tag_name,tag)>0)
            tag=release.tag_name;
    }
    if (!response.headers.get("link")?.includes('rel="next"')) break;
}
if (compare(tag,"v0.4.0-beta")<0) {
    console.log("Keeping published ZIP "+tag);
} else {
    const base="https://github.com/"+repository+"/releases/download/"+tag+"/";
    const sums=(await (await get(base+"SHA256SUMS")).text()).split(/\r?\n/);
    for (const name of ["ECS3D-"+tag+".zip","ECS3D-"+tag+"-Windows-x64-Setup.exe"]) {
        const bytes=await (await get(base+name)).arrayBuffer();
        const hash=createHash("sha256").update(new Uint8Array(bytes)).digest("hex");
        assert(bytes.byteLength>0 && sums.includes(hash+"  "+name),"Release checksum mismatch: "+name);
    }
    fs.writeFileSync(state,JSON.stringify({version:tag.slice(1),installer:true},null,4)+"\n");
}
const {UpdateTranslations,Build}=await import("./build.mjs");
UpdateTranslations();
Build();
