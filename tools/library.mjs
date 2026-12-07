import assert from "node:assert/strict";
import {installers} from "../website/packages.mjs";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createHash } from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import { createServer } from "node:net";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const ROOT = path.resolve(import.meta.dirname, "..");
const read = file => JSON.parse(fs.readFileSync(file, "utf8"));
const write = (file, value) => fs.writeFileSync(file, JSON.stringify(value, null, 2) + "\n");
const hash = file => createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const run = (command, args, options = {}) => execFileSync(command, args, {
    cwd: ROOT, encoding: "utf8", windowsHide: true, ...options
})?.trim();
const REPO = "https://github.com/mamekudz/ECS3D";
const VERSION = read(path.join(ROOT, "package.json")).version;
const NUMBER = VERSION.split("-")[0];
const TAG = "v" + VERSION;
const COMPILER = "1.100.1";
const BASE = path.join(ROOT, "dist", "library");
export const OUTPUT = path.join(BASE, TAG);
const ZIP = "ECS3D-" + TAG + ".zip";
const DESCRIPTIONS = {
    preview: "View a full side-by-side stereo pair as a red/cyan anaglyph, overlay, difference or interlaced image. The optional ECS3D panel ships separately.",
    local: "Match local color and brightness between the two halves of a full side-by-side stereo frame. Experimental. Align the pair first.",
    align: "Correct rotation, vertical offset, scale and perspective on the right-eye layer. Adjust the controls manually or import ECS3D keys. Defaults preserve the original image."
};

function _Temporary(prefix) {
    return fs.mkdtempSync(path.join(os.tmpdir(), "ecs3d-" + prefix + "-"));
}

function _Cli(cli, profile) {
    const env = {...process.env, EFFECTCRAFT_CONFIG_DIR: profile};
    const execute = (command, params = {}) => JSON.parse(run(cli,
        ["--empty", "exec", command, "--params", JSON.stringify(params)], {env}));
    const folder = execute("library.list").folder;
    assert(path.resolve(folder).startsWith(path.resolve(profile) + path.sep), "Isolated profile required");
    return execute;
}

function _Render(file, manifest) {
    const module = new WebAssembly.Module(fs.readFileSync(file));
    assert.deepEqual(WebAssembly.Module.imports(module), []);
    for (const [width,height,scale] of [[320,180,1],[160,90,0.5],[642,358,1]]) {
        const wasm = new WebAssembly.Instance(module).exports;
        assert.equal(wasm.ec_api_version(), 1);
        const embedded = new Uint8Array(wasm.memory.buffer, wasm.ec_manifest_ptr(), wasm.ec_manifest_len());
        assert.deepEqual(JSON.parse(new TextDecoder().decode(embedded)), manifest);
        const values = manifest.params.map(item => item.default);
        // The ABI allows ec_alloc to reuse the previous buffer.
        const params = wasm.ec_alloc(values.length * 8 + width * height * 16);
        const pixels = params + values.length * 8;
        new Float64Array(wasm.memory.buffer, params, values.length).set(values);
        const input = Float32Array.from({length:width*height*4}, (_,i) => i%4===3 ? 1 : (i%251)/250);
        function render() {
            new Float32Array(wasm.memory.buffer,pixels,input.length).set(input);
            assert.equal(wasm.ec_render(pixels,width,height,params,values.length,1.25,scale),0,manifest.id);
            const result = new Float32Array(wasm.memory.buffer,pixels,input.length).slice();
            assert(result.every(Number.isFinite),manifest.id);
            return createHash("sha256").update(result).digest("hex");
        }
        assert.equal(render(),render(),manifest.id + " non-deterministic");
    }
}

function _Package(manifest, file) {
    const suffix = manifest.id.split(".").at(-1);
    assert(DESCRIPTIONS[suffix]);
    return {
        id:"io.github.mamekudz.ecs3d." + suffix,
        name:manifest.name, author:manifest.author, description:DESCRIPTIONS[suffix],
        license:"MIT", repo:REPO, tags:["stereo","video","s3d"],
        versions:[{
            version:NUMBER, api:1, minApp:"0.26.0",
            url:REPO + "/releases/download/" + TAG + "/" + path.basename(file),
            sha256:hash(file), size:fs.statSync(file).size, effects:[manifest.id]
        }]
    };
}

