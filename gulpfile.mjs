import {writeNativeManifest} from "./tools/native-manifest.mjs";
import path from "node:path";
import * as Library from "./tools/library.mjs";
import { pathToFileURL } from "node:url";
import { Build, DIST, SITE, Sitemap, UpdateTranslations } from "./website/build.mjs";
import { execFileSync as runFile, spawn, spawnSync } from "node:child_process";

import { access, copyFile, mkdir, mkdtemp, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { homedir, tmpdir } from "node:os";
import { existsSync, readFileSync } from "node:fs";
import { InstallStringExtensions, LogAccordion, ReportProgress } from "gulp-mu-gulp-api";

// µGulp captures the command output even when Windows hides the console.
function execFileSync(command, args, options) {
    return runFile(command, args, { windowsHide: true, ...options });
}

InstallStringExtensions();

// A successful build is reusable only while both its inputs and outputs match.
async function buildIfChanged(name, inputs, recipe, outputs, build) {
    const directory = path.resolve("dist/native/cache");
    const file = path.join(directory,name+".json");
    const fingerprint = () => JSON.stringify([recipe,inputs.map(_Hash)]);
    const before = fingerprint();
    const state = () => JSON.stringify([before,outputs.map(_Hash)]);
    if (existsSync(file) && outputs.every(item=>existsSync(item)) && readFileSync(file,"utf8")===state()) {
        console.log(name+" ✓");
        return;
    }
    console.log(name+" → build");
    await build();
    if (before!==fingerprint()) throw new Error("Sources changed during build. Retry "+name);
    await mkdir(directory,{recursive:true});
    await writeFile(file,state());
}

export async function nativePlugin() {
    const output = path.resolve("dist/native");
    await mkdir(output, {recursive:true});
    const vswhere = path.join(process.env["ProgramFiles(x86)"],"Microsoft Visual Studio/Installer/vswhere.exe");
    const vs = execFileSync(vswhere,["-latest","-products","*","-requires","Microsoft.VisualStudio.Component.VC.Tools.x86.x64",
        "-property","installationPath"],{encoding:"utf8"}).trim();
    if (!vs) throw new Error("Visual Studio C++ x64 Build Tools and Windows SDK required");
    const settings = execFileSync("cmd.exe",["/d","/c","call VsDevCmd.bat -arch=x64 -no_logo && set"],
        {cwd:path.join(vs,"Common7/Tools"),encoding:"utf8"});
    const env = Object.fromEntries(settings.split(/\r?\n/).filter(line=>line.indexOf("=")>0)
        .map(line=>[line.slice(0,line.indexOf("=")),line.slice(line.indexOf("=")+1)]));
    env.ECS3D_SHADER=path.join(output,"match.cso");
    const object=path.join(output,"gpu.obj");
    const tool = name => execFileSync("where.exe",[name],{env,encoding:"utf8"}).split(/\r?\n/)[0];
    const rust = _RustTool("rustc");
    const version = execFileSync(rust,["-vV"],{env,encoding:"utf8"});
    const recipe = nativePlugin.toString();
    await buildIfChanged("shader",["tools/match.hlsl",tool("fxc.exe")],recipe,[env.ECS3D_SHADER],()=>{
        execFileSync("fxc.exe",["/nologo","/T","cs_5_0","/Fo",env.ECS3D_SHADER,"tools/match.hlsl"],{env,stdio:"inherit"});
    });
    await buildIfChanged("Direct3D",["tools/gpu.cpp",tool("cl.exe")],recipe+env.WindowsSDKVersion,[object],()=>{
        execFileSync("cl.exe",["/nologo","/c","/O2","/MT","/Fo"+object,"tools/gpu.cpp"],{env,stdio:"inherit"});
    });
    const dll=path.join(output,"ECS3DLocal.dll");
    await buildIfChanged("Local Match",["local.rs","depth.rs","native_depth.rs","native_flow.rs","local.json",object,env.ECS3D_SHADER],recipe+version,[dll],()=>{
        execFileSync(rust, ["--crate-type","cdylib","-O","--cfg","ecs_gpu","local.rs",
            "-C","target-feature=+crt-static","-C","link-arg="+object,"-l","d3d11","-l","dxgi","-o",dll],{env,stdio:"inherit"});
    });
    const compiler = path.join(process.env.SystemRoot, "Microsoft.NET/Framework64/v4.0.30319/csc.exe");
    const helper=path.join(output,"effectcraft-helper-ecs3d.exe");
    await buildIfChanged("Helper",["tools/NativeHelper.cs",compiler],recipe,[helper],()=>{
        execFileSync(compiler, ["/nologo", "/platform:x64", "/optimize+", "/r:System.Web.Extensions.dll",
            "/r:System.Runtime.Serialization.dll", "/out:"+helper,path.resolve("tools/NativeHelper.cs")], {stdio:"inherit"});
    });
    await writeNativeManifest(output,true);
}
export const µProjectTitle = "ECS3D";
export const µGroups = "collapsed";
const MANUAL = "docs/manual/de-DE.src.docx";
const REPOSITORY = "https://github.com/mamekudz/ECS3D.git";

function _Git(...args) {
    return execFileSync("git", args, {
        encoding: "utf8", stdio: ["inherit", "pipe", "inherit"]
    }).trim();
}

export async function gitStatus() {
    console.log(_Git("status", "--short", "--branch", "--untracked-files=all"));
}

// EffectCraft expands relative footage paths when saving the example.
async function portableSanyoPaths() {
    const folder = path.join(root, "examples", "SANY");
    const project = path.join(folder, "SANY.ecproj");
    const original = await readFile(project, "utf8");
    const portable = original.replace(/("path"\s*:\s*)("(?:\\.|[^"\\])*")/g,
        (entry, prefix, encoded) => {
            const file = JSON.parse(encoded);
            if (!path.win32.isAbsolute(file)) return entry;
            const name = path.win32.basename(file);
            if (!/^SANY001[23]\.mp4$/i.test(name)) return entry;
            const local = path.win32.normalize(path.join(folder, name));
            if (path.win32.normalize(file).toLowerCase() !== local.toLowerCase()) return entry;
            return prefix + JSON.stringify(name.slice(0,8).toUpperCase() + ".mp4");
        });
    if (portable !== original) await writeFile(project, portable);
}

