import path from "node:path";
import {spawn} from "node:child_process";
import {createHash} from "node:crypto";
import {access, mkdir, mkdtemp, readFile, rename, rm, stat, writeFile} from "node:fs/promises";

function run(cli,args) {
    return new Promise((resolve,reject)=>{
        const child=spawn(cli,args,{windowsHide:true,stdio:["ignore","pipe","inherit"]});
        let log="";
        child.stdout.setEncoding("utf8");
        child.stdout.on("data",chunk=>{
            log+=chunk;
            process.stdout.write(chunk);
        });
        child.on("error",reject);
        child.on("close",code=>{
            if (code!==0) return reject(Error("EffectCraft exit "+code));
            try {
                const match=log.match(/ECS3D_RESULT (\{[^\r\n]+\})/);
                if (!match) throw Error("Missing analysis report");
                resolve(JSON.parse(match[1]));
            } catch(error) {reject(error);}
        });
    });
}

async function exists(file) {
    try {await access(file);return true;}
    catch(error) {if (error.code==="ENOENT") return false;throw error;}
}

export async function processQueue(file,cli,panel,plugins) {
    const config=JSON.parse((await readFile(file,"utf8")).replace(/^\uFEFF/,""));
    const base=path.dirname(path.resolve(file));
    if (!config.jobs?.length || !config.output) throw Error("Specify output and jobs in "+file);
    const destination=path.resolve(base,config.output);
    await mkdir(destination,{recursive:true});
    const source=await readFile(panel,"utf8");
    const failures=[];
    for (const [index,item] of config.jobs.entries()) {
        let staging;
        try {
            const {name,offset="auto",interval=5,lens=[0,0],format="original",color=false,steady=false,
                adaptive=false,dynamicCrop=false,views=["sbs"],bitrate=16000}=item;
            const aspect=["original","1.85","2.35","2.39"].indexOf(format);
            if (item.convergence!==undefined) {
                const settings=item.convergence;
                if (!settings || typeof settings!=="object" || Array.isArray(settings))
                    throw Error("Invalid convergence settings");
                const limits={mode:3,front:100,back:100,weight:100,x:100,y:100,smooth:3600,offset:100};
                for (const [key,value] of Object.entries(settings)) {
                    if (key==="goal" && Number.isInteger(value) && value>=0 && value<=6) continue;
                    if (key==="weights" && Array.isArray(value) && value.length===5 &&
                        value.every(n=>Number.isFinite(n) && n>=0 && n<=10)) continue;
                    if ((key==="joint" || key==="window") && typeof value==="boolean") continue;
                    if (!Object.hasOwn(limits,key) || !Number.isFinite(value) ||
                        value<(key==="offset" ? -100 : 0) || value>limits[key] ||
                        (key==="mode" && !Number.isInteger(value))) throw Error("Invalid convergence setting: "+key);
                }
            }
            const delivery={scale:100,fps:0,speed:100,motion:false,drift:false,...item.delivery};
            if (delivery.fields && !["TFF","BFF"].includes(delivery.fields)) throw Error("Invalid field order");
            if (item.optics && (!Array.isArray(item.optics) || item.optics.length!==2 ||
                item.optics.some(row=>!Array.isArray(row) || row.length!==4 ||
                    row.some((n,i)=>!Number.isFinite(n) || Math.abs(n)>(i<2?20:5)))))
                throw Error("Invalid optical calibration");
            const {scale,fps,speed,motion}=delivery;
            if (![scale,fps,speed].every(Number.isFinite) || scale<1 || scale>800 ||
                (fps!==0 && (fps<1 || fps>120)) || speed<1 || speed>1000 || typeof motion!=="boolean" || typeof delivery.drift!=="boolean")
                throw Error("Invalid delivery settings");
            if (typeof name!=="string" || !/^[\p{L}\p{N}_-][\p{L}\p{N} _.-]*$/u.test(name) ||
                /[. ]$/.test(name) || !(offset==="auto" || Number.isFinite(offset)) ||
                (item.subframe!==undefined && typeof item.subframe!=="boolean") ||
                !Number.isFinite(interval) || interval<=0 || !Number.isInteger(bitrate) || bitrate<=0 ||
                !Array.isArray(lens) || lens.length!==2 || lens.some(n=>!Number.isFinite(n)||n<0||n>95) ||
                aspect<0 || typeof steady!=="boolean" || typeof color!=="boolean" || typeof adaptive!=="boolean" ||
                typeof dynamicCrop!=="boolean" || !Array.isArray(views) || new Set(views).size!==views.length ||
                views.some(v=>!["sbs","anaglyph"].includes(v))) throw Error("Invalid job settings");
            const left=path.resolve(base,item.left),right=path.resolve(base,item.right);
            if (left.toLowerCase()===right.toLowerCase()) throw Error("Choose two different videos");
            const inputs=await Promise.all([left,right].map(async input=>{
                const info=await stat(input);
                return [input,info.size,info.mtimeMs];
            }));
            const signature=createHash("sha256").update(JSON.stringify([item,inputs])).digest("hex");
            const target=path.join(destination,name);
            console.log((index+1)+"/"+config.jobs.length,name);
            if (await exists(target)) {
                const report=JSON.parse(await readFile(path.join(target,"report.json"),"utf8"));
                if (report.signature!==signature) throw Error("Changed job. Choose another output name.");
                for (const output of [name+".ecproj",...views.map(v=>v+".mp4")])
                    if (!(await stat(path.join(target,output))).size) throw Error("Empty output "+output);
                console.log("Already complete");
                continue;
            }
            staging=await mkdtemp(path.join(destination,".ecs3d-"));
            const outputs=views.map(view=>({view,path:path.join(staging,view+".mp4")}));
            const request={left,right,offset,interval,lens,format,color,steady,adaptive,dynamicCrop,bitrate,plugins,outputs,
                optics:item.optics,delivery,convergence:item.convergence,subframe:item.subframe===true};
            const script=path.join(staging,"job.jsx"),project=path.join(staging,name+".ecproj");
            await writeFile(script,"var ecs3dBatchJob="+JSON.stringify(request)+";\n"+source);
            const result=await run(cli,["--empty","--save-as",project,"script",script]);
            for (const output of [project,...outputs.map(o=>o.path)])
                if (!(await stat(output)).size) throw Error("Empty output "+output);
            await rm(script);
            await writeFile(path.join(staging,"report.json"),JSON.stringify({
                signature,inputs,settings:item,project:name+".ecproj",videos:views.map(v=>v+".mp4"),...result
            },null,2));
            await rename(staging,target);
            staging=null;
        } catch(error) {
            failures.push((item?.name ?? index+1)+": "+error.message);
            console.error(failures.at(-1));
        } finally {
            if (staging) await rm(staging,{recursive:true,force:true});
        }
    }
    if (failures.length) throw Error(failures.join("\n"));
}