async function _TestLibrary(cli, catalogFile) {
    const profile = _Temporary("library");
    const execute = _Cli(cli,profile);
    const catalog = read(catalogFile);
    const refresh = execute("library.refresh",{catalog:pathToFileURL(catalogFile).href,wait:true});
    assert.equal(refresh.packages,catalog.packages.length);
    const report = [];
    for (const entry of catalog.packages) {
        const params = {id:entry.id,wait:true};
        const version = entry.versions[0];
        const preview = execute("library.preview",params);
        assert.equal(preview.effect.id,version.effects[0]);
        assert.equal(preview.effect.version,VERSION);
        assert(preview.frames>0);
        const install = execute("library.install",params);
        assert.equal(install.installed,true);
        assert.equal(install.version,NUMBER);
        report.push({id:entry.id,frames:preview.frames,changes:preview.changes,installed:install.version});
    }
    const state = execute("library.list");
    for (const entry of catalog.packages) {
        const item = state.packages.find(value=>value.id===entry.id);
        assert.equal(item.installed,NUMBER);
        const installed = path.join(state.folder,entry.id,NUMBER,entry.id+".wasm");
        assert.equal(hash(installed),entry.versions[0].sha256);
        const loaded = execute("effect.plugins.load",{path:installed});
        assert(loaded.loaded.some(effect=>effect.id===entry.versions[0].effects[0]));
    }
    await _Desktop(cli,profile,execute=>{
        const plugins = execute("effect.plugins.list").plugins;
        for (const entry of catalog.packages) {
            assert(plugins.some(plugin=>plugin.id===entry.versions[0].effects[0]),entry.id);
        }
    });
    console.table(report);
    return report;
}

async function _Desktop(cli,profile,test) {
    const server = createServer();
    server.listen(0,"127.0.0.1");
    await once(server,"listening");
    const port = String(server.address().port);
    await new Promise(resolve=>server.close(resolve));
    const editor = path.join(path.dirname(cli),process.platform==="win32"?"effectcraft.exe":"effectcraft");
    fs.accessSync(editor);
    const child = spawn(editor,["--control",port],{
        windowsHide:true,stdio:"ignore",env:{...process.env,EFFECTCRAFT_CONFIG_DIR:profile}
    });
    await once(child,"spawn");
    const execute = (command,params={}) => JSON.parse(run(cli,
        ["--bridge",port,"exec",command,JSON.stringify(params)],{stdio:"pipe",timeout:30000}));
    let owned = false;
    try {
        for (let attempt=0; attempt<60; attempt++) {
            if (child.exitCode!==null) throw new Error("EffectCraft test instance exited");
            let state;
            try { state = execute("library.list"); }
            catch { await delay(300); continue; }
            assert(path.resolve(state.folder).startsWith(path.resolve(profile)+path.sep),"Unexpected EffectCraft profile");
            owned = true;
            return test(execute);
        }
        throw new Error("EffectCraft test instance did not start");
    } finally {
        if (owned) {
            try { execute("app.quit"); } catch { /* The bridge can close before replying. */ }
        }
        for (let i=0; child.exitCode===null && i<30; i++) await delay(100);
        if (child.exitCode===null) child.kill();
    }
}

async function _TestBundle(cli, folder, modules) {
    const profile = _Temporary("bundle");
    await _Desktop(cli,profile,execute=>{
        const result = execute("effect.plugins.install",{folder});
        assert.deepEqual(result.errors,[]);
        assert.deepEqual(result.panels,["ECS3D.jsx"]);
        assert.equal(result.loaded.length,modules.length);
    });
    await _Desktop(cli,profile,execute=>{
        const plugins = execute("effect.plugins.list").plugins;
        for (const item of modules) assert(plugins.some(p=>p.id===read(item.manifest).id));
        assert(JSON.stringify(execute("file.scripts.list")).includes("ECS3D.jsx"));
    });
    for (const item of modules) {
        assert.equal(hash(path.join(profile,"Plug-ins",item.name)),hash(path.join(folder,item.name)));
    }
    const panel = path.join(profile,"Scripts","ScriptUI Panels","ECS3D.jsx");
    assert.equal(hash(panel),hash(path.join(folder,"ECS3D.jsx")));
    run(cli,["--empty","script",panel],{env:{...process.env,EFFECTCRAFT_CONFIG_DIR:profile}});
    console.log("Bundle installation and JSX smoke test passed",profile);
}