export async function gitCommit() {
    await portableSanyoPaths();
    const message = process.env.ECS3D_COMMIT?.trim() || "Update ECS3D " + _Version((await _ReadJson("RELEASES.json"))[0]);
    _Git("add", "--all", "--", ".");
    if (_Git("diff", "--cached", "--name-only")) {
        console.log(_Git("commit", "-m", message));
    }
    await gitStatus();
}

function ensureOrigin() {
    if (!_Git("remote").split(/\s+/).includes("origin")) {
        _Git("remote", "add", "origin", REPOSITORY);
    }
    for (const flags of [[], ["--push"]]) {
        const url = _Git("remote", "get-url", ...flags, "--all", "origin");
        if (!/^(https:\/\/github\.com\/|git@github\.com:)mamekudz\/ECS3D(\.git)?$/i.test(url)) {
            throw new Error('Check the GitHub address of origin.<context="Git push"/>'.i18xTrans());
        }
    }
}

export async function gitPush() {
    if (_Git("branch", "--show-current") !== "main" || _Git("status", "--porcelain")) {
        throw new Error('Commit pending changes and switch to main before pushing.<context="Git push"/>'.i18xTrans());
    }
    ensureOrigin();
    _Git("fetch", "origin");
    if (_Git("ls-remote", "--heads", "origin", "refs/heads/main")) {
        _Git("fetch", "origin", "refs/heads/main");
        console.log(_Git("merge", "--no-edit", "--allow-unrelated-histories", "FETCH_HEAD"));
    }
    console.log(_Git("push", "--set-upstream", "origin", "main:main"));
}

gitStatus.µGroup = gitCommit.µGroup = gitPush.µGroup = "Git";
gitCommit.µDescription = 'Commit all project changes locally.<context="Git task"/>'.i18xRegister();
gitPush.µDescription = 'Merge remote main and push to GitHub.<context="Git task"/>'.i18xRegister();
const PYTHON = process.env.ECS3D_PYTHON || "python";

async function _ReadJson(_file) {
    return JSON.parse(await readFile(_file, "utf8"));
}

function _Version(_entry) {
    return [_entry.main, _entry.minor, _entry.revision].join(".") + (_entry.beta ? "-beta" : "");
}

async function Releases() {
    const history = await _ReadJson("RELEASES.json");
    const items = history.map(entry => ({
        summary: "v" + _Version(entry) + " · " + entry.date,
        lines: entry.info.map(line => line.i18xTrans())
    }));
    LogAccordion({ title: 'Release history<context="release history title"/>'.i18xTrans(), items });
}
Releases.µAutoClose = false;

async function githubPages(resource) {
    const results = [];
    for (let page = 1; ; page++) {
        const url = "https://api.github.com/repos/mamekudz/ECS3D/releases" + resource + "?per_page=100&page=" + page;
        const response = await fetch(url, {
            headers: {Accept:"application/vnd.github+json", "User-Agent":"ECS3D-microGulp"},
            signal:AbortSignal.timeout(20000)
        }).catch(error => {
            throw new Error(url + " · " + (error.cause?.code || error.message), {cause:error});
        });
        if (!response.ok) {
            const reset = response.headers.get("x-ratelimit-reset");
            const retry = reset && response.headers.get("x-ratelimit-remaining")==="0"
                ? " (" + new Date(Number(reset)*1000).toLocaleString() + ")" : "";
            throw new Error("GitHub API HTTP " + response.status + retry + " " + url);
        }
        results.push(...await response.json());
        if (!response.headers.get("link")?.includes('rel="next"')) return results;
    }
}

export async function releaseDownloads() {
    const items = [];
    let total = 0, packages = 0;
    for (const release of await githubPages("")) {
        if (release.draft) continue;
        const assets = await githubPages("/" + release.id + "/assets");
        let downloads = 0, zip = 0;
        const lines = assets.map(asset => {
            downloads += asset.download_count;
            if (/\.zip$/i.test(asset.name)) zip += asset.download_count;
            return asset.name + " · " + asset.download_count;
        });
        total += downloads;
        packages += zip;
        items.push({summary:release.tag_name + " · ZIP " + zip + " · Σ " + downloads, lines});
    }
    const title = 'GitHub release downloads<context="downloads"/>'.i18xTrans();
    console.log(title + " · ZIP " + packages + " · Σ " + total);
    if (items.length) LogAccordion({title,items});
}
releaseDownloads.µAutoClose = false;
releaseDownloads.µDisplayName = 'GitHub release downloads<context="µDisplayName"/>'.i18xRegister();
releaseDownloads.µTooltip = 'ZIP and all asset downloads by release, including prereleases<context="µTooltip"/>'.i18xRegister();

async function checkReleaseLanguages(history) {
    for (const locale of ["en-US", "de-DE", "es-ES", "fr-FR", "ja-JP", "ko-KR", "ru-RU", "zh-CN"]) {
        const file = "i18x/gulp/" + locale + ".json";
        const messages = await _ReadJson(file);
        for (const release of history) {
            for (const key of release.info) {
                if (!messages[key]?.trim()) throw new Error(file + " → " + key);
            }
        }
    }
}

async function Manual() {
    await checkReleaseLanguages(await _ReadJson("RELEASES.json"));
    await access(MANUAL);
    execFileSync("powershell.exe", ["-NoProfile", "-Command", "Invoke-Item -LiteralPath '" + MANUAL + "'"]);
}

