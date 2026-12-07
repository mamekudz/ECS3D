import path from "node:path";
import {existsSync,readFileSync} from "node:fs";
import {readFile,writeFile} from "node:fs/promises";

export async function writeNativeManifest(output, gpu=false) {
    const manifest = JSON.parse(await readFile("local.json","utf8"));
    manifest.params.push(
        {id:"denseFlow",name:"Flow sampling",type:"popup",options:["Use Flow density","Every analysis pixel"],default:0},
        {id:"occlusion",name:"Protect occlusions (%)",type:"slider",min:0,max:100,default:0,decimals:1},
        {id:"temporal",name:"Temporal smoothing (%)",type:"slider",min:0,max:100,default:0,decimals:1},
        {id:"processor",name:"Matching processor",type:"popup",options:gpu ? ["Auto (GPU for dense flow)","CPU","GPU ("+({win32:"Direct3D 11",darwin:"Metal",linux:"Vulkan"})[process.platform]+" required)"] : ["Auto (CPU)","CPU"],default:0}
    );
    const preview=JSON.parse(await readFile("preview.json","utf8"));
    manifest.params.push(
        {id:"depthMode",name:"Processing",type:"popup",options:["Local Match","Depth / Frame Break"],default:0},
        ...preview.params.slice(7,17).map(param=>({...param,id:"depth_"+param.id})),
        {id:"depthResolution",name:"Depth sampling",type:"popup",options:["Full","Half (preview)"],default:0}
    );
    const manifestPath=path.join(output,"local.json");
    const content=JSON.stringify(manifest,null,4)+"\n";
    if (!existsSync(manifestPath) || readFileSync(manifestPath,"utf8")!==content) await writeFile(manifestPath,content);
}