export async function Prepare({cli,modules,installer,python,rust,compile}) {
    assert.equal(run(rust,["-V"]).split(" ")[1],COMPILER,"Use rustc "+COMPILER);
    const work = _Temporary("release");
    const assets = path.join(work,"assets");
    const bundle = path.join(work,"bundle");
    fs.mkdirSync(assets);
    fs.mkdirSync(bundle);
    compile(assets);
    compile(bundle);
    const packages = [];
    for (const item of modules) {
        const manifest = read(item.manifest);
        assert.equal(manifest.version,VERSION);
        const file = path.join(assets,item.name);
        assert.equal(hash(file),hash(path.join(bundle,item.name)),"Rebuild mismatch");
        assert.equal(hash(file),hash(item.output),"Installer WASM mismatch");
        _Render(file,manifest);
        // Analysis encodes measurements for ScriptUI. It is not a user-facing image effect.
        if (manifest.id !== "de.dongleware.ecs3d.analysis") packages.push(_Package(manifest,file));
    }
    for (const file of ["LICENSE","ECS3D.jsx"]) fs.copyFileSync(path.join(ROOT,file),path.join(bundle,file));
    const instructions = [
        "ECS3D "+VERSION+" for EffectCraft 0.26.0 (tested on Windows)",
        "Extract the ZIP. Use Effect > Install Effect Plug-in Bundle (Folder) and select the ECS3D folder.",
        "Alternatively copy the four WASM files into Plug-ins and ECS3D.jsx into Scripts/ScriptUI Panels in the EffectCraft settings directory.",
        "Check the errors list, restart EffectCraft and open Window > ECS3D.",
        "Use either the complete bundle or individual Library effects. Avoid duplicate effect IDs.",
        "The bundle includes the JSX panel, Align, Preview, Local Match and its internal analysis helper.",
        "Manuals: "+REPO+"/tree/"+TAG+"/docs/manual"
    ].join("\n")+"\n";
    fs.writeFileSync(path.join(bundle,"INSTALL.txt"),instructions);
    const archive = path.join(assets,ZIP);
    run(python,[path.join(ROOT,"tools/library_zip.py"),bundle,archive]);
    const unpacked = path.join(work,"unpacked");
    run(python,["-m","zipfile","-e",archive,unpacked]);
    await _TestBundle(cli,path.join(unpacked,"ECS3D"),modules);
    const catalog = {schema:1,packages};
    write(path.join(work,"index.json"),catalog);
    const local = structuredClone(catalog);
    for (const entry of local.packages) {
        const version = entry.versions[0];
        version.url = pathToFileURL(path.join(assets,path.basename(version.url))).href;
    }
    const localFile = path.join(work,"local.json");
    write(localFile,local);
    write(path.join(work,"tests.json"),await _TestLibrary(cli,localFile));
    const setup = path.basename(installer);
    fs.copyFileSync(installer,path.join(assets,setup));
    writeChecksums(assets);
    fs.writeFileSync(path.join(work,"release.md"),"# ECS3D "+VERSION+"\n\n"+
        "macOS (Intel and Apple Silicon): install the unsigned PKG for your account.\n\n"+
        "Linux x64: extract the archive and run `sh ecs3d/install.sh`, or install the DEB and run `ecs3d-install` as your desktop user.\n\n"+
        "Restart EffectCraft and choose Effect > Scan for Effect Helpers, then Window > ECS3D.\n\n"+
        "Windows x64: close EffectCraft and run **"+setup+"** to install the panel, WASM effects and native Local Match. "+
        "In EffectCraft, choose **Effect > Scan for Effect Helpers**, then **Window > ECS3D**. "+
        "Auto uses Direct3D 11 for dense matching when available and falls back to CPU.\n\n"+
        "For the portable WASM and panel installation, download **"+ZIP+"**.\n\n"+instructions+
        "\nThe individual WASM downloads are for advanced installation. ECS3DAnalysis.wasm is an internal helper. Local Match is experimental. Synchronization supports optional subframe interpolation and experimental clock drift correction. Back up projects before testing.\n");
    const images = ["effectcraft","videos"].map(name=>"![ECS3D "+name+"](https://raw.githubusercontent.com/mamekudz/ECS3D/"+TAG+"/website/"+name+".webp)").join("\n\n");
    fs.writeFileSync(path.join(work,"pull-request.md"),"# Add ECS3D stereo video effects for EffectCraft\n\n"+
        packages.map(entry=>"- **"+entry.name+"** — "+entry.description).join("\n")+
        "\n\nThese MIT-licensed modules use WebAssembly ABI 1. Each entry installs one effect. For synchronized capture pairs, automatic alignment and keyframe editing, use the separate full bundle with its JSX panel. The analysis helper is private to that workflow.\n\n"+
        "Tested with EffectCraft 0.26.0 on Windows using isolated profiles, library previews, installation and repeated renders. Align intentionally starts at identity to preserve the input until controls are adjusted.\n\n"+
        "[Source]("+REPO+"/tree/"+TAG+") · [Release]("+REPO+"/releases/tag/"+TAG+")\n\nThe screenshots show the complete bundle.\n\n"+images+"\n");
    for (const entry of local.packages) {
        const version = entry.versions[0];
        version.url = pathToFileURL(path.join(OUTPUT,"assets",path.basename(version.url))).href;
    }
    write(localFile,local);
    fs.mkdirSync(BASE,{recursive:true});
    const stage = fs.mkdtempSync(path.join(BASE,"stage-"));
    for (const name of ["assets","index.json","local.json","tests.json","release.md","pull-request.md"]) {
        fs.cpSync(path.join(work,name),path.join(stage,name),{recursive:true});
    }
    const previous = stage+"-previous";
    if (fs.existsSync(OUTPUT)) fs.renameSync(OUTPUT,previous);
    try {
        fs.renameSync(stage,OUTPUT);
    } catch (error) {
        if (fs.existsSync(previous)) fs.renameSync(previous,OUTPUT);
        throw error;
    }
    if (fs.existsSync(previous)) fs.rmSync(previous,{recursive:true});
    console.log(OUTPUT);
}