function buildManuals() {
    execFileSync(PYTHON, ["tools/manuals.py"], {cwd:root, stdio:"inherit", windowsHide:true});
}

async function Check() {
    await buildPanelLanguages(true);
    const history = await _ReadJson("RELEASES.json");
    await checkReleaseLanguages(history);
    const manifest = await _ReadJson("package.json");
    const releaseVersion = history.length ? _Version(history[0]) : "—";
    if (releaseVersion !== manifest.version) {
        throw new Error('Version mismatch<context="release check"/>'.i18xTrans() +
            " (RELEASES.json: " + releaseVersion + ", package.json: " + manifest.version + ")");
    }
    await access(MANUAL);
    buildManuals();
    execFileSync(PYTHON, ["-c", "import ast, pathlib, zipfile; ast.parse(pathlib.Path('ecs3d.py').read_text(encoding='utf8')); zipfile.ZipFile('" + MANUAL + "').read('word/document.xml')"]);
}

export async function batchStereo() {
    const {processQueue}=await import("./tools/batch.mjs");
    await Plugin();
    await processQueue(process.env.ECS3D_BATCH || "batch.local.json",cli,panelSource,modules.map(item=>item.output));
}

async function Preview() {
    const args = JSON.parse(process.env.ECS3D_ARGS || "[]");
    if (!Array.isArray(args) || args.some(arg => typeof arg !== "string")) {
        throw new Error('ECS3D_ARGS must be a JSON array of strings.');
    }
    if (!args.length) return openDemo();
    execFileSync(PYTHON, ["ecs3d.py", ...args], { cwd:root, stdio:"inherit" });
}
batchStereo.µDisplayName = 'Process stereo queue · <version/><context="µDisplayName"/>'.i18xRegister();
batchStereo.µGroup = 'Development<context="µGroup"/>'.i18xRegister();

const wasmTarget = "wasm32-unknown-unknown";
function _RustTool(name) {
    const home = process.env.CARGO_HOME || path.join(homedir(), ".cargo");
    const file = path.join(home, "bin", process.platform === "win32" ? name + ".exe" : name);
    return existsSync(file) ? file : name;
}

async function _InstallRustup() {
    const arch = { x64: "x86_64", arm64: "aarch64", ia32: "i686" }[process.arch];
    if (!arch) throw new Error("Rustup: https://rustup.rs/");
    const url = "https://static.rust-lang.org/rustup/dist/" + arch + "-pc-windows-msvc/rustup-init.exe";
    console.log(url);
    const [binary, checksum] = await Promise.all([fetch(url), fetch(url + ".sha256")]).catch(error => {
        throw new Error("Rustup: " + (error.cause?.message || error.message) + " (https://rustup.rs/)", { cause: error });
    });
    if (!binary.ok || !checksum.ok) throw new Error("Rustup HTTP " + binary.status + " / " + checksum.status);
    const bytes = Buffer.from(await binary.arrayBuffer());
    const expected = (await checksum.text()).trim().split(/\s+/)[0];
    if (createHash("sha256").update(bytes).digest("hex") !== expected) throw new Error("Rustup SHA-256");
    const folder = await mkdtemp(path.join(tmpdir(), "ecs3d-rust-"));
    try {
        const installer = path.join(folder, "rustup-init.exe");
        await writeFile(installer, bytes);
        execFileSync(installer, ["-y", "--profile", "minimal", "--default-toolchain", "stable"], { stdio: "inherit" });
    } finally {
        await rm(folder, { recursive: true, force: true });
    }
}

export async function setupRust() {
    const probe = spawnSync(_RustTool("rustup"), ["--version"], {windowsHide:true});
    if (probe.error?.code === "ENOENT" && process.platform === "win32") await _InstallRustup();
    else if (probe.error) throw probe.error;
    execFileSync(_RustTool("rustup"), ["toolchain", "install", "stable", "--profile", "minimal",
        "--target", wasmTarget], { stdio: "inherit" });
    _CompileWasm(_RustTool("rustup"), ["run", "stable", "rustc"]);
}

function _CompileWasm(command, prefix, destination = import.meta.dirname, selected = modules) {
    const args = ["--edition=2021", "--target=" + wasmTarget, "--crate-type=cdylib",
        "-O", "-C", "strip=symbols"];
    for (const {source,output} of selected) {
        execFileSync(command, [...prefix, ...args, path.basename(source), "-o", path.join(destination, path.basename(output))], { cwd: import.meta.dirname, stdio: "inherit" });
    }
}

async function Plugin() {
    for (const [command, prefix] of [[_RustTool("rustc"), []], [_RustTool("rustup"), ["run", "stable", "rustc"]]]) {
        const probe = spawnSync(command, [...prefix, "--print", "target-libdir", "--target", wasmTarget], { encoding: "utf8", windowsHide:true });
        if (probe.error && probe.error.code !== "ENOENT") throw probe.error;
        if (probe.status === 0 && existsSync(probe.stdout.trim())) {
            const version=execFileSync(command,[...prefix,"-vV"],{encoding:"utf8"});
            for (const item of modules) {
                await buildIfChanged(item.name,[item.source,item.manifest,...(item.name==="ECS3DPreview.wasm"?["depth.rs"]:[])],version+_CompileWasm.toString(),
                    [item.output],()=>_CompileWasm(command,prefix,import.meta.dirname,[item]));
            }
            return;
        }
    }
    console.log("ECS3D: Rust + " + wasmTarget + " (setupRust)");
    await setupRust();
}

export { Check as check, Check as default, Manual as manual, Plugin as plugin, Preview as preview, Releases as releases };

