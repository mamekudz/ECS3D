import path from "node:path";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { access, copyFile, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { homedir, tmpdir } from "node:os";
import { existsSync } from "node:fs";
import { InstallStringExtensions, LogAccordion } from "gulp-mu-gulp-api";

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

async function Manual() {
    await access(MANUAL);
    execFileSync("powershell.exe", ["-NoProfile", "-Command", "Invoke-Item -LiteralPath '" + MANUAL + "'"]);
}

async function Check() {
    const history = await _ReadJson("RELEASES.json");
    const manifest = await _ReadJson("package.json");
    if (_Version(history[0]) !== manifest.version) {
        throw new Error('Version mismatch<context="release check"/>'.i18xTrans());
    }
    await access(MANUAL);
    execFileSync(PYTHON, ["-c", "import ast, pathlib, zipfile; ast.parse(pathlib.Path('ecs3d.py').read_text(encoding='utf8')); zipfile.ZipFile('" + MANUAL + "').read('word/document.xml')"]);
}

async function Preview() {
    const args = JSON.parse(process.env.ECS3D_ARGS || '["--help"]');
    execFileSync(PYTHON, ["ecs3d.py", ...args], { stdio: "inherit" });
}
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

function _CompileWasm(command, prefix) {
    const args = ["--edition=2021", "--target=" + wasmTarget, "--crate-type=cdylib",
        "-O", "align.rs", "-o", "ECS3D.wasm"];
    execFileSync(command, [...prefix, ...args], { stdio: "inherit" });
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
            "/XD", staging, "node_modules", ".microgulp", ".npm-cache", ".venv", "__pycache__", "target",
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
Manual.µGroup = Releases.µGroup = 'Documentation<context="µGroup"/>'.i18xRegister();
Check.µGroup = Plugin.µGroup = Preview.µGroup = 'Development<context="µGroup"/>'.i18xRegister();

export async function installPanel() {
    const folder = path.join(process.env.APPDATA, "EffectCraft", "Scripts", "ScriptUI Panels");
    const destination = path.join(folder, "ECS3D.jsx");
    await mkdir(folder, { recursive: true });
    await copyFile(path.join(import.meta.dirname, "ECS3D.jsx"), destination);
    console.log(destination);
}
installPanel.µGroup = Plugin.µGroup;
setupRust.µGroup = Plugin.µGroup;
setupRust.µDisplayName = 'Install Rust and build WASM<context="µDisplayName"/>'.i18xRegister();
installPanel.µDisplayName = 'Install or update ECS3D panel<context="µDisplayName"/>'.i18xRegister();