export function TestLocal(cli) {
    return _TestLibrary(cli,path.join(OUTPUT,"local.json"));
}

const REFERENCE = "0702e31545ece58f74b74884307e1ea3ba93ce17";
const REFERENCE_FILES = {
    "schema.json":"530d64212d3b4f78b98fc67e29221cc7059f844e44857935b6185c174bc3cd68",
    "index.json":"fe6b5ab96579726879ca013c4d52a8fb096cd2a9a0a4c8a53606615b40f359bb",
    "scripts/validate.sh":"c727abfc2219fbf04e8af6af6d3dce4a05388a0576c8648ef6d064362925cd93"
};

function _Official() {
    return path.resolve(process.env.ECS3D_CATALOG || path.join(BASE,"reference",REFERENCE));
}

async function _EnsureReference() {
    if (process.env.ECS3D_CATALOG) return;
    console.log("Using the EffectCraft template. Regenerate against the actual fork before submitting.");
    for (const [name,expected] of Object.entries(REFERENCE_FILES)) {
        const file = path.join(_Official(),name);
        if (!fs.existsSync(file)) {
            const url = "https://raw.githubusercontent.com/storytold/effectcraft/"+REFERENCE+"/examples/plugin-catalog/"+name;
            const response = await fetch(url,{signal:AbortSignal.timeout(30000)});
            assert(response.ok,url+" HTTP "+response.status);
            const bytes = Buffer.from(await response.arrayBuffer());
            assert.equal(createHash("sha256").update(bytes).digest("hex"),expected,name);
            fs.mkdirSync(path.dirname(file),{recursive:true});
            fs.writeFileSync(file,bytes);
        }
        assert.equal(hash(file),expected,name);
    }
}

function _ValidateSchema(file) {
    const Ajv = createRequire(import.meta.url)("ajv/dist/2020");
    const validate = new Ajv({strict:false}).compile(read(path.join(_Official(),"schema.json")));
    assert(validate(read(file)),JSON.stringify(validate.errors));
}