export async function BackupToNas() {
    const target = process.env.MU_NAS_BACKUP || "\\\\192.168.0.197\\nas16tb\\Projects\\ECS3D";
    if (!path.isAbsolute(target) || path.resolve(target) === path.parse(target).root) {
        throw new Error('Choose a dedicated, absolute backup folder.<context="NAS backup"/>'.i18xTrans());
    }
    const source = await realpath(import.meta.dirname);
    const absolute = path.resolve(target);
    const parent = await realpath(path.dirname(absolute));
    const destination = path.join(parent, path.basename(absolute));
    let resolved = destination;
    try {
        resolved = await realpath(destination);
    } catch (_error) {
        if (_error.code !== "ENOENT") throw _error;
    }
    if (path.relative(destination, resolved) || path.basename(resolved).toLowerCase() !== "ecs3d") {
        throw new Error('Select a dedicated ECS3D folder for mirroring.<context="NAS backup"/>'.i18xTrans());
    }
    for (const [outer, inner] of [[source, resolved], [resolved, source]]) {
        const offset = path.relative(outer, inner);
        if (!path.isAbsolute(offset) && offset !== ".." && !offset.startsWith(".." + path.sep)) {
            throw new Error('Backup directories must be separate.<context="NAS backup"/>'.i18xTrans());
        }
    }
    await mkdir(destination, { recursive: true });
    console.log(source + " -> " + resolved);
    // Mirror a filtered copy so obsolete caches on the NAS are purged too.
    const staging = await mkdtemp(path.join(tmpdir(), "ecs3d-mirror-"));
    try {
        await _Robocopy([source, staging, "/E",
              "/XD", staging, DIST, "node_modules", ".microgulp", ".npm-cache", ".venv", "__pycache__", "target",
            "/XF", "~$*.docx", "probeL.png", "probeR.png", "*.pyc"]);
        await access(path.join(staging, "gulpfile.mjs"));
        await _Robocopy([staging, resolved, "/E", "/PURGE", "/IS", "/IT"]);
    } finally {
        await rm(staging, { recursive: true, force: true });
    }
}

async function _Robocopy(args) {
    args.push("/XJ", "/R:2", "/W:1", "/NP", "/NFL", "/NDL");
    await new Promise((_resolve, _reject) => {
        const child = spawn("robocopy.exe", args, { stdio: "inherit", windowsHide: true });
        child.once("error", _reject);
        child.once("close", _code => {
            if (_code !== null && _code >= 0 && _code < 8) _resolve();
            else _reject(new Error("Robocopy: " + _code));
        });
    });
}

BackupToNas.displayName = "backup:nas";
BackupToNas.µDisplayName = 'Back up to NAS · <version/><context="µDisplayName"/>'.i18xRegister();
BackupToNas.µGroup = 'Maintenance<context="µGroup"/>'.i18xRegister();
BackupToNas.µDescription = 'Replace the NAS project copy and delete obsolete files and folders.<context="NAS backup"/>'.i18xRegister();

gitStatus.µDisplayName = 'Show Git status<context="µDisplayName"/>'.i18xRegister();
gitCommit.µDisplayName = 'Commit changes · <version/><context="µDisplayName"/>'.i18xRegister();
gitPush.µDisplayName = 'Push to GitHub · <version/><context="µDisplayName"/>'.i18xRegister();
Check.µDisplayName = 'Check project · <version/><context="µDisplayName"/>'.i18xRegister();
Manual.µDisplayName = 'Open user manual · <version/><context="µDisplayName"/>'.i18xRegister();
Plugin.µDisplayName = 'Build EffectCraft plug-in · <version/><context="µDisplayName"/>'.i18xRegister();
Preview.µDisplayName = 'Run stereo preview · <version/><context="µDisplayName"/>'.i18xRegister();
Releases.µDisplayName = 'Show release history<context="µDisplayName"/>'.i18xRegister();
Releases.µGroup = 'Info<context="µGroup"/>'.i18xRegister();
releaseDownloads.µGroup = Releases.µGroup;
Manual.µGroup = 'Documentation<context="µGroup"/>'.i18xRegister();
Check.µGroup = Plugin.µGroup = Preview.µGroup = 'Development<context="µGroup"/>'.i18xRegister();

const root = import.meta.dirname;
const host = process.env.EFFECTCRAFT_HOME || path.join(process.env.ProgramFiles || "C:/Program Files", "EffectCraft");
const editor = path.join(host, "effectcraft.exe");
const cli = path.join(host, "effectcraft-cli.exe");
const profile = path.join(process.env.APPDATA || path.join(homedir(), "AppData", "Roaming"), "EffectCraft");
const panelFile = path.join(profile, "Scripts", "ScriptUI Panels", "ECS3D.jsx");
const receiptFile = path.join(profile, "ECS3D-install.json");
const panelSource = path.join(root, "ECS3D.jsx");
const modules = [
    ["align.rs", "manifest.json", "ECS3D.wasm"],
    ["local.rs", "local.json", "ECS3DLocal.wasm"],
    ["preview.rs", "preview.json", "ECS3DPreview.wasm"],
    ["analysis.rs", "analysis.json", "ECS3DAnalysis.wasm"]
].map(([source, manifest, name]) => ({
    source: path.join(root, source),
    manifest: path.join(root, manifest),
    name,
    output: path.join(root, name),
    installed: path.join(profile, "Plug-ins", name)
}));
const sources = [path.join(root,"depth.rs"), path.join(root, "package.json"), panelSource,
    ...modules.flatMap(item => [item.source, item.manifest])];

function _Hash(file) {
    return createHash("sha256").update(readFileSync(file)).digest("hex");
}

function _Installed() {
    try {
        return JSON.parse(readFileSync(receiptFile, "utf8"));
    } catch {
        return null;
    }
}

