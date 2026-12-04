import { execFileSync } from "node:child_process";
import { access, readFile } from "node:fs/promises";
import { InstallStringExtensions, LogAccordion } from "gulp-mu-gulp-api";

InstallStringExtensions();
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
gitStatus.µAutoClose = gitCommit.µAutoClose = gitPush.µAutoClose = false;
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

async function Plugin() {
    execFileSync("rustc", ["--edition=2021", "--target=wasm32-unknown-unknown",
        "--crate-type=cdylib", "-O", "align.rs", "-o", "ECS3D.wasm"], { stdio: "inherit" });
}

export { Check as check, Check as default, Manual as manual, Plugin as plugin, Preview as preview, Releases as releases };
