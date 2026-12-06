import path from "node:path";
import * as Library from "./tools/library.mjs";
import { pathToFileURL } from "node:url";
import { Build, DIST, SITE, Sitemap, UpdateTranslations } from "./website/build.mjs";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { access, copyFile, mkdir, mkdtemp, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { homedir, tmpdir } from "node:os";
import { existsSync, readFileSync } from "node:fs";
import { InstallStringExtensions, LogAccordion, ReportProgress } from "gulp-mu-gulp-api";

InstallStringExtensions();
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

export async function gitCommit() {
    const message = process.env.ECS3D_COMMIT?.trim() || "Update ECS3D " + _Version((await _ReadJson("RELEASES.json"))[0]);
    _Git("add", "--all", "--", ".");
    if (_Git("diff", "--cached", "--name-only")) {
        console.log(_Git("commit", "-m", message));
    }
    await gitStatus();
}

export async function gitPush() {
    if (_Git("branch", "--show-current") !== "main" || _Git("status", "--porcelain")) {
        throw new Error('Commit pending changes and switch to main before pushing.<context="Git push"/>'.i18xTrans());
    }
    if (!_Git("remote").split(/\s+/).includes("origin")) {
        _Git("remote", "add", "origin", REPOSITORY);
    }
    for (const flags of [[], ["--push"]]) {
        const url = _Git("remote", "get-url", ...flags, "--all", "origin");
        if (!/^(https:\/\/github\.com\/|git@github\.com:)mamekudz\/ECS3D(\.git)?$/i.test(url)) {
            throw new Error('Check the GitHub address of origin.<context="Git push"/>'.i18xTrans());
        }
    }
    _Git("fetch", "origin");
    if (_Git("ls-remote", "--heads", "origin", "refs/heads/main")) {
        _Git("fetch", "origin", "refs/heads/main");
        console.log(_Git("merge", "--no-edit", "--allow-unrelated-histories", "FETCH_HEAD"));
    }
    console.log(_Git("push", "--set-upstream", "origin", "main:main"));
}

gitStatus.µGroup = gitCommit.µGroup = gitPush.µGroup = "Git";
gitStatus.µAutoClose = false;
gitCommit.µAutoClose = gitPush.µAutoClose = true;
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

async function Check() {
    await buildPanelLanguages(true);
    const history = await _ReadJson("RELEASES.json");
    await checkReleaseLanguages(history);
    const manifest = await _ReadJson("package.json");
    if (_Version(history[0]) !== manifest.version) {
        throw new Error('Version mismatch<context="release check"/>'.i18xTrans());
    }
    await access(MANUAL);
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
batchStereo.µDisplayName = 'Process stereo queue<context="µDisplayName"/>'.i18xRegister();
batchStereo.µGroup = 'Development<context="µGroup"/>'.i18xRegister();
batchStereo.µAutoClose = false;
Preview.µAutoClose = false;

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
    const probe = spawnSync(_RustTool("rustup"), ["--version"]);
    if (probe.error?.code === "ENOENT" && process.platform === "win32") await _InstallRustup();
    else if (probe.error) throw probe.error;
    execFileSync(_RustTool("rustup"), ["toolchain", "install", "stable", "--profile", "minimal",
        "--target", wasmTarget], { stdio: "inherit" });
    _CompileWasm(_RustTool("rustup"), ["run", "stable", "rustc"]);
}

function _CompileWasm(command, prefix, destination = import.meta.dirname) {
    const args = ["--edition=2021", "--target=" + wasmTarget, "--crate-type=cdylib",
        "-O", "-C", "strip=symbols"];
    for (const {source,output} of modules) {
        execFileSync(command, [...prefix, ...args, path.basename(source), "-o", path.join(destination, path.basename(output))], { cwd: import.meta.dirname, stdio: "inherit" });
    }
}

async function Plugin() {
    for (const [command, prefix] of [[_RustTool("rustc"), []], [_RustTool("rustup"), ["run", "stable", "rustc"]]]) {
        const probe = spawnSync(command, [...prefix, "--print", "target-libdir", "--target", wasmTarget], { encoding: "utf8" });
        if (probe.error && probe.error.code !== "ENOENT") throw probe.error;
        if (probe.status === 0 && existsSync(probe.stdout.trim())) {
            _CompileWasm(command, prefix);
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
BackupToNas.µDisplayName = 'Back up to NAS<context="µDisplayName"/>'.i18xRegister();
BackupToNas.µGroup = 'Maintenance<context="µGroup"/>'.i18xRegister();
BackupToNas.µDescription = 'Replace the NAS project copy and delete obsolete files and folders.<context="NAS backup"/>'.i18xRegister();

gitStatus.µDisplayName = 'Show Git status<context="µDisplayName"/>'.i18xRegister();
gitCommit.µDisplayName = 'Commit changes<context="µDisplayName"/>'.i18xRegister();
gitPush.µDisplayName = 'Push to GitHub<context="µDisplayName"/>'.i18xRegister();
Check.µDisplayName = 'Check project<context="µDisplayName"/>'.i18xRegister();
Manual.µDisplayName = 'Open user manual<context="µDisplayName"/>'.i18xRegister();
Plugin.µDisplayName = 'Build EffectCraft plug-in<context="µDisplayName"/>'.i18xRegister();
Preview.µDisplayName = 'Run stereo preview<context="µDisplayName"/>'.i18xRegister();
Releases.µDisplayName = 'Show release history<context="µDisplayName"/>'.i18xRegister();
Releases.µGroup = 'Info<context="µGroup"/>'.i18xRegister();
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
const sources = [path.join(root, "package.json"), panelSource,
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
setup.µDisplayName = 'Install or update ECS3D<context="µDisplayName"/>'.i18xRegister();
openDemo.µDisplayName = 'Open demo in EffectCraft<context="µDisplayName"/>'.i18xRegister();
setup.µAttention = _NeedsSetup;
setup.µAttentionTooltip = () => 'Install or update the plug-in and panel.<context="µAttentionTooltip"/>'.i18xRegister();
setup.µInstalledVersion = () => modules.every(item => existsSync(item.installed)) && existsSync(panelFile) ? _Installed()?.version || "-" : "-";
setup.µAttentionWatch = {files:[...sources, ...modules.flatMap(item => [item.output,item.installed]), panelFile, receiptFile], intervalMs:8000};
installPanel.µGroup = Plugin.µGroup;
setupRust.µGroup = Plugin.µGroup;
setupRust.µDisplayName = 'Install Rust and build WASM<context="µDisplayName"/>'.i18xRegister();
installPanel.µDisplayName = 'Install or update ECS3D panel<context="µDisplayName"/>'.i18xRegister();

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
    const updated = source.replace(block, () => generated);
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
    Build();
}

export async function libraryPrepare() {
    await Check();
    const rust = _RustTool("rustc");
    await Library.Prepare({cli, modules, python:PYTHON, rust, compile:folder => _CompileWasm(rust, [], folder)});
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

export async function libraryDraft() {
    await libraryPrepare();
    await libraryValidate();
    await librarySubmission();
    Library.DraftRelease();
}

export async function libraryPublished() {
    await Library.Validate(cli,true);
}

export async function libraryOpen() {
    _OpenWebsite(pathToFileURL(Library.OUTPUT).href);
}

function _LibraryTask(task, icon, label) {
    task.µGroup = "EffectCraft Plugin Library";
    task.µDisplayName = task.µTooltip = task.µDescription = label;
    task.µIcon = icon;
    task.µAutoClose = false;
}

_LibraryTask(libraryPrepare, "📦", 'Build and test release <version/><context="µDisplayName"/>'.i18xRegister());
_LibraryTask(libraryTest, "🔬", 'Install from isolated test catalog<context="µDisplayName"/>'.i18xRegister());
_LibraryTask(libraryValidate, "✓", 'Run official local validation<context="µDisplayName"/>'.i18xRegister());
_LibraryTask(librarySubmission, "⑂", 'Prepare catalog submission<context="µDisplayName"/>'.i18xRegister());
_LibraryTask(libraryDraft, "📝", 'Create GitHub release draft<context="µDisplayName"/>'.i18xRegister());
_LibraryTask(libraryPublished, "🌐", 'Verify published release downloads<context="µDisplayName"/>'.i18xRegister());
_LibraryTask(libraryOpen, "📂", 'Open release folder<context="µDisplayName"/>'.i18xRegister());
_LibraryTask(libraryFork, "⑂", 'Create official catalog fork on GitHub<context="µDisplayName"/>'.i18xRegister());

export async function websitePreview() {
    Build();
    _OpenWebsite(pathToFileURL(path.join(DIST, "index.html")).href);
}

export async function websiteTranslations() {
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
    Build();
    if (_Git("branch", "--show-current") !== "main" || _Git("status", "--porcelain")) {
        throw new Error("Run gitStatus, gitCommit and gitPush on main before publishing.");
    }
    const repository = "mamekudz/ECS3D";
    const remote = _Git("ls-remote", "https://github.com/" + repository + ".git", "refs/heads/main");
    if (remote.split(/\s/)[0] !== _Git("rev-parse", "HEAD")) {
        throw new Error("Synchronize main with GitHub before publishing.");
    }
    if (spawnSync("gh", ["auth", "status", "--hostname", "github.com"]).status !== 0) {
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
    task.µAutoClose = false;
}

_WebsiteTask(websiteBuild, "🔨",
    'Build website · <version/><context="µDisplayName"/>'.i18xRegister(),
    'Build website · website/dist<context="µTooltip"/>'.i18xRegister());
_WebsiteTask(websitePreview, "🔎",
    'Preview locally<context="µDisplayName"/>'.i18xRegister(),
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