function _NeedsSetup() {
    try {
        const installed = _Installed();
        return !installed || installed.sources !== sources.map(_Hash).join(":") ||
            _Hash(panelFile) !== _Hash(panelSource) || modules.some(item => {
                const expected = installed.modules?.[item.name];
                return _Hash(item.installed) !== expected ||
                    (existsSync(item.output) && _Hash(item.output) !== expected);
            });
    } catch {
        return true;
    }
}

function _VerifyPlugin(file, manifest) {
    const output = execFileSync(cli, ["--empty", "exec", "effect.plugins.load", "--params",
        JSON.stringify({path:file})], {encoding:"utf8"});
    const result = JSON.parse(output);
    if (result.errors.length || !result.loaded.some(item => item.id === manifest.id &&
        item.version === manifest.version && item.params === manifest.params.length)) {
        throw new Error(output);
    }
}

// Stage replacements beside their destinations. Keep the previous files until verification succeeds.
async function _InstallFiles(files, verify) {
    const backups = [];
    try {
        for (const [file, bytes] of files) {
            const folder = path.dirname(file);
            await mkdir(folder, {recursive:true});
            const stage = await mkdtemp(path.join(folder, ".ecs3d-"));
            const pending = path.join(stage, "new");
            const previous = path.join(stage, "previous");
            const entry = {file, stage, previous, saved:false, written:false};
            backups.push(entry);
            await writeFile(pending, bytes);
            if (existsSync(file)) {
                await copyFile(file, previous);
                entry.saved = true;
            }
            await rename(pending, file);
            entry.written = true;
            console.log(file);
        }
        await verify();
    } catch (error) {
        const failures = [error];
        for (const entry of backups.reverse()) {
            if (!entry.written) continue;
            try {
                if (entry.saved) await rename(entry.previous, entry.file);
                else await rm(entry.file, {force:true});
            } catch (restoreError) {
                entry.keep = true;
                failures.push(restoreError);
                console.error(entry.stage);
            }
        }
        if (failures.length > 1) throw new AggregateError(failures, error.message);
        throw error;
    } finally {
        for (const entry of backups) {
            if (!entry.keep) await rm(entry.stage, {recursive:true, force:true});
        }
    }
}

function _VerifyPanel() {
    execFileSync(cli, ["--empty", "script", panelFile], {stdio:"inherit"});
}

export async function installPanel() {
    await panelLanguages();
    await _InstallFiles([[panelFile, await readFile(panelSource)]], _VerifyPanel);
}

export async function setup() {
    await panelLanguages();
    ReportProgress(0.05, "EffectCraft");
    await Promise.all([access(editor), access(cli)]);
    const manifest = await _ReadJson(path.join(root, "package.json"));
    const fingerprint = sources.map(_Hash).join(":");
    ReportProgress(0.2, "Rust / WebAssembly");
    await Plugin();
    ReportProgress(0.65, "ECS3D / WebAssembly");
    const receipt = {version:manifest.version, sources:fingerprint, modules:{}};
    const files = [];
    const manifests = await Promise.all(modules.map(item => _ReadJson(item.manifest)));
    for (const [index, item] of modules.entries()) {
        _VerifyPlugin(item.output, manifests[index]);
        receipt.modules[item.name] = _Hash(item.output);
        files.push([item.installed, await readFile(item.output)]);
    }
    await _InstallFiles([
        ...files,
        [panelFile, await readFile(panelSource)],
        [receiptFile, JSON.stringify(receipt)]
    ], () => {
        ReportProgress(0.85, "ECS3D Align / ScriptUI");
        modules.forEach((item,index) => _VerifyPlugin(item.installed, manifests[index]));
        _VerifyPanel();
        if (_NeedsSetup()) throw new Error("ECS3D: SHA-256");
    });
    ReportProgress(1, "ECS3D " + manifest.version);
    console.log('Restart EffectCraft and open Window → ECS3D.<context="setup"/>'.i18xTrans());
}

export async function openDemo() {
    const folder = path.join(root, "examples", "CHD");
    const project = path.join(folder, "CHD-Auto.ecproj");
    await Promise.all([access(editor), access(project), access(path.join(folder,"left.mp4")), access(path.join(folder,"right.mp4"))]);
    await new Promise((resolve, reject) => {
        const child = spawn(editor, [project], {cwd:folder, detached:true, stdio:"ignore"});
        child.once("error", reject);
        child.once("spawn", () => { child.unref(); resolve(); });
    });
}