export async function Validate(cli, published=false) {
    await _EnsureReference();
    const folder = _Official();
    const file = path.join(OUTPUT,"index.json");
    _ValidateSchema(file);
    if (published) {
        const downloads = _Temporary("downloads");
        run("gh",["release","download",TAG,"--repo","mamekudz/ECS3D","--dir",downloads]);
        const assets = path.join(OUTPUT,"assets");
        const sums = fs.readFileSync(path.join(downloads,"SHA256SUMS"),"utf8");
        const expected = new Set(fs.readdirSync(assets));
        for (const [suffix] of Object.values(installers)) expected.add("ECS3D-"+TAG+suffix);
        expected.delete("SHA256SUMS");
        for (const name of expected) {
            const digest = hash(path.join(downloads,name));
            assert(sums.split(/\r?\n/).includes(digest+"  "+name),"Invalid release checksum: "+name);
        }
        for (const name of fs.readdirSync(assets)) {
            if (name==="SHA256SUMS") continue;
            assert.equal(hash(path.join(downloads,name)),hash(path.join(assets,name)),name);
        }
    }
    console.log("Official JSON Schema passed");
    const bash = process.env.ECS3D_BASH || (process.platform==="win32" ? "C:/Program Files/Git/bin/bash.exe" : "bash");
    const unix = file => file.replaceAll("\\","/");
    // Native Windows jq otherwise appends CR to the last field of each TSV row.
    const args = process.platform==="win32"
        ? ["-c",'jq() { command jq -b "$@"; }; source "$0"',"scripts/validate.sh"]
        : ["scripts/validate.sh"];
    run(bash,[...args,unix(published ? file : path.join(OUTPUT,"local.json"))],{
        cwd:folder,stdio:"inherit",env:{...process.env,EFFECTCRAFT_CLI:unix(cli),SKIP_SCHEMA:published?"0":"1"}
    });
}

