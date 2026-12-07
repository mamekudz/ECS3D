import {execFileSync} from "node:child_process";
import {mkdirSync,copyFileSync} from "node:fs";
import path from "node:path";
import {writeNativeManifest} from "./native-manifest.mjs";

const output = path.resolve("dist/cpu");
const library = {
    darwin: "libECS3DLocal.dylib",
    linux: "libECS3DLocal.so",
    win32: "ECS3DLocal.dll"
}[process.platform];
if (!library) throw Error("Unsupported platform: "+process.platform);
mkdirSync(output,{recursive:true});
const options = {stdio:"inherit",windowsHide:true};
execFileSync("dotnet",["publish","tools/NativeHelper.csproj","-c","Release",
    "--artifacts-path","dist/dotnet","-o",output,...process.argv.slice(2)],options);
const gpu = process.env.ECS3D_PORTABLE_GPU === "1";
const destination = path.join(output,library);
if (gpu) {
    execFileSync("cargo",["rustc","--release","--lib","--","--cfg","ecs_gpu","--cfg","ecs_portable"],options);
    const binary = process.platform === "win32" ? "ecs3d_local.dll" : "libecs3d_local"+path.extname(library);
    copyFileSync(path.join("target","release",binary),destination);
} else {
    execFileSync("rustc",["--crate-type=cdylib","-O","local.rs","-o",destination],options);
}
await writeNativeManifest(output,gpu);