setup.µGroup = openDemo.µGroup = "ECS3D";
setup.µOrder = 1;
openDemo.µOrder = 2;
setup.µDisplayName = 'Install or update ECS3D · <version/><context="µDisplayName"/>'.i18xRegister();
openDemo.µDisplayName = 'Open demo in EffectCraft · <version/><context="µDisplayName"/>'.i18xRegister();
setup.µAttention = _NeedsSetup;
setup.µAttentionTooltip = () => 'Install or update the plug-in and panel.<context="µAttentionTooltip"/>'.i18xRegister();
setup.µInstalledVersion = () => modules.every(item => existsSync(item.installed)) && existsSync(panelFile) ? _Installed()?.version || "-" : "-";
setup.µAttentionWatch = {files:[...sources, ...modules.flatMap(item => [item.output,item.installed]), panelFile, receiptFile], intervalMs:8000};
nativePlugin.µGroup = Plugin.µGroup;
const nativeFiles = ["ECS3DLocal.dll", "local.json", "effectcraft-helper-ecs3d.exe"];
export async function installNative() {
    await nativePlugin();
    const destination = path.join(profile, "helpers", "ECS3D");
    const source = file=>path.join("dist/native",file);
    const current = file=>existsSync(path.join(destination,file)) && _Hash(path.join(destination,file))===_Hash(source(file));
    const changed = nativeFiles.filter(file=>!current(file));
    if (!changed.length) {
        console.log("ECS3D Local Match Native ✓ "+destination);
        return;
    }
    const files = await Promise.all(changed.map(async file=>[path.join(destination,file),await readFile(source(file))]));
    await _InstallFiles(files,()=>{
        if (!nativeFiles.every(current)) throw new Error("Native installation verification failed");
    });
    console.log(destination, "→ Effect > Scan for Effect Helpers");
}
installNative.µGroup = "ECS3D";
installNative.µOrder = 2;
export async function nativeInstaller() {
    await panelLanguages();
    await Plugin();
    await nativePlugin();
    const output = path.resolve("dist/native");
    const {version} = await _ReadJson("package.json");
    const receipt = {version,sources:sources.map(_Hash).join(":"),modules:{}};
    const files = [[panelSource,path.relative(profile,panelFile)],["LICENSE","helpers/ECS3D/LICENSE"]];
    for (const item of modules) {
        const manifest = await _ReadJson(item.manifest);
        if (manifest.version!==version) throw new Error("Version mismatch: "+item.name);
        _VerifyPlugin(item.output,manifest);
        receipt.modules[item.name]=_Hash(item.output);
        files.push([item.output,path.relative(profile,item.installed)]);
    }
    for (const name of nativeFiles) files.push([path.join(output,name),"helpers/ECS3D/"+name]);
    const receiptPath = path.join(output,path.basename(receiptFile));
    await writeFile(receiptPath,JSON.stringify(receipt));
    files.push([receiptPath,path.basename(receiptFile)]);
    const index = path.join(output,"payload.txt");
    await writeFile(index,[version,...files.map(([file,target])=>_Hash(file)+"|"+target)].join("\n"));
    const name = "ECS3D-v"+version+"-Windows-x64-Setup.exe";
    const installer = path.join(output,name);
    const compiler = path.join(process.env.SystemRoot,"Microsoft.NET/Framework64/v4.0.30319/csc.exe");
    await buildIfChanged("Installer",[compiler,"tools/Installer.cs",index,...files.map(([file])=>file)],
        nativeInstaller.toString(),[installer],()=>{
            execFileSync(compiler,["/nologo","/target:winexe","/platform:x64","/optimize+","/r:System.Windows.Forms.dll",
                "/out:"+installer,"/resource:"+index+",index",
                ...files.map(([file],i)=>"/resource:"+path.resolve(file)+",file"+i),
                path.resolve("tools/Installer.cs")],{stdio:"inherit"});
        });
    await writeFile(installer+".sha256",_Hash(installer)+"  "+name+"\n");
    console.log(installer);
    return installer;
}
nativeInstaller.µGroup = Plugin.µGroup;
nativeInstaller.µDisplayName = 'Build Windows x64 installer · <version/><context="µDisplayName"/>'.i18xRegister();
installNative.µDisplayName = 'Install native add-on · <version/><context="µDisplayName"/>'.i18xRegister();
nativePlugin.µDisplayName = 'Build native Local Match (Windows x64) · <version/><context="µDisplayName"/>'.i18xRegister();
installPanel.µGroup = Plugin.µGroup;
setupRust.µGroup = Plugin.µGroup;
setupRust.µDisplayName = 'Install Rust and build WASM<context="µDisplayName"/>'.i18xRegister();
installPanel.µDisplayName = 'Install or update ECS3D panel · <version/><context="µDisplayName"/>'.i18xRegister();

async function buildPanelLanguages(checkOnly) {
    const locales = ["en-US", "de-DE", "es-ES", "fr-FR", "ja-JP", "ko-KR", "ru-RU", "zh-CN"];
    const catalog = {};
    for (const locale of locales) {
        const messages = await _ReadJson("i18x/panel/" + locale + ".json");
        if (locale === "en-US") {
            for (const key of Object.keys(messages)) catalog[key] = [];
        }
        for (const key of Object.keys(catalog)) {
            if (!messages[key]?.trim()) throw new Error(locale + " missing " + key);
            catalog[key].push(messages[key]);
        }
        for (const key of Object.keys(messages)) {
            if (!Object.hasOwn(catalog, key)) throw new Error(locale + " unknown " + key);
        }
    }
    const source = await readFile(panelSource, "utf8");
    const labels = JSON.parse(source.match(/var byGerman=(\{[\s\S]*?\});/)[1]);
    const keys = new Set(Object.values(labels));
    for (const key of keys) {
        if (!catalog[key]) throw new Error("Missing panel translation: " + key);
    }
    for (const key of Object.keys(catalog)) {
        if (!keys.has(key)) throw new Error("Missing ScriptUI label: " + key);
    }
    const block = /    \/\/ BEGIN generated i18x[\s\S]*?    \/\/ END generated i18x/;
    if (!block.test(source)) throw new Error("Missing panel translation markers");
    const rows = Object.entries(catalog).map(([key, values]) =>
        "        " + JSON.stringify(key) + ": " + JSON.stringify(values));
    const generated = [
        "    // BEGIN generated i18x",
        "    var locales=" + JSON.stringify(locales) + ";",
        "    var catalog={",
        rows.join(",\n"),
        "    };",
        "    // END generated i18x"
    ].join("\n").replaceAll("\n", source.includes("\r\n") ? "\r\n" : "\n");
    const version = (await _ReadJson("package.json")).version;
    const updated = source.replace(block, () => generated)
        .replace(/var installedVersion="[^"]+";/, 'var installedVersion="'+version+'";');
    if (updated === source) return;
    if (checkOnly) throw new Error("Run gulp panelLanguages to refresh ECS3D.jsx");
    await writeFile(panelSource, updated);
}

export async function panelLanguages() {
    await buildPanelLanguages(false);
}
panelLanguages.µGroup = Plugin.µGroup;

function _OpenWebsite(url) {
    if (process.platform === "win32") {
        execFileSync("rundll32.exe", ["url.dll,FileProtocolHandler", url]);
    } else {
        execFileSync(process.platform === "darwin" ? "open" : "xdg-open", [url]);
    }
}

