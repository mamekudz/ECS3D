# EffectCraft Plug-in Library submission

## Follow-up draft for [issue #4466](https://github.com/storytold/effectcraft/issues/4466)

Thanks for considering ECS3D. Here is a stereo alignment example from *Bunker of the Dead*. In the red/cyan view, look at the vertical separation of matching edges. Horizontal separation carries the depth.

| Before alignment | After alignment |
| --- | --- |
| ![Before](https://mamekudz.github.io/ECS3D/before.webp) | ![After](https://mamekudz.github.io/ECS3D/after.webp) |

The publishing guide points to `storytold/effectcraft-plugins`, which currently returns 404 for me. Where should I submit a catalog PR? ECS3D includes several WASM effects and a JSX panel. Would you prefer individual effect entries linking to the full bundle, or is there a review path for the complete plugin?

[Demo projects](https://github.com/mamekudz/ECS3D/tree/main/examples) · [Installation and manuals](https://mamekudz.github.io/ECS3D/) · [Downloads](https://github.com/mamekudz/ECS3D/releases)

## Community post draft

**I built an open-source stereo 3D alignment plugin for EffectCraft**

I originally wrote AE S3D for my work on the stereoscopic feature *Bunker of the Dead*. Its successor, ECS3D, brings that workflow to EffectCraft.

One problem I wanted to solve was how to align two cameras while keeping control of depth. ECS3D measures matching points, tries different combinations of corrections and keeps the best candidates. You can inspect the result as a red/cyan anaglyph and adjust the generated keyframes yourself.

The repository includes a film example and footage of flamingos recorded with two unsynchronized Sanyo cameras. I’d particularly welcome feedback from people working with independent cameras. Where does the alignment hold up, and where do you still need to intervene?

[Examples and manuals](https://mamekudz.github.io/ECS3D/) · [Source](https://github.com/mamekudz/ECS3D) · [Downloads](https://github.com/mamekudz/ECS3D/releases)

## Reproduce the release

Use a clean checkout of the release tag on Windows, Node.js 22.16 or later, Python 3.11+, EffectCraft 0.26.0 and rustc 1.100.1 with the wasm32-unknown-unknown target. Install the project dependencies with `npm install`. Set EFFECTCRAFT_HOME if needed. Set ECS3D_PYTHON to the Python executable when it is outside PATH.

```powershell
rustup toolchain install 1.100.1 --profile minimal --target wasm32-unknown-unknown
$env:RUSTUP_TOOLCHAIN = '1.100.1'
npx gulp libraryPrepare
```

The four standalone Rust files use the standard library and embedded JSON manifests. There are no Cargo dependencies. Each module is compiled twice from the repository root and compared byte for byte. The equivalent command for Align is:

```powershell
rustc --edition=2021 --target=wasm32-unknown-unknown --crate-type=cdylib -O -C strip=symbols align.rs -o ECS3D.wasm
```

Use local.rs, preview.rs and analysis.rs for the other modules. See the release's SHA256SUMS. Keep the source tag, compiler and uploaded bytes immutable. Reserve the numeric catalog version for this exact build even when the Git tag has a beta suffix.

## Maintainer workflow

1. Inspect `dist/library/v<version>/`. The assets folder contains the complete ZIP, the four modules and checksums. Only Align, Preview and Local Match are catalog candidates. Analysis produces panel data. Install the complete bundle instead of mixing both installation paths.
2. Install Git Bash, jq, curl, sha256sum and Node. On Windows put jq.exe on PATH. Set ECS3D_BASH for a custom shell. By default the tasks cache and verify a pinned copy of the [official template](https://github.com/storytold/effectcraft/tree/main/examples/plugin-catalog). Set ECS3D_CATALOG to the trusted [official catalog](https://github.com/storytold/effectcraft-plugins) checkout for a real submission. Validation executes its scripts/validate.sh.
3. Run `npx gulp libraryValidate`. This checks the release index against the official Draft 2020-12 schema and runs the upstream shell tests with local file URLs and the real loader. The local test index intentionally uses file URLs. Never submit local.json.
4. Review the changes, release notes and assets. With an authenticated GitHub CLI, run `npx gulp libraryPublish` to commit, build, test, push and publish in one step. Beta versions are public prereleases. Use a new version for changes to an already published package.
5. Run `npx gulp libraryPublished` against the real release downloads. The upstream validator requires npx and network access. Check that the source tag reproduces the checksums.
6. Once the official repository accepts contributions, fork it and create a branch such as add-ecs3d. Set ECS3D_CATALOG to the fresh fork checkout. Run `npx gulp librarySubmission`. Compare submission.json with the fork's index.json, transfer the changes, preserve formatting and earlier versions, and run the official validator on the complete merged index. Review the generated pull-request.md and both images at the release tag. Submit only after approval.

See [publishing requirements](https://github.com/storytold/effectcraft/blob/main/docs/publishing-plugins.md) and [plugin API](https://github.com/storytold/effectcraft/blob/main/docs/plugins.md).

## Proposed upstream feature request

**Support reviewed WASM and ScriptUI panel bundles in the Plug-in Library**

EffectCraft already supports installing a local folder containing several WASM effects and JSX panels through `effect.plugins.install`. Could the Plug-in Library offer the same workflow for reviewed release bundles?

ECS3D combines Align, Preview, Local Match and an internal analysis helper with a ScriptUI panel. The panel opens stereo pairs, synchronizes the recordings, drives analysis and writes editable keyframes. Installing one WASM file gives users only part of that workflow.

A possible extension would be an optional versioned bundle descriptor listing each file, its type, size, digest, destination and registered IDs. Older clients should skip unsupported bundles. The install dialog should identify scripts separately and require explicit consent before installing JSX. Existing WASM-only entries could keep their current behavior.

It would help to support previewing a designated effect, detecting duplicate IDs and locally modified scripts, and rolling back partial installations. Updates and removal should track ownership of each installed file and preserve user projects.

Would you prefer an extension of the current catalog or a separate package format? I can provide a small test bundle and help test upgrades on Windows.

[Project and screenshots](https://github.com/mamekudz/ECS3D)