export async function MergeCatalog(python) {
    await _EnsureReference();
    const upstream = fs.readFileSync(path.join(_Official(),"index.json"),"utf8");
    const catalog = JSON.parse(upstream);
    assert.equal(catalog.schema,1);
    for (const entry of read(path.join(OUTPUT,"index.json")).packages) {
        const existing = catalog.packages.find(item=>item.id.toLowerCase()===entry.id.toLowerCase());
        const release = entry.versions[0];
        for (const other of catalog.packages) {
            if (other!==existing) assert(!other.versions.some(v=>v.effects.includes(release.effects[0])),"Effect ID collision");
        }
        if (!existing) catalog.packages.push(entry);
        else {
            assert(existing.id===entry.id && existing.repo===REPO,"Package ID collision");
            const prior = existing.versions.find(item=>item.version===release.version);
            if (prior) assert.deepEqual(prior,release,"Published versions are immutable");
            else existing.versions.unshift(release);
        }
    }
    const indent = upstream.match(/\n([ \t]+)"/)?.[1] || 2;
    const merged = path.join(OUTPUT,"submission.json");
    fs.writeFileSync(merged,JSON.stringify(catalog,null,indent)+"\n");
    _ValidateSchema(merged);
    const patch = run(python,["-c",[
        "import difflib, pathlib, sys",
        "a,b=[pathlib.Path(p).read_text(encoding='utf8').splitlines(True) for p in sys.argv[1:]]",
        "sys.stdout.buffer.write(''.join(difflib.unified_diff(a,b,'a/index.json','b/index.json')).encode())"
    ].join("\n"),path.join(_Official(),"index.json"),merged]);
    fs.writeFileSync(path.join(OUTPUT,"catalog.patch"),patch ? patch+"\n" : "");
}

export function ForkCatalog() {
    const upstream = "storytold/effectcraft-plugins";
    const info = JSON.parse(run("gh",["api","repos/"+upstream]));
    assert(info.full_name.toLowerCase()===upstream && !info.archived && info.allow_forking);
    run("gh",["repo","fork",upstream,"--clone=false","--remote=false"],{stdio:"inherit"});
}

export function CheckRelease(messages) {
    const git = (...args)=>run("git",args);
    if (git("branch","--show-current")!=="main") throw new Error(messages.branch);
    const releases = JSON.parse(run("gh",["api","--hostname","github.com","--paginate","--slurp",
        "repos/mamekudz/ECS3D/releases?per_page=100"],{maxBuffer:32*1024*1024}));
    const matching = releases.flat().filter(item=>item.tag_name===TAG);
    if (matching.length>1) throw new Error(messages.tag+" "+TAG);
    const refs = git("ls-remote",REPO+".git","refs/heads/main","refs/tags/"+TAG).split(/\r?\n/);
    const tagged=refs.some(line=>line.endsWith("\trefs/tags/"+TAG));
    const published=matching[0]?.draft===false;
    if (tagged!==published) throw new Error(messages.tag+" "+TAG);
    const remote = refs.find(line=>line.endsWith("\trefs/heads/main"))?.split("\t")[0];
    return {remote,publishedTag:published ? TAG : null,draft:published ? undefined : matching[0]};
}

export async function collectInstallers(commit) {
    const repo = ["--repo","mamekudz/ECS3D"];
    const findRun = () => JSON.parse(run("gh",["run","list",...repo,
        "--workflow","native.yml","--branch","main","--commit",commit,
        "--json","databaseId,status,conclusion,url,event,createdAt"]))
        .find(job=>["push","workflow_dispatch"].includes(job.event) &&
            (job.status!=="completed" || (job.conclusion==="success" &&
                Date.now()-Date.parse(job.createdAt)<24*3600000)));
    let job = findRun();
    if (!job) {
        run("gh",["workflow","run","native.yml","--ref","main",...repo]);
        for (let attempt=0; attempt<24 && !job; attempt++) {
            await delay(5000);
            job = findRun();
        }
    }
    assert(job,"No native build found for "+commit);
    console.log("Building macOS and Linux packages",job.url);
    const id = String(job.databaseId);
    if (job.status!=="completed") {
        run("gh",["run","watch",id,...repo,"--exit-status","--interval","15"],{stdio:"inherit"});
    }
    const folder = fs.mkdtempSync(path.join(os.tmpdir(),"ecs3d-installers-"));
    const assets = path.join(OUTPUT,"assets");
    try {
        run("gh",["run","download",id,...repo,"--pattern","installers-*","--dir",folder]);
        for (const key of ["mac","linux","deb"]) {
            const name = "ECS3D-"+TAG+installers[key][0];
            const runner = key==="mac" ? "macos-15" : "ubuntu-24.04";
            const file = path.join(folder,"installers-"+runner,name);
            assert(fs.statSync(file).size>0,"Empty installer "+name);
            fs.copyFileSync(file,path.join(assets,name));
        }
        writeChecksums(assets);
    } finally {
        fs.rmSync(folder,{recursive:true,force:true});
    }
}

function writeChecksums(assets) {
    const names = fs.readdirSync(assets).filter(name=>name!=="SHA256SUMS").sort();
    const lines = names.map(name=>hash(path.join(assets,name))+"  "+name);
    fs.writeFileSync(path.join(assets,"SHA256SUMS"),lines.join("\n")+"\n");
}

export function PublishRelease(commit,messages) {
    const {remote,draft,publishedTag}=CheckRelease(messages);
    if (publishedTag) throw new Error(messages.tag+" "+publishedTag);
    if (remote!==commit) throw new Error(messages.changed);
    const assets = path.join(OUTPUT,"assets");
    const files=fs.readdirSync(assets).sort((a,b)=>Number(a==="SHA256SUMS")-Number(b==="SHA256SUMS"));
    if (draft) {
        const changed=files.filter(name=>!draft.assets.some(asset=>asset.name===name &&
            asset.state==="uploaded" && asset.digest==="sha256:"+hash(path.join(assets,name))));
        if (changed.length) {
            run("gh",["release","upload",TAG,"--repo","mamekudz/ECS3D","--clobber",
                ...changed.map(name=>path.join(assets,name))],{stdio:"inherit"});
        }
    } else {
        run("gh",["release","create",TAG,"--repo","mamekudz/ECS3D","--draft","--target",commit,
            "--title","ECS3D "+VERSION,"--notes-file",path.join(OUTPUT,"release.md"),
            ...(VERSION.includes("-")?["--prerelease"]:[]),...files.map(name=>path.join(assets,name))],{stdio:"inherit"});
    }
    // Only expose a complete upload. A failed run can resume with the same tag.
    const staged=CheckRelease(messages);
    if (staged.remote!==commit || !staged.draft) throw new Error(messages.changed);
    const uploaded=staged.draft.assets;
    assert(uploaded.length===files.length && files.every(name=>uploaded.some(asset=>
        asset.name===name && asset.state==="uploaded" &&
        asset.digest==="sha256:"+hash(path.join(assets,name)))),
        "GitHub assets differ from the tested package. Check the release files and retry.");
    const published=JSON.parse(run("gh",["api","--hostname","github.com","--method","PATCH",
        "repos/mamekudz/ECS3D/releases/"+staged.draft.id,
        "-f","target_commitish="+commit,"-F","prerelease="+VERSION.includes("-"),"-F","draft=false"]));
    assert(published.draft===false && published.tag_name===TAG,"Check GitHub release status.");
    console.log(published.html_url);
}