export async function websiteBuild() {
    buildManuals();
    Build({preview:true});
}

export async function libraryPrepare() {
    await Check();
    const rust = _RustTool("rustc");
    const installer = await nativeInstaller();
    await Library.Prepare({cli, modules, installer, python:PYTHON, rust, compile:folder => _CompileWasm(rust, [], folder)});
}

export async function libraryTest() {
    await Library.TestLocal(cli);
}

export async function libraryValidate() {
    await Library.Validate(cli);
}

export async function librarySubmission() {
    await Library.MergeCatalog(PYTHON);
}

export async function libraryFork() {
    Library.ForkCatalog();
}

function syncReleaseMain(remote) {
    if (!remote || remote===_Git("rev-parse","HEAD")) return;
    _Git("fetch","origin","main");
    if (_Git("rev-parse","FETCH_HEAD")!==remote) throw new Error("GitHub main changed. Retry the task.");
    const base=_Git("merge-base","HEAD",remote);
    if (base===remote) return;
    const changed=_Git("diff","--no-renames","--name-only",base,remote).split("\n");
    // The former Pages bot wrote the same README plus a now obsolete version file.
    // Only acknowledge its commit when every other incoming change is already present.
    const generated=changed.every(file=>file==="README.md" || file==="website/release.json");
    if (generated && !existsSync("website/release.json") &&
        !_Git("diff","--name-only",remote,"HEAD","--","README.md") &&
        _Git("log","-1","--format=%ae",remote)==="41898282+github-actions[bot]@users.noreply.github.com") {
        console.log(_Git("merge","--no-edit","-s","ours",remote));
        return;
    }
    if (base===_Git("rev-parse","HEAD")) {
        console.log(_Git("merge","--ff-only",remote));
        throw new Error("Updated main. Reload the updated Gulp tasks before publishing.");
    }
    throw new Error("Merge the incoming changes before publishing:\n"+changed.join("\n"));
}

export async function libraryPublish() {
    const messages = {
        branch:'Switch to main before preparing the release.<context="draft"/>'.i18xTrans(),
        tag:'Review the existing release tag on GitHub.<context="draft"/>'.i18xTrans(),
        changed:'The commit changed during the build. Restart the release draft task.<context="draft"/>'.i18xTrans()
    };
    const {remote,publishedTag} = Library.CheckRelease(messages);
    ensureOrigin();
    if (_Git("ls-files","--unmerged") || existsSync(_Git("rev-parse","--git-path","MERGE_HEAD"))) {
        throw new Error("Finish the Git merge before preparing a release.");
    }
    // Generate tracked manuals and README before the release commit.
    buildManuals();
    UpdateTranslations();
    if (publishedTag) {
        Build();
    }
    if (_Git("status","--porcelain")) await gitCommit();
    syncReleaseMain(remote);
    const commit = _Git("rev-parse","HEAD");
    if (publishedTag) {
        _Git("fetch","--no-tags","origin","refs/tags/"+publishedTag);
        const changed = _Git("diff","--name-only","FETCH_HEAD",commit,"--",".",
            ":(exclude)website/**",":(exclude).github/workflows/website.yml",":(exclude)examples/**",
            ":(exclude)docs/**",":(exclude)README.md",":(exclude)CLAUDE.md",":(exclude)RELEASES.json",
            ":(exclude)gulpfile.mjs",":(exclude)tools/library.mjs",":(exclude)tools/manuals.py",
            ":(exclude)i18x/website/**",":(exclude)i18x/gulp/**");
        if (changed) throw new Error(publishedTag+" is already public. Check these changes and use a new version for updated packages:\n"+changed);
    } else {
        await libraryPrepare();
    }
    if (_Git("status","--porcelain") || _Git("rev-parse","HEAD")!==commit ||
        _Git("branch","--show-current")!=="main") throw new Error(messages.changed);
    if (remote!==commit) console.log(_Git("push","origin",commit+":refs/heads/main"));
    if (publishedTag) {
        console.log(publishedTag+" is already published. Deploying the website from main.");
        if (remote===commit) return websitePublish();
        _OpenWebsite("https://github.com/mamekudz/ECS3D/actions/workflows/website.yml");
        return;
    }
    await Library.collectInstallers(commit);
    Library.PublishRelease(commit,messages);
    _OpenWebsite("https://github.com/mamekudz/ECS3D/releases");
}

export async function libraryPublished() {
    await Library.Validate(cli,true);
}

export async function libraryOpen() {
    _OpenWebsite(pathToFileURL(Library.OUTPUT).href);
}

function _LibraryTask(task, kind, label) {
    task.µGroup = "EffectCraft Plugin Library";
    task.µDisplayName = task.µTooltip = task.µDescription = label;
    task.µTaskKind = kind;
    task.µAutoClose = true;
}

_LibraryTask(libraryPrepare, "package", 'Build and test release <version/><context="µDisplayName"/>'.i18xRegister());
_LibraryTask(libraryTest, "test", 'Install from isolated test catalog<context="µDisplayName"/>'.i18xRegister());
_LibraryTask(libraryValidate, "validate", 'Run official local validation<context="µDisplayName"/>'.i18xRegister());
_LibraryTask(librarySubmission, "generate", 'Prepare catalog submission<context="µDisplayName"/>'.i18xRegister());
_LibraryTask(libraryPublish, "deploy", 'Commit, build, push and publish on GitHub · <version/><context="µDisplayName"/>'.i18xRegister());
_LibraryTask(libraryPublished, "validate", 'Verify published release downloads<context="µDisplayName"/>'.i18xRegister());
_LibraryTask(libraryOpen, "archive", 'Open release folder<context="µDisplayName"/>'.i18xRegister());
_LibraryTask(libraryFork, "copy", 'Create official catalog fork on GitHub<context="µDisplayName"/>'.i18xRegister());

