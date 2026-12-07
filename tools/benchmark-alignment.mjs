import fs from "node:fs";
import {execFileSync} from "node:child_process";
import assert from "node:assert/strict";

// Evaluate the panel solver on held-out correspondences from the demo projects.
// The saved pairs were already filtered, so this does not measure feature detection.
function solver(source) {
    const start=source.indexOf(source.includes("function SearchGeometry(")
        ? "function SearchGeometry(" : "function EvolveStereo(");
    const end=source.indexOf("function RefineStereoBalance(",start);
    assert(start>=0 && end>start);
    return Function(source.slice(start,end)+"\nreturn {FitStereo,VerticalError,Quantile,"+
        "refine:typeof RefineGeometry==='function' ? RefineGeometry : null};")();
}

const versions=[["working tree",solver(fs.readFileSync("ECS3D.jsx","utf8"))]];
const current=versions[0][1];
versions.unshift(["numerical only",{...current,FitStereo(points,width,axes,initial){
    return {key:current.refine(initial,points,width,axes,
        [0,-10,-width*0.12,0.85,-0.2,-0.2],[0,10,width*0.12,1.15,0.2,0.2])};
}}]);
if (process.argv[2]) {
    const ref=process.argv[2];
    versions.unshift([ref,solver(execFileSync("git",["show",ref+":ECS3D.jsx"],{encoding:"utf8",windowsHide:true}))]);
}
const rows=[];
for (const [project,width] of [["SANY/SANY",960],["CHD/CHD-Auto",1448]]) {
    const sets=[];
    const prefix="ECS3D.analysis.v1=";
    JSON.parse(fs.readFileSync("examples/"+project+".ecproj","utf8"),(key,value)=>{
        if (typeof value==="string" && value.startsWith(prefix)) {
            const analysis=JSON.parse(value.slice(prefix.length));
            for (const frame of analysis.quality) {
                sets.push(frame.references.map(([leftX,target,x,y])=>({leftX,target,x,y})));
            }
        }
        return value;
    });
    assert(sets.length);
    for (const [version,api] of versions) {
        const errors=[];
        const start=performance.now();
        for (const points of sets) {
            for (let fold=0;fold<5;fold++) {
                const train=points.filter((_,i)=>i%5!==fold);
                const fit=api.FitStereo(train,width,[1,2,3,4,5],[0,0,0,1,0,0,0]);
                for (let i=fold;i<points.length;i+=5)
                    errors.push(Math.abs(api.VerticalError(points[i],fit.key,width)));
            }
        }
        assert(errors.every(Number.isFinite));
        rows.push({project,version,points:errors.length,
            mean:(errors.reduce((a,b)=>a+b,0)/errors.length).toFixed(4),
            p95:api.Quantile(errors,0.95).toFixed(4),ms:Math.round(performance.now()-start)});
    }
}
console.table(rows);
