from pathlib import Path
import json
import shutil
import subprocess
import sys
import tempfile

version = json.loads(Path("package.json").read_text())["version"]
output = Path("packages").resolve()
output.mkdir(exist_ok=True)


def run(*args):
    subprocess.run(args, check=True)


def script(path, content):
    path.write_text("#!/bin/sh\nset -eu\n" + content)
    path.chmod(0o755)


def common(profile):
    plugins = profile / "Plug-ins"
    panels = profile / "Scripts/ScriptUI Panels"
    helper = profile / "helpers/ECS3D"
    for directory in (plugins, panels, helper):
        directory.mkdir(parents=True)
    shutil.copy("ECS3D.jsx", panels)
    shutil.copy("LICENSE", helper)
    for source, suffix in [("align", ""), ("analysis", "Analysis"), ("local", "Local"), ("preview", "Preview")]:
        run("rustc", "--edition=2021", "--target=wasm32-unknown-unknown", "--crate-type=cdylib",
            "-O", "-C", "strip=symbols", source+".rs", "-o", plugins / ("ECS3D"+suffix+".wasm"))
    return helper


def unpack(os_name, destination, library):
    destination.mkdir(parents=True, exist_ok=True)
    run("tar", "-xzf", Path("artifacts") / ("helper-"+os_name) / "helper.tar.gz",
        "-C", destination, "./effectcraft-helper-ecs3d", "./local.json", "./"+library)


def linux(work):
    root = work / "deb"
    folder = root / "usr/lib/ecs3d"
    helper = common(folder / "profile")
    unpack("ubuntu-24.04", helper, "libECS3DLocal.so")
    script(folder / "install.sh", """base=$(CDPATH= cd -- "$(dirname "$0")" && pwd)
profile=${EFFECTCRAFT_PROFILE:-${XDG_CONFIG_HOME:-$HOME/.config}/effectcraft}
mkdir -p "$profile"
cp -R "$base/profile/." "$profile/"
echo "Installed in $profile. Restart EffectCraft and select Effect > Scan for Effect Helpers."
""")
    run("tar", "-czf", output / f"ECS3D-v{version}-Linux-x64.tar.gz", "-C", folder.parent, "ecs3d")
    binary = root / "usr/bin"
    binary.mkdir()
    script(binary / "ecs3d-install", 'exec /usr/lib/ecs3d/install.sh\n')
    control = root / "DEBIAN/control"
    control.parent.mkdir()
    control.write_text(f"""Package: ecs3d
Version: {version.replace('-', '~')}
Architecture: amd64
Maintainer: ECS3D <mamekudz@users.noreply.github.com>
Description: EffectCraft stereo tools. Run ecs3d-install as your desktop user.
""")
    run("dpkg-deb", "--root-owner-group", "--build", root, output / f"ECS3D-v{version}-Linux-x64.deb")
    target = work / "test profile"
    run("env", "EFFECTCRAFT_PROFILE="+str(target), folder / "install.sh")
    run("env", "ECS3D_NATIVE_DIR="+str(target / "helpers/ECS3D"), "node", "tools/check-native.mjs")


def mac(work):
    root = work / "payload"
    helper = common(root / "Library/Application Support/EffectCraft")
    for arch, runner in [("arm64", "macos-15"), ("x86_64", "macos-15-intel")]:
        directory = helper / arch
        unpack(runner, directory, "libECS3DLocal.dylib")
        (directory / "effectcraft-helper-ecs3d").rename(directory / "engine")
        run("codesign", "--force", "--sign", "-", directory / "libECS3DLocal.dylib")
        run("codesign", "--force", "--sign", "-", directory / "engine")
    script(helper / "effectcraft-helper-ecs3d", 'exec "$(dirname "$0")/$(uname -m)/engine" "$@"\n')
    run("env", "ECS3D_NATIVE_DIR="+str(helper), "node", "tools/check-native.mjs")
    component = work / "component.pkg"
    run("pkgbuild", "--root", root, "--identifier", "de.dongleware.ecs3d",
        "--version", version.split("-")[0], "--install-location", "/", component)
    distribution = work / "distribution.xml"
    distribution.write_text("""<installer-gui-script minSpecVersion="2">
<title>ECS3D</title>
<options customize="never" hostArchitectures="arm64,x86_64"/>
<domains enable_anywhere="false" enable_currentUserHome="true" enable_localSystem="false"/>
<choices-outline><line choice="main"/></choices-outline>
<choice id="main" visible="false"><pkg-ref id="de.dongleware.ecs3d"/></choice>
<pkg-ref id="de.dongleware.ecs3d">component.pkg</pkg-ref>
</installer-gui-script>""")
    package = output / f"ECS3D-v{version}-macOS-Universal.pkg"
    run("productbuild", "--distribution", distribution, "--package-path", work, package)
    run("pkgutil", "--expand-full", package, work / "expanded")


with tempfile.TemporaryDirectory() as temporary:
    {"linux": linux, "darwin": mac}[sys.platform](Path(temporary))