export async function websitePreview() {
    buildManuals();
    Build({preview:true});
    _OpenWebsite(pathToFileURL(path.join(DIST, "index.html")).href);
}

export async function websiteTranslations() {
    buildManuals();
    UpdateTranslations();
    Build();
}

export async function websiteSeo() {
    const urls = Build();
    const failures = [];
    for (const url of urls) {
        try {
            const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
            await response.body?.cancel();
            if (!response.ok) failures.push(url + " HTTP " + response.status);
        } catch (error) {
            failures.push(url + " " + error.message);
        }
    }
    if (failures.length) throw new Error(failures.join("\n"));
}

export async function websiteSitemap() {
    Sitemap();
}

export async function websitePublish() {
    const repository = "mamekudz/ECS3D";
    console.log("Redeploying GitHub main. Push local changes to deploy them automatically.");
    if (spawnSync("gh", ["auth", "status", "--hostname", "github.com"], {windowsHide:true}).status !== 0) {
        _OpenWebsite("https://github.com/" + repository + "/actions/workflows/website.yml");
        console.log("GitHub Actions → Run workflow → main");
        return;
    }
    execFileSync("gh", ["workflow", "run", "website.yml", "--repo", repository, "--ref", "main"], {stdio:"inherit"});
    _OpenWebsite("https://github.com/" + repository + "/actions/workflows/website.yml");
}

export async function websiteLive() { _OpenWebsite(SITE); }
export async function websiteGoogle() { _OpenWebsite("https://search.google.com/search-console?resource_id=" + encodeURIComponent(SITE)); }
export async function websiteBing() { _OpenWebsite("https://www.bing.com/webmasters/"); }

function _WebsiteTask(task, icon, label, tooltip) {
    task.µGroup = 'Website<context="µGroup"/>'.i18xRegister();
    task.µDisplayName = label;
    task.µIcon = icon;
    task.µTooltip = tooltip;
    task.µDescription = tooltip;
    task.µAutoClose = true;
}

_WebsiteTask(websiteBuild, "🔨",
    'Build website · <version/><context="µDisplayName"/>'.i18xRegister(),
    'Build website · website/dist<context="µTooltip"/>'.i18xRegister());
_WebsiteTask(websitePreview, "🔎",
    'Preview locally · <version/><context="µDisplayName"/>'.i18xRegister(),
    'Preview locally · index.html<context="µTooltip"/>'.i18xRegister());
_WebsiteTask(websiteTranslations, "🌐",
    'Update translations<context="µDisplayName"/>'.i18xRegister(),
    'Update translations · en-US.src.json → i18x/website<context="µTooltip"/>'.i18xRegister());
_WebsiteTask(websiteSeo, "✓",
    'Check SEO and links<context="µDisplayName"/>'.i18xRegister(),
    'Check SEO and links · HTML · JSON-LD · hreflang · HTTP<context="µTooltip"/>'.i18xRegister());
_WebsiteTask(websiteSitemap, "☷",
    'Generate sitemap<context="µDisplayName"/>'.i18xRegister(),
    'Generate sitemap · sitemap.xml · robots.txt<context="µTooltip"/>'.i18xRegister());
_WebsiteTask(websitePublish, "🚀",
    'Publish main · <version/><context="µDisplayName"/>'.i18xRegister(),
    'Publish main · GitHub Actions → https://mamekudz.github.io/ECS3D/<context="µTooltip"/>'.i18xRegister());
_WebsiteTask(websiteLive, "🌍",
    'Open live site<context="µDisplayName"/>'.i18xRegister(),
    'Open live site · https://mamekudz.github.io/ECS3D/<context="µTooltip"/>'.i18xRegister());
_WebsiteTask(websiteGoogle, "G",
    'Open Google Search Console<context="µDisplayName"/>'.i18xRegister(),
    'Open Google Search Console · search.google.com<context="µTooltip"/>'.i18xRegister());
_WebsiteTask(websiteBing, "B",
    'Open Bing Webmaster Tools<context="µDisplayName"/>'.i18xRegister(),
    'Open Bing Webmaster Tools · bing.com/webmasters<context="µTooltip"/>'.i18xRegister());

// Keep individual CLI tasks available for automation and troubleshooting.
export async function installAll() {
    const installer = await nativeInstaller();
    execFileSync(installer, [], {stdio:"inherit", windowsHide:false});
}
installAll.µGroup = "ECS3D";
installAll.µOrder = 1;
installAll.µDisplayName = 'Install complete Windows package · <version/><context="µDisplayName"/>'.i18xRegister();
installAll.µIcon = "📦";
batchStereo.µGroup = Manual.µGroup = "ECS3D";
libraryPrepare.µGroup = libraryPublish.µGroup = "GitHub Releases";
libraryPrepare.µDisplayName = 'Build and test EXE and ZIP · <version/><context="µDisplayName"/>'.i18xRegister();
for (const task of [libraryPrepare,libraryPublish]) {
    task.µTooltip = task.µDescription = task.µDisplayName;
}
for (const task of [
    Check,Plugin,Preview,gitStatus,gitCommit,gitPush,setup,setupRust,installPanel,nativePlugin,nativeInstaller,
    panelLanguages,libraryTest,libraryValidate,librarySubmission,libraryFork,libraryPublished,libraryOpen,
    websiteBuild,websiteTranslations,websiteSeo,websiteSitemap,websiteLive,websiteGoogle,websiteBing
]) {
    task.µVisible = ({controls}) => Boolean(controls?.advanced);
}
for (const task of [
    Check, Manual, Plugin, Preview, gitStatus, gitCommit, gitPush, BackupToNas, batchStereo,
    setup, setupRust, installPanel, openDemo, nativePlugin, installNative, nativeInstaller,
    panelLanguages, installAll
]) {
    task.µAutoClose = true;
}
