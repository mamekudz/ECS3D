<p align="center">
  <a href="https://mamekudz.github.io/ECS3D/"><img src="docs/s3d_logo.png" width="128" alt="ECS3D"></a>
  &nbsp;&nbsp;&nbsp;
  <a href="https://microgulp.dev/"><img src="docs/microgulp-ready.png" width="100" alt="µGulp ready"></a>
</p>

# ECS3D - Stereoscopic 3D (S3D) Plugin for EffectCraft

<!-- current release -->

## Release highlights · [ECS3D v0.13.0-beta](https://github.com/mamekudz/ECS3D/releases/tag/v0.13.0-beta)

- 3D monitor. Switch instantly between interleaved rows, half side-by-side, half top/bottom and red/cyan.

<!-- end current release -->

<!-- download Download -->

**[Download · ECS3D 0.13.0-beta (ZIP)](https://github.com/mamekudz/ECS3D/releases/download/v0.13.0-beta/ECS3D-v0.13.0-beta.zip)** · [Windows x64 Setup (EXE)](https://github.com/mamekudz/ECS3D/releases/download/v0.13.0-beta/ECS3D-v0.13.0-beta-Windows-x64-Setup.exe)

[MIT license](LICENSE) · [Reproducible builds and Plug-in Library submission](docs/plugin-library.md)

Synchronize left and right video, automate stereo alignment and fine-tune depth with editable keyframes in EffectCraft.

S3D means stereoscopic video. ECS3D aligns left and right camera views for depth perception. Conventional 3D rendering creates images from object models. This independent plugin succeeds Meinolf Amekudzi’s AE S3D script for After Effects.

[Website](https://mamekudz.github.io/ECS3D/) · [GitHub Releases](https://github.com/mamekudz/ECS3D/releases) · [Installation](https://mamekudz.github.io/ECS3D/#install)

[English](#en) · [Deutsch](#de) · [Español](#es) · [Français](#fr) · [日本語](#ja) · [한국어](#ko) · [Русский](#ru) · [简体中文](#zh)

<!-- highlights en-US -->

### Quick start

Choose **Auto setup…** in ECS3D. Check the left and right clips or select two files. The assistant creates a new composition from their full overlap and sets editable geometry and convergence keys.

Enable synchronization for independent cameras. Add color matching, shared stabilization or cropping as needed. Start processing. The red/cyan preview opens automatically. Check moving edges at the beginning and end.

Enable 3D monitor with a stereo pair open. The external preview follows the active composition. Rows is the initial mode. Swap eyes if depth is reversed. The panel remembers the mode and eye order. Match the composition to the display resolution and disable overscan. For SBS or TAB select the matching TV mode. Turn the monitor option off to restore previous video settings. Full screen on a second display. On Windows use Win+Shift+Arrow. For polarized displays use Full resolution and 1:1 pixel mapping.

Without synchronization, the current pair keeps its offset. Newly selected files start together. Check the result for drift. For corrected footage leave wide-angle correction off. Otherwise enter the strength before alignment. A blank right field uses the left value. Choose Original or a cinema ratio up to 2.39:1.

Tracking runs in the background. Its counter starts at zero for this stage. Cancel stops tracking. If tracking ends early, check the two points on stationary details. The assistant returns to the aligned preview if available. Save the project after review.

**Manual adjustments**

Turn off Compact view to show the tabs. ECS3D remembers this choice. Open Videos, then Analysis. Use the work area for selective changes. Missing linked preview controls are restored when read. Save to retain the repair. For Local Match, inspect moving edges and reflections in each eye and reduce detail transfer if outlines double.

**Batch processing**

Batch processing lets you review L/R pairs, choose an output folder and export side-by-side or red/cyan MP4 files. Panel exports require script write access and an empty render queue. Each optional project copy includes the whole open project. For separate projects, copy the µGulp JSON into batch.local.json and run Process stereo queue. Set steady to true for shared stabilization.

### Highlights

- Stereo alignment inspired by natural selection combines numerical precision with flexible goals for depth, framing and motion. [How evolutionary stereo alignment works](#evolution-en-US)
- Process multiple stereo pairs and export editable projects, MP4 videos and quality reports
- Correct horizontal and vertical perspective differences between the two cameras.
- Choose convergence before processing a pair or batch. Place the foreground or a subject at screen depth and shift the scene forward or back.
- Synchronize two recordings by motion or frame number
- Compare audio and motion, check for drift and estimate left/right eye order
- Use native CPU or GPU matching for experimental depth compression and pop-out masks.
- Match color, brightness and contrast between cameras
- Correct wide-angle distortion per eye and save camera profiles for widescreen output up to 2.39:1
- Stabilize both eyes with a shared translation, rotation and scale
- Fit both views to a common crop, fixed or animated
- Refine alignment with subpixel matching, edit reference pairs and measure residual vertical error
- Measure vertical error before and after correction across a selected range and jump to the sampled frame with the largest 95th percentile error.
- Enable an automatic floating window in the assistant, saved profiles and batch jobs.
- 3D monitor. Switch instantly between interleaved rows, half side-by-side, half top/bottom and red/cyan.
- Create side-by-side, top/bottom, row or column interleaved and anaglyph views
- Optional GPU matching uses Direct3D 11 on Windows, Metal on macOS and Vulkan on Linux. Auto falls back to the CPU. The Windows x64 installer includes the panel, WASM effects and native Local Match. Direct3D 11 accelerates dense stereo matching with automatic CPU fallback. Native Local Match can measure flow at every analysis pixel, reduce corrections in likely occlusions and smooth vertical alignment and color using tracked points in adjacent frames.
- Use the panel and manuals in eight languages. The code is MIT licensed.

<a name="evolution-en-US"></a>

### How evolutionary stereo alignment works

ECS3D finds matching points in both views and rejects outliers. Each candidate combines rotation, vertical shift, scale and horizontal and vertical perspective. The aim is to bring matching points to the same height. Their horizontal separation carries depth information.

For example, three absolute height errors of 3, 1 and 2 pixels average 2 pixels. A second correction gives 0.4, 0.6 and 0.8, averaging 0.6 pixels. It wins even with the maximum penalty of 0.1 pixels for scale and perspective distortion.

You define what makes a good stereo shot. ECS3D searches for the settings. A numerical solution can seed the population and improve a descendant later. Up to five leading candidates pass on their settings. Mixing them and adding small random changes produces 16 candidates per generation. The main search stops at a mean vertical error of 0.15 pixels or less, after 60 generations without meaningful progress, or at 500 generations. Adaptive damping controls numerical fine adjustment.

#### Why this matters

Imagine two corrections that align the flamingos equally well. One crops more of the picture or leaves a nearby bird cut off at the edge. The panel can favor the other by scoring crop, changes in horizontal disparity, depth limits, foreground near the edges and motion. Joint optimization also weighs alignment against jumps between neighboring keyframes within a shot. A developer can add a measurable goal by changing the score while reusing the same search. The artist sets depth, subject and editable parameters in the panel.

In the assistant or batch dialog, choose Standard, Cinema, Precision, Framing, Comfort, Pop-out or custom weights. The five weights control stability, crop, depth limits, edge risk and shape preservation. Joint optimization compares entire correction curves between detected cuts. Choose convergence separately. Open Quality report to jump to a measurement. L/R numbers link nearby edge regions across measurements. They can change when objects overlap.

Timing and output accepts progressive footage or separates TFF/BFF fields at twice the frame rate. Check field order in motion. Optional drift correction compares audio and image motion in several windows. If the evidence is weak, ECS3D keeps a fixed offset. Review suspected repeats and jumps manually.

In Camera, estimate lens parameters from an analyzed original pair. You can select additional matching pairs in the project. Review the proposal, save the camera profile and run rectification and analysis again. Optical center and tangential P1/P2 are estimates. Relative magnification is fitted by stereo scale.

Depth compression / Pop-out creates a separate full side-by-side composition and a red/cyan view. Select the depth layer and adjust the effect controls. Start with low compression. For a frame break, add bars and animate the ellipse separately for each eye. The connected foreground mode selects nearby matching regions inside the ellipse. Keep the full source image. Check both eyes for holes, flicker, stretched edges and clipping at the outer frame. Under Convergence, enable Automatic floating window (batch JSON: convergence.window = true). Foreground disparity drives opposing side masks up to 10%. Edit both Linear Wipe tracks independently. Scan effect helpers and create a new Depth composition. Auto tries the GPU and falls back to the CPU. The matching methods can differ at edges. The helper can reuse depth maps for an unchanged input frame. Restore Full after a Half preview before exporting. SANY test, one frame in seconds (WASM / native CPU / RTX 4080 Laptop GPU) — 12.85 / 0.71 / 0.80.

<!-- end highlights en-US -->

#### Comparing the solvers

Run `node tools/benchmark-alignment.mjs 4b7c792` to compare the previous panel solver, numerical refinement alone and the current hybrid solver. Each run fits four fifths of the saved reference pairs and measures the remaining fifth, rotating through all five groups.

| Demo | Reference pairs | v0.10 mean | Numerical only | v0.11 hybrid |
| --- | ---: | ---: | ---: | ---: |
| SANY | 1,511 | 1.379 px | 0.222 px | 0.223 px |
| CHD | 815 | 1.160 px | 1.165 px | 1.160 px |

These figures measure vertical error on previously matched points in the script solver. Numerical refinement alone performed well on SANY. The evolutionary search also lets ECS3D evaluate framing and depth in a second pass. Judging those choices and motion stability requires reviewing the resulting sequence.

Check [GitHub Releases](https://github.com/mamekudz/ECS3D/releases) for published EXE and ZIP packages. See [installation and updates](#installation-and-updates).

[Download source ZIP](https://github.com/mamekudz/ECS3D/archive/refs/heads/main.zip) · [Windows setup](#windows-setup)

> **Development preview** · The plug-in is under active development. Expect incomplete features and changes between versions.

**Synchronizing two independent cameras**

Open the [SANY example](examples/SANY/SANY.ecproj) with [SANY0012.mp4](examples/SANY/SANY0012.mp4) and [SANY0013.mp4](examples/SANY/SANY0013.mp4) in the same folder. The two 59.94 fps clips start out of sync. In the development panel, choose **Videos → Compare motion and available audio**, then create a synchronized copy. Motion gives −4 frames and audio gives −3. For the visual match, start the left clip at frame 4 and the right clip at frame 0. The footage is excluded from the software license.

### Development workflow

Build the current sources and run Setup before using these controls. In **Geometry**, calculate the common crop to fit both eyes inside their shared image area. Enable **Dynamic crop** to let framing follow the shot. Hold Ctrl for fine slider adjustments or Alt to shift a linear curve across the selected range.

In **Camera**, save separate left and right wide-angle settings as a named profile. Rectify synchronized originals before alignment. For stabilization, prepare a stereo output, inspect the two suggested background points and run tracking. Check the final vertical error on the anaglyph preview. The reported P95 is the vertical error in output pixels below which 95% of the sampled errors fall.

#### Batch processing

Save the following as `batch.local.json` in the project root. Add one entry per pair with a unique output name. Run **Process stereo queue** in µGulp or `npx gulp batchStereo` on Windows with EffectCraft and the Rust WASM toolchain installed.

```json
{
  "output": "batch-output",
  "jobs": [
    {
      "name": "SANY",
      "left": "examples/SANY/SANY0012.mp4",
      "right": "examples/SANY/SANY0013.mp4",
      "offset": "auto",
      "subframe": true,
      "convergence": {"goal": 1, "joint": true},
      "delivery": {"scale": 100, "fps": 0, "speed": 100, "motion": true, "drift": false},
      "interval": 3,
      "views": ["sbs", "anaglyph"]
    }
  ]
}
```

Paths are relative to the queue file. Set `ECS3D_BATCH` to select a different file. A numeric offset in source frames can include decimals. The interval is in seconds. Optional settings include `color`, `adaptive`, `dynamicCrop` (all default to false), H.264 `bitrate` in kbit/s and `lens` as two correction strengths from 0 to 95. With lens correction enabled, `format` accepts `"original"`, `"1.85"`, `"2.35"` or `"2.39"`.

| Job option | Values |
| --- | --- |
| `convergence.goal` | 0 Standard, 1 Cinema, 2 Precision, 3 Framing, 4 Comfort, 5 Pop-out, 6 Custom |
| `convergence.weights` | Five multipliers from 0 to 10 for stability, crop, depth budget, edge risk and shape. Explicit weights override the preset. |
| `delivery.fields` | Omit for progressive sources. Use `TFF` or `BFF` for field separation. |
| `delivery.scale`, `delivery.speed`, `delivery.fps` | Size and speed in percent. Zero fps follows the working composition. |
| `delivery.motion`, `delivery.drift` | Enable Pixel Motion or experimental variable time alignment. Inspect the clock samples and possible frame anomalies in the report. |
| `optics` | Two arrays, left then right, each containing optical center X/Y offsets and tangential P1/P2 in percent. |

Each completed job produces an editable project, a measurement report and the requested MP4 files. An empty `views` array produces the project and report only. Keep the source clips available. Review synchronization and high residual errors in `report.json`. Camera tracking is a separate interactive step. Rerunning skips completed jobs with matching inputs and settings. Use a new name to render again after a software update.

**Demo scene from *Bunker of the Dead***

![CHD stereo preview, left and right views](docs/chd-preview.webp)

[Download the automatically aligned EffectCraft project](examples/CHD/CHD-Auto.ecproj) · EffectCraft 0.24.1

The same project includes **CHD Original SBS** and **CHD Top-and-Bottom Full**. The two-stage alignment reduced mean vertical error from 1.826 to 1.719 source pixels across 515 independently matched pairs in this clip. [Reproduce the measurement](tools/check_alignment.py).

**CHD Anaglyph** · Red (L) / Cyan (R) · CHD Stereo and CHD Overlay 50% are also available.

**CHD · 1448 × 540 · 24 fps · 20.08 s · 3.96 MB** — [Download left MP4](examples/CHD/left.mp4) · [Download right MP4](examples/CHD/right.mp4)

### Windows setup from source

For the complete prebuilt plugin, follow the bundle installation instructions above. To build from source, use the following steps.

Install EffectCraft, Node.js 22 and Rust with rustup. Extract the ZIP and run the following commands from the ECS3D folder.

```powershell
npm install
npx gulp setup
```

Restart EffectCraft and open **Window → ECS3D**. Try `examples/CHD/CHD-Auto.ecproj` with both MP4 files in the same directory. The setup task builds the Rust/WebAssembly modules and installs the panel. Python is optional.

<a id="en"></a>

## English

**ECS3D – Stereoscopic 3D (S3D) Plugin for EffectCraft**

Synchronize left and right video, automate stereo alignment and fine-tune depth with editable keyframes in EffectCraft. Stereoscopic video gives each eye a different view. Horizontal disparity conveys depth. A 3D object renderer creates images from models. ECS3D aligns two recorded views.

[Website](https://mamekudz.github.io/ECS3D/) · [Install](https://mamekudz.github.io/ECS3D/#install) · [Word](docs/manual/en-US.docx)

<!-- download Download -->

**[Download · ECS3D 0.13.0-beta (ZIP)](https://github.com/mamekudz/ECS3D/releases/download/v0.13.0-beta/ECS3D-v0.13.0-beta.zip)** · [Windows x64 Setup (EXE)](https://github.com/mamekudz/ECS3D/releases/download/v0.13.0-beta/ECS3D-v0.13.0-beta-Windows-x64-Setup.exe)

### Installation and updates

Open [GitHub Releases](https://github.com/mamekudz/ECS3D/releases) and expand Assets for the desired release, including prereleases. This manual covers the 0.7.0 Beta development build. Earlier releases have fewer features. The installer is a separate release asset starting with 0.4.0. A Git clone provides source code.

**Windows setup with native processing**

On Windows x64 with .NET Framework 4.x and EffectCraft (tested with 0.26.0), download the file ending in Windows-x64-Setup.exe. You can compare PowerShell Get-FileHash with SHA256SUMS. Close EffectCraft and run setup. It installs the panel, four WASM modules and the native helper for your account. Python, Rust and µGulp are optional.

Start EffectCraft. Choose Effect → Scan for Effect Helpers, then Window → ECS3D. Repeat the scan after restarting if the native effect is missing.

**ZIP, Plug-in Library and source builds**

Extract `ECS3D-v*.zip`. Choose Effect → Install Effect Plug-in Bundle (Folder) and select the enclosed ECS3D folder. Restart EffectCraft.

Individual WASM effects may appear in the Plug-in Library after catalog approval. Use the ZIP or setup for the panel with synchronization and automatic keyframes.

**Verify installation and enable GPU processing**

Open a stereo pair. Under Analysis enable local matching and ECS3D Local Match Native. Analyze a new range and inspect the adjustment layer in the full side-by-side composition. Existing ranges retain their effects.

In Effect Controls select Flow sampling → Every analysis pixel. Matching processor → Auto uses Direct3D 11 for dense matching and falls back to CPU. CPU forces processor execution. GPU reports an error if acceleration is unavailable.

**Start with two videos.** In **Videos**, open the left clip first, then the right. Use matching dimensions, pixel aspect and constant frame rate. ECS3D creates a full side-by-side composition. Synchronize before adjusting geometry.

Enter the source frame numbers of the same event (counting from zero). Alternatively, move the playhead to distinctive motion and compare motion. The search uses the entered difference as its starting point and proposes an offset, optionally with subframe precision. The default radius is ±24 frames. Create the synchronized copy to apply it. For example, left 100 and right 103 skips three frames at the start of the right clip. The new composition uses the overlapping source footage and fresh controls. Existing edits stay in the original composition. Check the result near both ends for drift.

Global stereo matching, evolutionary alignment and color matching now run in Rust/WASM with automatic JSX fallback.

**In development.** ECS3D is experimental. Features and project compatibility may change. Test with a copy of your project.

**µGulp** · `installAll` (WASM + JSX + Native) · `installNative` (Native) · Advanced → `setup` (WASM + JSX)

Panel 4 estimates convergence, RGB contrast and brightness in one pass. Use the Convergence tab for depth limits, subject selection and optional floating windows. Process each shot separately.

For a panel-only update, run `npx gulp installPanel` on Windows and reopen ECS3D from Window. The CHD demo uses native controls. Manual adjustment needs no analysis file. Live mode writes a keyframe as you drag. If available, use the ≡ panel menu → **Move Panel to New Window** for a second monitor.

[Automatically aligned demo · CHD-Auto.ecproj](examples/CHD/CHD-Auto.ecproj)

Open CHD Anaglyph → ECS3D Controls → Effects to edit the 72 keyframes. Use the panel to jump between stereo adjustments.

[CHD.ecproj](examples/CHD/CHD.ecproj) · Open the demo. Edit Right in CHD Stereo and check alignment in CHD Overlay 50% / CHD Anaglyph. Keep both MP4 files beside the project. The progress bar shows completion and estimated time remaining. Cancel discards pending results. Each sample runs matching, outlier rejection and evolutionary alignment before writing native keyframes.

### Stereo video editing for EffectCraft

[User manual (PDF)](docs/manual/en-US.pdf) · [Release history](RELEASES.json)

ECS3D brings **[AE S3D](https://github.com/mamekudz/AES3D)** to EffectCraft. The original Adobe After Effects scripts were used for stereoscopic post-production on *Bunker of the Dead*. The included CHD stereo pair comes from a scene in the film.

In the analysis tab, set the interval (default 5 seconds) and run work area analysis to write keyframes. Save the project to retain the latest measurements and native keys. Python is optional.

### Prepare the clips

Use two synchronized SDR clips with the same constant frame rate. Install Python 3.11 or later and run these commands from the project folder.

```powershell
python -m pip install -r requirements.txt
python ecs3d.py examples/CHD/left.mp4 examples/CHD/right.mp4 stereo.mp4 --mode sbs-half --color
```

Open a project and run `stereo.jsx` via File → Scripts → Run Script File. If needed, import `stereo.mp4` manually. The silent 8-bit MPEG-4 preview ends with the shorter clip. Black borders and color loss with interlacing are possible. Lens correction is unavailable. Dependencies have their own licenses.

### Layouts and timing

The left eye is the reference and appears first or above. `sbs` and `tb` retain each eye’s resolution. The `-half` variants retain the input dimensions. `rows` and `columns` alternate from the left eye and require pixel-perfect playback. `anaglyph` uses red for left and cyan for right.

By default, up to nine frames yield one correction. `--auto` samples every five seconds, including both endpoints. Use `--auto 2` for two seconds or `--points 0,4.5,6,12` for specific times. Geometry and optional color interpolate linearly and hold the nearest endpoint outside that span. Process cuts separately. Analysis stops if reliable SIFT pairs are insufficient. `--dx 12` moves the right eye another 12 pixels right.

### Effect and panel

With Rust and `wasm32-unknown-unknown`, run `npx gulp plugin` and load `ECS3D.wasm`. Apply a fresh ECS3D Align effect to the original right layer at normal speed without trimming. Select it and run `stereo.keys.jsx` to write keys from the layer start. Existing keys may be overwritten. Build and import remain unverified.

Install `ECS3D.jsx` via File → Scripts → Install Script UI Panel and open it under Window.

1. Choose the timeline work area, explicit composition seconds or the full range. The panel reads the range again on application. The end is exclusive.
2. Read values at the playhead again after changing time or layer. Sliders adjust fields around the values read. Type larger changes directly. Select parameters and press the button to write keys. Single-frame edits preserve both neighbors.
3. Load the generated `.ecs3d.json`. Existing keys are protected by default. Replace rewrites selected curves within the range. Manual points can overwrite at the playhead. Boundary keys preserve surrounding frames on linear curves without expressions. Undo applies to the whole operation.

This example analyzes seconds 10 to just before 20. The MP4 name supplies the JSON and JSX basename. Range mode produces no video. The panel limits which results are applied.

```powershell
python ecs3d.py examples/CHD/left.mp4 examples/CHD/right.mp4 segment.mp4 --range 10 20 --auto 2 --color
```

<a id="de"></a>

## Deutsch

<!-- highlights de-DE -->

### Auf einen Blick · [ECS3D v0.13.0-beta](https://github.com/mamekudz/ECS3D/releases/tag/v0.13.0-beta)

- 3D-Monitor. Direkt zwischen Zeilenverschachtelung, Side-by-Side Half, Top/Bottom Half und Rot/Cyan wechseln.

### Schnellstart

Wähle **Automatisch bearbeiten …** in ECS3D. Prüfe links und rechts oder wähle zwei Dateien aus. Der Assistent erstellt für die gemeinsame Dauer eine neue Komposition mit bearbeitbaren Keyframes für Geometrie und Konvergenz.

Aktiviere bei unabhängigen Kameras die Synchronisation. Wähle bei Bedarf Farbabgleich, gemeinsame Stabilisierung und Beschnitt. Klicke auf Starten. Die Rot/Cyan-Vorschau öffnet sich automatisch. Prüfe bewegte Kanten am Anfang und Ende.

Öffne ein Stereopaar und aktiviere den 3D-Monitor. Die externe Vorschau folgt der aktiven Komposition und startet beim ersten Mal zeilenweise. Bei umgekehrter Tiefe „Augen tauschen“ wählen. Das Panel merkt sich Modus und Augenreihenfolge. Passe die Kompositionsgröße an die Bildschirmauflösung an und deaktiviere Overscan. Für SBS oder TAB am Fernseher den passenden Modus wählen. Beim Ausschalten stellt ECS3D die vorherigen Videoeinstellungen wieder her. Vollbild auf dem zweiten Bildschirm. Windows: Win+Umschalt+Pfeil. Für Polfilter volle Auflösung und 1:1-Darstellung verwenden.

Ohne Synchronisation übernimmt der Assistent den Versatz des geöffneten Paars. Neu gewählte Dateien starten gleichzeitig. Achte auf zeitliche Drift. Bei bereits entzerrtem Material bleibt die Weitwinkelkorrektur aus. Andernfalls gib vor der Justage die Stärke ein. Bleibt das rechte Feld leer, gilt der linke Wert für beide Augen. Wähle Original oder Breitbild bis 2,39:1.

Das Tracking läuft im Hintergrund. Der Bildzähler beginnt für diesen Schritt bei null. Abbrechen stoppt das Tracking. Endet es vorzeitig, prüfe beide Trackingpunkte an unbewegten Details. Der Assistent öffnet bei einem Fehler die justierte Vorschau, sofern vorhanden. Speichere das Projekt nach der Kontrolle.

**Manuell nachjustieren**

Schalte die Kompaktansicht aus, um die Reiter einzublenden. ECS3D merkt sich die Auswahl. Öffne zuerst Videos, dann Analyse. Begrenze Änderungen über den Arbeitsbereich. Fehlende verknüpfte Vorschauregler werden beim Einlesen wiederhergestellt. Speichere die Reparatur im Projekt. Prüfe bei Local Match bewegte Kanten und Reflexionen für jedes Auge einzeln. Reduziere bei Doppelkonturen den Detailtransfer.

**Stapelverarbeitung**

Unter Stapelverarbeitung prüfst du die L/R-Paare, wählst den Zielordner und exportierst Side-by-Side oder Rot/Cyan als MP4. Der Panel-Export braucht Schreibzugriff für Skripte und eine leere Renderliste. Jede optionale Projektkopie enthält das gesamte geöffnete Projekt. Für getrennte Projekte kopiere das µGulp-JSON in batch.local.json und starte „Stereo-Warteschlange verarbeiten“. Mit steady auf true stabilisierst du beide Augen gemeinsam.

### Auf einen Blick

- Stereojustage nach dem Prinzip der natürlichen Auslese verbindet mathematische Präzision mit flexiblen Zielen für Tiefe, Bildausschnitt und Bewegung. [So funktioniert der evolutionäre Algorithmus](#evolution-de-DE)
- Mehrere Stereopaare im Stapel verarbeiten und editierbare Projekte, MP4-Videos und Prüfberichte erzeugen
- Horizontale und vertikale Perspektivunterschiede zwischen den Kameras korrigieren.
- Konvergenz vor der Einzel- oder Stapelverarbeitung wählen. Vordergrund oder Motiv auf die Bildebene legen und die Szene nach vorne oder hinten verschieben.
- Zwei Aufnahmen anhand von Bewegung oder Bildnummer synchronisieren
- Ton und Bewegung vergleichen, Zeitdrift prüfen und Augenfolge abschätzen
- Tiefenkompression und Pop-out-Masken nutzen experimentell die native CPU- oder GPU-Berechnung.
- Farbe, Helligkeit und Kontrast beider Kameras angleichen
- Weitwinkel je Auge entzerren und Kameraprofile für Breitbild bis 2,39:1 speichern
- Beide Augen mit identischer Verschiebung, Drehung und Skalierung stabilisieren
- Gemeinsamen Bildausschnitt fest oder dynamisch berechnen
- Justage mit Subpixelmessungen verfeinern, Messpunktpaare bearbeiten und verbleibende Höhenfehler messen
- Höhenfehler vor und nach der Korrektur im gewählten Bereich messen und zum geprüften Bild mit dem höchsten 95. Perzentil springen.
- Das automatische Schwebefenster lässt sich im Assistenten, in Profilen und für Stapelaufträge aktivieren.
- 3D-Monitor. Direkt zwischen Zeilenverschachtelung, Side-by-Side Half, Top/Bottom Half und Rot/Cyan wechseln.
- Side-by-Side, Top/Bottom, Zeilen- und Spaltenverschachtelung sowie Anaglyphen erzeugen
- Die optionale GPU-Suche nutzt Direct3D 11 unter Windows, Metal unter macOS und Vulkan unter Linux. Auto wechselt bei Bedarf zur CPU. Der Windows-Installer (x64) enthält Panel, WASM-Effekte und den nativen lokalen Abgleich. Direct3D 11 beschleunigt die dichte Stereopunktsuche. Bei Bedarf übernimmt automatisch die CPU. Der native lokale Abgleich kann den Bildversatz an jedem Analysepixel messen, Korrekturen bei vermuteten Verdeckungen abschwächen und Höhenjustage sowie Farbe anhand verfolgter Punkte in Nachbarbildern glätten.
- Panel und Handbücher in acht Sprachen nutzen. Der Code steht unter der MIT-Lizenz.

<a name="evolution-de-DE"></a>

### So funktioniert der evolutionäre Algorithmus

ECS3D sucht in beiden Bildern dieselben Motivpunkte und sortiert Ausreißer aus. Jeder Lösungsvorschlag kombiniert Drehung, Höhenversatz, Skalierung sowie horizontale und vertikale Perspektivkorrektur. Ziel ist, dass derselbe Punkt in beiden Bildern auf gleicher Höhe liegt. Sein horizontaler Versatz vermittelt die räumliche Tiefe.

Ein Beispiel mit drei Messpunkten. Nach der ersten Korrektur betragen die absoluten Höhenfehler 3, 1 und 2 Pixel, im Mittel also 2 Pixel. Eine zweite Variante erreicht 0,4, 0,6 und 0,8 Pixel, im Mittel 0,6 Pixel. Sie gewinnt selbst dann, wenn ECS3D für Skalierung und perspektivische Verzerrung den maximalen Zuschlag von 0,1 Pixel ansetzt.

Du gibst das Ziel vor. ECS3D sucht die passenden Einstellungen. Eine mathematische Lösung kann bereits die Ausgangswerte liefern. Später kann die numerische Feinjustage auch einen Nachkommen verbessern. Bis zu fünf der besten Varianten vererben ihre Eigenschaften. Durch Kombination und kleine zufällige Änderungen entstehen insgesamt 16 Kandidaten pro Generation. Die Hauptsuche endet bei höchstens 0,15 Pixel mittlerem Höhenfehler, nach 60 Generationen ohne nennenswerten Fortschritt oder spätestens nach 500 Generationen. Eine adaptive Dämpfung regelt die Schrittweite der Feinjustage.

#### Warum sich das Ziel flexibel anpassen lässt

Angenommen, zwei Korrekturen bringen die Flamingos gleich gut auf dieselbe Höhe. Eine schneidet mehr vom Bild ab oder lässt einen nahen Vogel am seitlichen Bildrand aus dem Bild ragen. ECS3D kann die andere Variante bevorzugen. Dazu bewertet das Panel auch Beschnitt, Veränderung der horizontalen Disparität, Tiefengrenzen, Vordergrund am Bildrand und Bewegung. Die gemeinsame Optimierung benachbarter Keyframes wägt innerhalb einer Einstellung Genauigkeit und Bildruhe ab. Für ein neues messbares Ziel kann der Entwickler die Bewertung erweitern und dieselbe Suche weiterverwenden. Im Panel bestimmst du unter anderem Tiefenbereich, Motiv und freigegebene Parameter.

Wähle im Assistenten oder in der Stapelverarbeitung Standard, Cinema, Präzision, Bildausschnitt, Komfort, Pop-out oder eigene Gewichte. Die fünf Gewichte steuern Bildruhe, Beschnitt, Tiefengrenzen, Randrisiko und Formtreue. Die gemeinsame Optimierung vergleicht ganze Korrekturkurven zwischen erkannten Schnitten. Stelle die Konvergenz separat ein. Im Qualitätsbericht kannst du Messzeitpunkte direkt anspringen. L/R-Nummern verbinden benachbarte Randbereiche über mehrere Messungen. Bei Überdeckungen kann die Zuordnung wechseln.

Unter „Zeit und Ausgabe“ kannst du Vollbilder verwenden oder Halbbilder mit doppelter Bildrate trennen. TFF beginnt oben, BFF unten. Prüfe die Reihenfolge an einer Bewegung. Die optionale Driftkorrektur vergleicht Ton und Bildbewegung in mehreren Zeitfenstern. Bei unsicheren Messungen bleibt der Versatz konstant. Hinweise auf Wiederholungen und Sprünge bitte am Material prüfen.

Unter Kamera kannst du das Objektiv anhand eines analysierten Originalpaars schätzen lassen. Weitere passende Paare kannst du im Projekt markieren. Prüfe den Vorschlag, speichere das Kameraprofil und starte die Entzerrung mit anschließender Analyse erneut. Optisches Zentrum und tangentiale Verzeichnung P1/P2 sind Schätzwerte. Die Stereoskalierung gleicht unterschiedliche Abbildungsgrößen aus.

„Tiefenkompression / Pop-out“ erzeugt eine eigene Side-by-Side-Komposition in voller Breite und eine Rot-Cyan-Ansicht. Wähle die Tiefenebene und öffne die Effekteinstellungen. Beginne mit geringer Kompression. Für einen Rahmenübertritt blende Kinobalken ein und animiere die Ellipsenposition für jedes Auge. Der zusammenhängende Vordergrundmodus wählt passende Bereiche innerhalb der Ellipse aus. Nutze das volle Ausgangsbild. Prüfe beide Augen auf Lücken, Flackern, gedehnte Kanten und Anschnitte am äußeren Bildrand. Unter Konvergenz „Floating Window automatisch setzen“ wählen (Stapel-JSON: convergence.window = true). Die Vordergrundparallaxe bestimmt die gegenläufigen Seitenmasken bis 10 %. Beide Linear-Wipe-Spuren lassen sich unabhängig bearbeiten. Effekthelfer suchen lassen und eine neue Tiefenkomposition erstellen. Auto versucht die GPU und wechselt bei Bedarf zur CPU. An Kanten können die Ergebnisse abweichen. Bei identischem Eingangsbild kann der Helfer die Tiefenkarten wiederverwenden. Nach einer Vorschau mit Half vor dem Export wieder Full wählen. SANY-Test, ein Einzelbild in Sekunden (WASM / native CPU / RTX 4080 Laptop GPU) — 12.85 / 0.71 / 0.80.

<!-- end highlights de-DE -->

**ECS3D – Plugin für stereoskopisches 3D (S3D) in EffectCraft**

Synchronisiere linkes und rechtes Video, justiere das Stereopaar automatisch und korrigiere die Tiefe mit editierbaren Keyframes in EffectCraft. Beim stereoskopischen Video sieht jedes Auge einen eigenen Blickwinkel. Der horizontale Versatz vermittelt Tiefe. Ein 3D-Renderer erzeugt Bilder aus Modellen. ECS3D justiert zwei aufgenommene Ansichten.

[Website](https://mamekudz.github.io/ECS3D/de/) · [Installation](https://mamekudz.github.io/ECS3D/de/#install) · [Word](docs/manual/de-DE.docx)

<!-- download Herunterladen -->

**[Herunterladen · ECS3D 0.13.0-beta (ZIP)](https://github.com/mamekudz/ECS3D/releases/download/v0.13.0-beta/ECS3D-v0.13.0-beta.zip)** · [Windows x64 Setup (EXE)](https://github.com/mamekudz/ECS3D/releases/download/v0.13.0-beta/ECS3D-v0.13.0-beta-Windows-x64-Setup.exe)

### Installation und Aktualisierung

Öffne [GitHub Releases](https://github.com/mamekudz/ECS3D/releases) und klappe beim gewünschten Release „Assets“ auf. Beachte auch Vorabversionen. Dieses Handbuch beschreibt den Entwicklungsstand 0.7.0 Beta. Ältere Releases bieten nur einen Teil der Funktionen. Das Setup wird ab 0.4.0 separat veröffentlicht. Ein Git-Klon enthält den Quellcode.

**Windows-Setup mit nativer Erweiterung**

Für Windows x64 mit .NET Framework 4.x und EffectCraft (getestet mit 0.26.0) lade die Datei mit der Endung Windows-x64-Setup.exe. Vergleiche bei Bedarf Get-FileHash unter PowerShell mit SHA256SUMS. Schließe EffectCraft und starte das Setup. Es installiert das Panel, vier WASM-Module und den nativen Helfer im Benutzerprofil. Python, Rust und µGulp sind dafür entbehrlich.

Starte EffectCraft. Wähle Effect → Scan for Effect Helpers und anschließend Window → ECS3D. Wiederhole den Scan nach einem Neustart, falls der native Effekt fehlt.

**ZIP, Plug-in Library und Quellcode**

Für das portable Paket entpacke `ECS3D-v*.zip`. Wähle Effect → Install Effect Plug-in Bundle (Folder) und den enthaltenen Ordner ECS3D. Starte EffectCraft neu. Damit erhältst du das Panel und die vier WASM-Module.

Die Plug-in Library kann einzelne WASM-Effekte anbieten, sobald sie im Katalog freigegeben sind. Für das Panel mit Synchronisation und automatischen Keyframes verwende ZIP oder Setup.

**Installation prüfen und GPU verwenden**

Öffne ein Stereopaar. Aktiviere unter Analysis den lokalen Abgleich und ECS3D Local Match Native. Analysiere einen neuen Bereich. Prüfe die Einstellungsebene in der vollständigen Side-by-Side-Komposition. Bereits belegte Bereiche behalten ihren Effekt.

Wähle in den Effektsteuerungen Flow sampling → Every analysis pixel. Matching processor → Auto verwendet bei dichter Suche Direct3D 11 und wechselt bei Bedarf zur CPU. CPU erzwingt die Prozessorberechnung. GPU meldet einen Fehler, falls die Grafikkarte nicht verfügbar ist.

**Zwei Videos öffnen.** Im Reiter **Videos** zuerst die linke, dann die rechte Aufnahme auswählen. Beide benötigen dieselbe Bildgröße, dasselbe Pixelseitenverhältnis und dieselbe konstante Bildrate. ECS3D erstellt eine Side-by-Side-Komposition in voller Breite. Die zeitliche Synchronisation erfolgt vor der geometrischen Justage.

1. Für die manuelle Synchronisation die Quellframes desselben Ereignisses eintragen. Die Zählung beginnt bei 0. Links 100 und rechts 103 bedeutet beispielsweise, dass rechts die ersten drei Frames entfallen.
2. Für einen automatischen Vorschlag den Abspielkopf auf eine deutliche Bewegung setzen und **Bewegung am Abspielkopf vergleichen** wählen. Die Suche prüft standardmäßig ±24 Frames um die eingetragene Differenz. Bei größeren Abständen zunächst grob von Hand vorjustieren. Bei uneindeutiger Bewegung eine andere Stelle wählen.
3. Den Vorschlag prüfen, gegebenenfalls korrigieren und **Synchronisierte Kopie aus Quellen erstellen** wählen. Die neue Komposition enthält die gemeinsame Laufzeit und frische Regler. Bisherige Effekte und Schlüssel bleiben in der Ausgangskomposition. Bei zwei Tonspuren ist links aktiv.

Optional sind Subframe-Synchronisation und eine zeitlich variable Driftkorrektur verfügbar. Bei längeren Aufnahmen Anfang und Ende auf zeitliche Drift prüfen.

Punktsuche, evolutionäre Justage und Farbabgleich laufen in Rust/WASM. Bei Bedarf übernimmt automatisch JSX.

**In Entwicklung.** ECS3D ist noch experimentell. Funktionen und Projektkompatibilität können sich ändern. Bitte mit einer Projektkopie testen.

**µGulp** · `installAll` (WASM + JSX + Native) · `installNative` (Native) · Advanced → `setup` (WASM + JSX)

Panel 4 berechnet Konvergenz, RGB-Kontrast und Helligkeit in einem Durchlauf. Unter Konvergenz stehen Tiefenbudget, Motivwahl und Floating Window zur Verfügung. Jede Einstellung separat analysieren.

Für die CHD-Demo in µGulp **ECS3D-Panel installieren oder aktualisieren** ausführen und das Panel über Window neu öffnen. Die Demo verwendet native Regler. Für manuelle Korrekturen ist keine Analysedatei erforderlich. Die Live-Justage setzt beim Ziehen einen Keyframe. Für einen zweiten Monitor im Menü ≡ den Eintrag **Move Panel to New Window** wählen, sofern er für das Panel verfügbar ist.

[Automatisch justierte Demo · CHD-Auto.ecproj](examples/CHD/CHD-Auto.ecproj)

Öffne CHD Anaglyph → ECS3D Controls → Effects, um die 72 Keyframes zu bearbeiten. Im Panel springst du vor und zurück zwischen den Justagepunkten.

[CHD.ecproj](examples/CHD/CHD.ecproj) · Öffne das Beispielprojekt. Bearbeite in CHD Stereo die Ebene Right und prüfe die Justage in CHD Overlay 50% / CHD Anaglyph. Beide MP4-Dateien gehören neben die Projektdatei. Der Fortschrittsbalken und die geschätzte Restzeit zeigen den Stand. Abbrechen verwirft die laufende Messung. Die Analyse sucht Punktpaare, entfernt Ausreißer und optimiert die Geometrie evolutionär, bevor sie native Keyframes setzt.

ECS3D ist die Neuauflage von **[AE S3D](https://github.com/mamekudz/AES3D)** für EffectCraft. Die ursprünglichen Skripte für Adobe After Effects kamen bei der stereoskopischen Postproduktion von *Bunker of the Dead* zum Einsatz. Das mitgelieferte CHD-Stereopaar zeigt eine Szene aus diesem Film.

[Benutzerhandbuch (PDF)](docs/manual/de-DE.pdf) · [Versionshistorie](RELEASES.json)

### Optionaler Python-Export

Für zwei synchronisierte SDR-Clips mit gleicher konstanter Bildrate Python ab Version 3.11 installieren und im Projektordner ausführen.

```powershell
python -m pip install -r requirements.txt
python ecs3d.py examples/CHD/left.mp4 examples/CHD/right.mp4 stereo.mp4 --mode sbs-half --color
```

In EffectCraft ein Projekt öffnen und über File → Scripts → Run Script File die erzeugte stereo.jsx ausführen. Falls der Import scheitert, stereo.mp4 manuell importieren.

Links ist die Referenz und steht zuerst bzw. oben. sbs und tb erhalten die Einzelauflösung, sbs-half und tb-half die Eingangsabmessungen. rows und columns verschachteln abwechselnd Zeilen bzw. Spalten, beginnend links. anaglyph verwendet Rot links und Cyan rechts. Für verschachtelte Ausgabe pixelgenau wiedergeben.

Ohne Zeitvorgabe gilt eine gemeinsame Lösung aus bis zu neun Bildern. Mit `--auto` alle fünf Sekunden analysieren, mit `--auto 2` alle zwei Sekunden. Anfang und Ende sind eingeschlossen. Alternativ `--points 0,4.5,6,12` für individuelle Zeiten. Vor dem ersten und nach dem letzten Punkt gilt der jeweilige Randwert. Schnitte separat bearbeiten. Jeder Zeitpunkt braucht ausreichend SIFT-Paare. Bei unzuverlässiger Messung stoppt die Analyse. Geometrie und optionale Farbwerte werden linear interpoliert. Mit --dx 12 verschiebt man rechts zusätzlich zwölf Pixel nach rechts.

Experimenteller Effekt für das rechte Auge. Mit Rust und installiertem Target wasm32-unknown-unknown über `gulp plugin` bauen. ECS3D.wasm in EffectCraft als Effekt laden. ECS3D Align auf die unveränderte rechte Originalebene anwenden, diese auswählen und die erzeugte Datei stereo.keys.jsx ausführen. Eine frische Effektinstanz und ungetrimmtes Material bei Originalgeschwindigkeit verwenden. Das Skript setzt Schlüssel ab Ebenenbeginn. Vorhandene Schlüssel können überschrieben werden. Build und Import sind ungeprüft. Die direkte Panelanalyse ist auch ohne Python verfügbar.

Die Ausgabe endet mit dem kürzeren Clip. MPEG-4-Vorschau ohne Ton, 8 Bit, mögliche schwarze Ränder und Farbverluste bei verschachtelter Ausgabe. Keine Objektivkorrektur. Abhängigkeiten unterliegen eigenen Lizenzen.


### Interaktives Panel

ECS3D.jsx über File → Scripts → Install Script UI Panel installieren und unter Window öffnen. Auf der rechten Originalebene muss ECS3D Align liegen. Verwende synchrones Material mit gleicher Bildrate ohne Zeitdehnung. Das Panel ist experimentell.

1. In der Timeline den Arbeitsbereich setzen. Das Panel liest ihn beim Anwenden erneut. Alternativ eigene Grenzen in Kompositionssekunden eingeben oder den gesamten verfügbaren Bereich wählen. Das Ende ist exklusiv.
2. Abspielkopf positionieren und Werte lesen. Die Regler stehen mittig auf den eingelesenen Werten. Für größere Änderungen eine Zahl eingeben. Nach einem Wechsel der Zeit oder Ebene erneut lesen.
3. Nur die gewünschten Parameter markieren und den Justagepunkt setzen. Bei deaktivierter Live-Justage schreibt erst der Knopf die Schlüssel. Bei Einzelbildkorrektur bleiben beide Nachbarbilder erhalten.
4. Unter **Analyse** das Intervall in Sekunden einstellen (Standard 5) und **Arbeitsbereich analysieren und Keyframes setzen** anklicken. Das Projekt speichern. Die letzte Messreihe steht im Kommentar der rechten Ebene und lässt sich erneut anwenden. Der JSON-Import ist optional. Vorhandene Schlüssel bleiben standardmäßig geschützt. Ersetzen löscht die Schlüssel der markierten Parameter innerhalb der Auswahl und übernimmt die Analyse. Manuelle Justagepunkte können am Abspielkopf gezielt überschrieben werden.
5. Randstützpunkte sichern die Werte außerhalb der Auswahl bildgenau. Nur lineare Kurven ohne Expressions werden unterstützt. Eine Änderung lässt sich als Gruppe rückgängig machen.

Optionaler Python-Import. Beispiel für Sekunde 10 bis vor Sekunde 20 der Quelldateien mit zwei Sekunden Abstand und Farbanalyse:

```powershell
python ecs3d.py examples/CHD/left.mp4 examples/CHD/right.mp4 ausschnitt.mp4 --range 10 20 --auto 2 --color
```

Im Bereichsmodus dient der MP4-Name als Basis für die JSON- und JSX-Dateien. Es entsteht kein Video. Die Wahl im Panel begrenzt die Übernahme bereits berechneter Daten.

<a id="es"></a>

## Español

<!-- highlights es-ES -->

### Funciones destacadas · [ECS3D v0.13.0-beta](https://github.com/mamekudz/ECS3D/releases/tag/v0.13.0-beta)

- Monitor 3D. Alterna entre filas entrelazadas, SBS medio, superior/inferior medio y rojo/cian.

### Inicio rápido

Elige **Procesamiento automático…** en ECS3D. Comprueba los vídeos izquierdo y derecho o selecciona dos archivos. El asistente crea una composición nueva para toda la duración común con fotogramas clave editables de geometría y convergencia.

Activa la sincronización para cámaras independientes. Elige ajuste de color, estabilización conjunta y recorte según convenga. Pulsa Iniciar. Se abre la vista rojo/cian. Comprueba los bordes en movimiento al principio y al final.

Abre un par y activa Monitor 3D. La salida sigue la composición activa y comienza por filas. Invierte los ojos si se invierte la profundidad. Se guardan el modo y el orden. Iguala la resolución de la composición y la pantalla y desactiva el overscan. Para SBS o TAB selecciona el modo correspondiente del televisor. Al desactivar la salida se restauran los ajustes anteriores. Pantalla completa en otro monitor. En Windows usa Win+Mayús+Flecha. Para polarización usa resolución completa y píxeles 1:1.

Sin sincronización se conserva el desfase del par abierto. Los archivos nuevos empiezan juntos. Comprueba la deriva. Desactiva la corrección angular si el material ya está rectificado. En otro caso indica la intensidad antes de alinear. Deja la derecha vacía para usar la izquierda. Elige el formato original o panorámico hasta 2,39:1.

El seguimiento en segundo plano tiene su propio contador desde cero. Puedes cancelarlo. Si termina antes de tiempo, comprueba ambos puntos sobre detalles fijos. En caso de error se abre la vista alineada si está disponible. Guarda el proyecto.

**Ajuste manual**

Desactiva la vista compacta para ver las pestañas. ECS3D recuerda la elección. Abre Vídeos y luego Análisis. Limita los cambios al área de trabajo. Al leer se recuperan los controles vinculados que faltan. Guarda el proyecto. En Local Match comprueba bordes y reflejos en cada ojo y reduce la transferencia de detalle si aparecen contornos dobles.

**Procesamiento por lotes**

En el procesamiento por lotes revisa los pares y elige carpeta y MP4 en paralelo o rojo/cian. El panel necesita permiso de escritura y una cola vacía. Cada copia incluye el proyecto completo. Para proyectos separados copia el JSON de µGulp a batch.local.json. Usa steady para estabilizar.

### Funciones destacadas

- El ajuste estéreo inspirado en la selección natural combina precisión numérica y objetivos flexibles de profundidad, encuadre y movimiento. [Cómo funciona el algoritmo evolutivo](#evolution-es-ES)
- Procesar pares por lotes y generar proyectos editables, vídeos MP4 e informes
- Corrige las diferencias de perspectiva horizontal y vertical entre las cámaras.
- Elige la convergencia antes de procesar un par o un lote. Sitúa el primer plano o el sujeto en la pantalla y desplaza la escena.
- Sincronización por movimiento o número de fotograma
- Comparar audio y movimiento, detectar deriva y estimar el orden de las vistas
- La compresión de profundidad y las máscaras emergentes admiten cálculo nativo por CPU o GPU en modo experimental.
- Igualación de color, brillo y contraste entre cámaras
- Corregir la distorsión por ojo y guardar perfiles para formatos de hasta 2,39:1
- Estabilizar ambas vistas con el mismo desplazamiento, rotación y escala
- Calcular un recorte común fijo o dinámico
- Afinar la alineación con precisión subpíxel, editar correspondencias y medir el error vertical residual
- Mide el error vertical antes y después de la corrección y salta al fotograma analizado con el mayor percentil 95.
- Activa la ventana flotante automática en el asistente, los perfiles y los lotes.
- Monitor 3D. Alterna entre filas entrelazadas, SBS medio, superior/inferior medio y rojo/cian.
- Vistas en paralelo, arriba/abajo, por filas o columnas y anaglifo
- La GPU opcional usa Direct3D 11 en Windows, Metal en macOS y Vulkan en Linux. Auto recurre a la CPU si es necesario. El instalador de Windows x64 incluye el panel, los efectos WASM y Local Match nativo. Direct3D 11 acelera la correspondencia estéreo densa con retorno automático a la CPU. Local Match nativo puede medir el flujo en cada píxel de análisis, reducir las correcciones en posibles oclusiones y suavizar la alineación vertical y el color siguiendo puntos en fotogramas adyacentes.
- Panel y manuales en ocho idiomas. Código con licencia MIT.

<a name="evolution-es-ES"></a>

### Cómo funciona el algoritmo evolutivo

ECS3D empareja puntos de ambas imágenes y descarta valores atípicos. Cada candidato combina rotación, desplazamiento vertical, escala y perspectiva horizontal y vertical. Se busca igualar la altura de cada par. La separación horizontal transmite profundidad.

Por ejemplo, tres errores verticales absolutos de 3, 1 y 2 píxeles promedian 2. Otra corrección da 0,4, 0,6 y 0,8, con una media de 0,6. Gana incluso con la penalización máxima de 0,1 píxeles por escala y perspectiva.

Tú defines el objetivo y ECS3D busca los ajustes. Una solución matemática puede iniciar la población y el ajuste numérico puede mejorar un descendiente. Hasta cinco variantes transmiten sus parámetros. Las combinaciones y pequeñas mutaciones producen 16 candidatos por generación. La búsqueda principal termina con un error medio de hasta 0,15 píxeles, tras 60 generaciones sin progreso apreciable o al llegar a 500. La amortiguación adaptativa regula el ajuste fino.

#### Ventajas de elegir el objetivo

Si dos variantes alinean igual de bien los flamencos, una puede recortar más imagen o cortar un ave cercana en el borde. El panel valora el recorte, los cambios de disparidad horizontal, los límites de profundidad, el primer plano en los bordes y el movimiento. La optimización conjunta equilibra precisión y estabilidad entre fotogramas clave de una misma toma. El desarrollador puede añadir criterios medibles a la puntuación y reutilizar la búsqueda. Tú eliges profundidad, sujeto y parámetros editables.

En el asistente o por lotes elige Standard, Cinema, Precisión, Encuadre, Confort, Pop-out o pesos propios para estabilidad, recorte, profundidad, bordes y forma. La optimización conjunta compara curvas entre cortes detectados. Ajusta la convergencia aparte. El informe permite saltar a cada medición. Los números L/R enlazan regiones próximas y pueden cambiar con las oclusiones.

Tiempo y salida admite vídeo progresivo o separa campos TFF/BFF al doble de frecuencia. Comprueba el orden en movimiento. La corrección de deriva compara audio y movimiento en varios intervalos. Si faltan datos fiables, conserva el desfase fijo. Revisa posibles repeticiones y saltos.

En Cámara estima la lente de un par original analizado. Puedes seleccionar otros pares compatibles. Revisa la propuesta, guarda el perfil y repite la rectificación y el análisis. El centro óptico y P1/P2 son estimaciones. La escala compensa diferencias de aumento.

Compresión de profundidad / Pop-out crea composiciones paralela y anaglifa. Ajusta el efecto en la capa de profundidad. Empieza con poca compresión. Añade bandas y anima la elipse por ojo. El modo conectado selecciona primer plano dentro de ella. Conserva la imagen completa y revisa huecos, parpadeos, deformaciones y cortes en los bordes. Activa la ventana flotante en Convergencia (JSON: convergence.window = true). La disparidad del primer plano controla dos máscaras laterales opuestas de hasta el 10 %. Edita cada pista Linear Wipe por separado. Busca los auxiliares de efectos y crea una nueva composición de profundidad. Auto usa la GPU si está disponible y recurre a la CPU si falla. Los bordes pueden variar. Se reutilizan mapas si la entrada sigue igual. Tras la vista previa Half, vuelve a Full antes de exportar. Prueba SANY, un fotograma en segundos (WASM / CPU nativa / RTX 4080 Laptop GPU) — 12.85 / 0.71 / 0.80.

<!-- end highlights es-ES -->

**ECS3D – Plugin de 3D estereoscópico (S3D) para EffectCraft**

Sincroniza los vídeos izquierdo y derecho, alinea el par automáticamente y ajusta la profundidad con fotogramas clave en EffectCraft. Cada ojo recibe una vista distinta. La disparidad horizontal transmite profundidad. Un motor 3D genera imágenes de modelos. ECS3D alinea dos vistas grabadas.

[Sitio web](https://mamekudz.github.io/ECS3D/es/) · [Instalación](https://mamekudz.github.io/ECS3D/es/#install) · [Word](docs/manual/es-ES.docx)

<!-- download Descargar -->

**[Descargar · ECS3D 0.13.0-beta (ZIP)](https://github.com/mamekudz/ECS3D/releases/download/v0.13.0-beta/ECS3D-v0.13.0-beta.zip)** · [Windows x64 Setup (EXE)](https://github.com/mamekudz/ECS3D/releases/download/v0.13.0-beta/ECS3D-v0.13.0-beta-Windows-x64-Setup.exe)

### Instalación y actualización

Abre [GitHub Releases](https://github.com/mamekudz/ECS3D/releases) y despliega Assets de la versión deseada, incluidas las preliminares. Este manual describe 0.7.0 Beta en desarrollo. Las versiones anteriores tienen menos funciones. Desde 0.4.0 el instalador se distribuye por separado. Git proporciona el código fuente.

**Instalación en Windows con procesamiento nativo**

En Windows x64 con .NET Framework 4.x y EffectCraft (probado con 0.26.0), descarga el archivo terminado en Windows-x64-Setup.exe. Puedes comparar Get-FileHash de PowerShell con SHA256SUMS. Cierra EffectCraft y ejecuta el instalador. Instala el panel, cuatro módulos WASM y el auxiliar nativo para tu usuario. Python, Rust y µGulp son opcionales.

Inicia EffectCraft. Elige Effect → Scan for Effect Helpers y después Window → ECS3D. Repite la búsqueda si falta el efecto tras reiniciar.

**ZIP, biblioteca y código fuente**

Descomprime `ECS3D-v*.zip`. Elige Effect → Install Effect Plug-in Bundle (Folder), selecciona la carpeta ECS3D y reinicia EffectCraft.

La Plug-in Library puede ofrecer efectos WASM individuales tras su aprobación. Para el panel con sincronización y fotogramas clave automáticos utiliza el ZIP o el instalador.

**Verificar la instalación y usar la GPU**

Abre un par estéreo. En Analysis activa el ajuste local y ECS3D Local Match Native. Analiza un intervalo nuevo y comprueba la capa de ajuste de la composición en paralelo completa. Los intervalos existentes conservan sus efectos.

En los controles elige Flow sampling → Every analysis pixel. Matching processor → Auto usa Direct3D 11 para la búsqueda densa y recurre a la CPU si es necesario. CPU fuerza el procesador. GPU avisa si falla la aceleración.

En **Vídeos**, abre primero el vídeo izquierdo y después el derecho. Ambos deben tener el mismo tamaño, aspecto de píxel y frecuencia constante. Introduce los fotogramas de un mismo evento desde cero o compara el movimiento en el cursor (±24 fotogramas por defecto). Revisa la propuesta y crea una copia sincronizada antes de ajustar la geometría. La copia usa el intervalo común de los originales con controles nuevos.

La búsqueda de puntos, el ajuste evolutivo y la igualación del color se ejecutan en Rust/WASM con retorno automático a JSX.

**En desarrollo.** ECS3D es experimental. Las funciones y la compatibilidad pueden cambiar. Utiliza una copia del proyecto.

**µGulp** · `installAll` (WASM + JSX + Native) · `installNative` (Native) · Advanced → `setup` (WASM + JSX)

El panel 4 calcula convergencia, contraste RGB y brillo en una pasada. Permite elegir límites de profundidad, motivo y ventana flotante. Analiza cada plano por separado.

[Demo ajustada automáticamente · CHD-Auto.ecproj](examples/CHD/CHD-Auto.ecproj)

Edita los 72 fotogramas clave en CHD Anaglyph → ECS3D Controls → Effects. Usa el panel para saltar entre ajustes.

[CHD.ecproj](examples/CHD/CHD.ecproj) · Abre el proyecto. Ajusta Right en CHD Stereo y comprueba el resultado en CHD Overlay 50% / CHD Anaglyph. Mantén ambos MP4 junto al proyecto. El panel muestra el progreso y el tiempo restante estimado. Puedes cancelar antes de guardar las claves. Cada medición empareja puntos, descarta valores atípicos y optimiza la geometría mediante evolución antes de crear los fotogramas clave.

### Edición de vídeo estereoscópico en EffectCraft

[Manual de usuario (PDF)](docs/manual/es-ES.pdf) · [Historial de versiones](RELEASES.json)

ECS3D es la nueva versión de **[AE S3D](https://github.com/mamekudz/AES3D)** para EffectCraft. Los scripts originales de Adobe After Effects se utilizaron en la posproducción estereoscópica de *Bunker of the Dead*. El par estéreo CHD incluido corresponde a una escena de la película.

En **Analyse**, elige el intervalo (5 segundos por defecto) y pulsa **Arbeitsbereich analysieren und Keyframes setzen**. Guarda el proyecto para conservar la última medición y las claves. Python es opcional.

### Preparar los vídeos

Usa dos vídeos SDR sincronizados con la misma frecuencia de fotogramas constante. Instala Python 3.11 o posterior y ejecuta estos comandos en el proyecto.

```powershell
python -m pip install -r requirements.txt
python ecs3d.py examples/CHD/left.mp4 examples/CHD/right.mp4 stereo.mp4 --mode sbs-half --color
```

Abre un proyecto y ejecuta `stereo.jsx` desde File → Scripts → Run Script File. Si falla, importa `stereo.mp4` manualmente. La vista previa MPEG-4 de 8 bits sin sonido termina con el vídeo más corto. Puede haber bordes negros y pérdida de color con el entrelazado. No hay corrección de lente. Cada dependencia tiene su licencia.

### Formatos y tiempos

El ojo izquierdo es la referencia y aparece primero o arriba. `sbs` y `tb` conservan la resolución por ojo. Las variantes `-half` mantienen las dimensiones de entrada. `rows` y `columns` alternan desde el ojo izquierdo y requieren reproducción 1:1. `anaglyph` usa rojo a la izquierda y cian a la derecha.

Por defecto se calcula un ajuste con hasta nueve fotogramas. `--auto` analiza cada cinco segundos e incluye ambos extremos. Usa `--auto 2` para dos segundos o `--points 0,4.5,6,12` para tiempos concretos. La geometría y el color opcional se interpolan linealmente y mantienen los valores extremos fuera del intervalo. Trata los cortes por separado. El análisis se detiene si faltan pares SIFT fiables. `--dx 12` desplaza el ojo derecho otros 12 píxeles a la derecha.

### Efecto y panel

Con Rust y `wasm32-unknown-unknown`, ejecuta `npx gulp plugin` y carga `ECS3D.wasm`. Aplica una instancia nueva de ECS3D Align a la capa derecha original sin recortes ni cambios de velocidad. Selecciónala y ejecuta `stereo.keys.jsx`. Escribe claves desde el inicio y puede sobrescribirlas. Compilación e importación pendientes de verificar.

Instala `ECS3D.jsx` desde File → Scripts → Install Script UI Panel y ábrelo en Window.

1. Elige el área de trabajo, los segundos de composición o todo el intervalo. El panel vuelve a leerlo al aplicar. El final queda excluido.
2. Lee los valores al cambiar de tiempo o capa. Los deslizadores ajustan los campos alrededor del valor leído. Introduce cambios grandes con el teclado. Selecciona parámetros y pulsa el botón para escribir claves. La corrección individual conserva los fotogramas vecinos.
3. Carga el archivo `.ecs3d.json`. Las claves están protegidas por defecto. Reemplazar reescribe las curvas seleccionadas dentro del intervalo. Puedes sobrescribir un punto manual en el cursor. Las claves de borde preservan el exterior en curvas lineales sin expresiones. Deshacer revierte toda la operación.

Este ejemplo analiza desde el segundo 10 hasta antes del 20. El nombre MP4 sirve de base para JSON y JSX. En este modo no se genera vídeo. El panel limita los resultados aplicados.

```powershell
python ecs3d.py examples/CHD/left.mp4 examples/CHD/right.mp4 segment.mp4 --range 10 20 --auto 2 --color
```

<a id="fr"></a>

## Français

<!-- highlights fr-FR -->

### Points forts · [ECS3D v0.13.0-beta](https://github.com/mamekudz/ECS3D/releases/tag/v0.13.0-beta)

- Moniteur 3D. Basculez entre lignes entrelacées, SBS demi-largeur, haut/bas demi-hauteur et rouge/cyan.

### Démarrage rapide

Choisissez **Traitement automatique…** dans ECS3D. Vérifiez les vues gauche et droite ou choisissez deux fichiers. L’assistant crée une composition sur leur durée commune avec des images clés modifiables pour la géométrie et la convergence.

Activez la synchronisation pour deux caméras indépendantes. Choisissez si nécessaire les couleurs, la stabilisation commune et le recadrage. Cliquez sur Démarrer. L’aperçu rouge/cyan s’ouvre automatiquement. Vérifiez les contours mobiles au début et à la fin.

Ouvrez une paire et activez Moniteur 3D. La sortie suit la composition active et démarre par lignes. Inversez les yeux si le relief est inversé. Le mode et l’ordre sont mémorisés. Adaptez la composition à la résolution de l’écran et désactivez le surbalayage. Pour SBS ou TAB, choisissez le mode correspondant du téléviseur. La désactivation rétablit les réglages vidéo précédents. Plein écran sur un second écran. Sous Windows, utilisez Win+Maj+Flèche. En polarisation, choisissez la pleine résolution et un affichage pixel pour pixel.

Sans synchronisation, la paire ouverte conserve son décalage. Les nouveaux fichiers démarrent ensemble. Vérifiez la dérive. Désactivez la correction grand-angle pour les images déjà rectifiées. Sinon, indiquez son intensité avant l’alignement. Un champ droit vide reprend la valeur gauche. Choisissez le format original ou panoramique jusqu’à 2,39:1.

Le suivi en arrière-plan possède son propre compteur à partir de zéro. Vous pouvez l’annuler. S’il s’arrête trop tôt, vérifiez les deux points sur des détails fixes. En cas d’erreur, l’aperçu aligné s’ouvre si disponible. Enregistrez le projet.

**Réglages manuels**

Désactivez la vue compacte pour afficher les onglets. ECS3D mémorise ce choix. Ouvrez Vidéos puis Analyse. Limitez les corrections à la zone de travail. La lecture restaure les commandes liées manquantes. Enregistrez le projet. Dans Local Match, vérifiez les reflets et contours mobiles de chaque œil. Réduisez le transfert de détails en cas de contours doubles.

**Traitement par lot**

Le traitement par lots permet de vérifier les paires et de choisir le dossier et les MP4 côte à côte ou rouge/cyan. Autorisez l’écriture et videz la file de rendu. Chaque copie contient tout le projet. Pour des projets séparés, copiez le JSON µGulp dans batch.local.json. Activez steady pour stabiliser.

### Points forts

- Inspiré de la sélection naturelle, le réglage stéréo associe précision numérique et objectifs souples de profondeur, de cadrage et de mouvement. [Comment fonctionne l’algorithme évolutionnaire](#evolution-fr-FR)
- Traiter plusieurs paires par lots et produire des projets modifiables, des vidéos MP4 et des rapports
- Corrigez les écarts de perspective horizontale et verticale entre les caméras.
- Choisissez la convergence avant le traitement individuel ou par lot. Placez le premier plan ou le sujet sur l’écran et décalez la scène.
- Synchronisation par mouvement ou numéro d’image
- Comparer son et mouvement, vérifier la dérive et estimer l’ordre des vues
- La compression de profondeur et les masques de jaillissement proposent un calcul natif expérimental sur CPU ou GPU.
- Harmonisation des couleurs, de la luminosité et du contraste
- Corriger le grand-angle par vue et enregistrer des profils jusqu’au format 2,39:1
- Stabiliser les deux vues avec les mêmes déplacements, rotation et échelle
- Calculer un cadrage commun fixe ou animé
- Affiner l’alignement au sous-pixel, modifier les correspondances et mesurer l’écart vertical résiduel
- Mesurez l’erreur verticale avant et après correction et accédez à l’image analysée dont le 95e centile est le plus élevé.
- Activez la fenêtre flottante automatique dans l’assistant, les profils et les lots.
- Moniteur 3D. Basculez entre lignes entrelacées, SBS demi-largeur, haut/bas demi-hauteur et rouge/cyan.
- Vues côte à côte, dessus/dessous, lignes ou colonnes alternées et anaglyphe
- Le calcul GPU facultatif utilise Direct3D 11 sous Windows, Metal sous macOS et Vulkan sous Linux. Auto utilise le processeur si nécessaire. Le programme d’installation Windows x64 inclut le panneau, les effets WASM et Local Match natif. Direct3D 11 accélère la correspondance stéréo dense avec bascule automatique sur le processeur. Local Match natif peut mesurer le déplacement à chaque pixel d’analyse, atténuer les corrections dans les zones probablement occultées et lisser l’alignement vertical et la couleur par suivi de points dans les images voisines.
- Panneau et manuels en huit langues. Code sous licence MIT.

<a name="evolution-fr-FR"></a>

### Comment fonctionne l’algorithme évolutionnaire

ECS3D associe les points des deux vues et écarte les valeurs aberrantes. Chaque solution combine rotation, décalage vertical, échelle et perspective horizontale et verticale. Le but est de placer les points correspondants à la même hauteur. Leur écart horizontal donne le relief.

Par exemple, trois écarts verticaux absolus de 3, 1 et 2 pixels donnent une moyenne de 2 pixels. Une autre correction donne 0,4, 0,6 et 0,8, soit 0,6 en moyenne. Elle gagne même avec la pénalité maximale de 0,1 pixel pour les déformations d’échelle et de perspective.

Vous fixez le but et ECS3D cherche les réglages. Une solution mathématique peut initialiser la population. Un affinage numérique peut ensuite améliorer un descendant. Jusqu’à cinq variantes transmettent leurs paramètres. Les croisements et de petites mutations donnent 16 candidats par génération. La recherche principale cesse à une erreur moyenne de 0,15 pixel ou moins, après 60 générations sans progrès sensible ou au bout de 500 générations. Un amortissement adaptatif règle le pas de l’affinage.

#### Un objectif adaptable

Deux corrections peuvent aussi bien aligner les flamants, mais l’une risque de rogner davantage l’image ou de couper un oiseau proche au bord du cadre. Le panneau évalue le recadrage, les variations de disparité horizontale, les limites de profondeur, le premier plan aux bords et le mouvement. L’optimisation conjointe équilibre précision et stabilité entre images clés du même plan. Le développeur peut ajouter un critère mesurable au score et réutiliser la recherche. Vous choisissez la profondeur, le sujet et les paramètres modifiables.

Dans l’assistant ou par lot, choisissez Standard, Cinema, Précision, Cadrage, Confort, Pop-out ou vos propres poids pour stabilité, recadrage, profondeur, bords et formes. L’optimisation conjointe compare les courbes entre coupes détectées. Réglez la convergence séparément. Le rapport permet de rejoindre chaque mesure. Les numéros L/R relient les zones proches et peuvent changer lors des occultations.

Temps et sortie accepte le progressif ou sépare les trames TFF/BFF à cadence double. Vérifiez leur ordre sur un mouvement. La correction de dérive compare son et mouvement sur plusieurs intervalles. Si les indices sont faibles, le décalage reste fixe. Vérifiez les répétitions et sauts signalés.

Dans Caméra, estimez l’optique sur une paire originale analysée. Sélectionnez éventuellement d’autres paires compatibles. Vérifiez la proposition, enregistrez le profil et relancez correction et analyse. Le centre optique et P1/P2 sont estimés. L’échelle compense les écarts de grossissement.

Compression du relief / Pop-out crée une composition côte à côte et une vue anaglyphe. Réglez l’effet du calque de profondeur. Commencez doucement. Ajoutez des bandes et animez l’ellipse par œil. Le mode connexe sélectionne le premier plan dans l’ellipse. Gardez l’image entière et vérifiez les trous, scintillements, déformations et coupes aux bords. Activez la fenêtre flottante dans Convergence (JSON: convergence.window = true). La disparité du premier plan pilote deux masques latéraux opposés jusqu’à 10 %. Chaque piste Linear Wipe reste modifiable séparément. Lancez la détection des modules auxiliaires et créez une composition de profondeur. Auto essaie le GPU puis le CPU en cas d’échec. Les contours peuvent varier. Les cartes sont réutilisables si l’image reste identique. Après un aperçu Half, repassez à Full avant l’export. Essai SANY, une image en secondes (WASM / CPU natif / RTX 4080 Laptop GPU) — 12.85 / 0.71 / 0.80.

<!-- end highlights fr-FR -->

**ECS3D – Extension de 3D stéréoscopique (S3D) pour EffectCraft**

Synchronisez les vidéos gauche et droite, automatisez leur alignement et réglez la profondeur par images clés dans EffectCraft. Chaque œil reçoit une vue distincte. La disparité horizontale restitue le relief. Un moteur 3D produit des images de modèles. ECS3D aligne deux vues filmées.

[Site web](https://mamekudz.github.io/ECS3D/fr/) · [Installation](https://mamekudz.github.io/ECS3D/fr/#install) · [Word](docs/manual/fr-FR.docx)

<!-- download Télécharger -->

**[Télécharger · ECS3D 0.13.0-beta (ZIP)](https://github.com/mamekudz/ECS3D/releases/download/v0.13.0-beta/ECS3D-v0.13.0-beta.zip)** · [Windows x64 Setup (EXE)](https://github.com/mamekudz/ECS3D/releases/download/v0.13.0-beta/ECS3D-v0.13.0-beta-Windows-x64-Setup.exe)

### Installation et mise à jour

Ouvrez [GitHub Releases](https://github.com/mamekudz/ECS3D/releases) et dépliez Assets pour la version souhaitée, y compris les préversions. Ce manuel décrit la version de développement 0.7.0 Beta. Les versions antérieures ont moins de fonctions. À partir de 0.4.0, le programme d’installation est fourni séparément. Git donne accès au code source.

**Installation Windows avec traitement natif**

Sous Windows x64 avec .NET Framework 4.x et EffectCraft (testé avec 0.26.0), téléchargez le fichier se terminant par Windows-x64-Setup.exe. Vous pouvez comparer Get-FileHash de PowerShell à SHA256SUMS. Fermez EffectCraft et lancez le programme. Il installe le panneau, quatre modules WASM et le processus auxiliaire natif pour votre compte. Python, Rust et µGulp sont facultatifs.

Lancez EffectCraft. Choisissez Effect → Scan for Effect Helpers puis Window → ECS3D. Relancez la recherche si l’effet manque après un redémarrage.

**ZIP, bibliothèque et sources**

Décompressez `ECS3D-v*.zip`. Choisissez Effect → Install Effect Plug-in Bundle (Folder), sélectionnez le dossier ECS3D et redémarrez EffectCraft.

La Plug-in Library peut proposer des effets WASM individuels après validation. Pour le panneau avec synchronisation et images clés automatiques, utilisez le ZIP ou le programme d’installation.

**Vérification et accélération graphique**

Ouvrez une paire stéréo. Dans Analysis, activez la correction locale et ECS3D Local Match Native. Analysez une nouvelle plage et vérifiez le calque de réglage de la composition côte à côte complète. Les plages existantes conservent leurs effets.

Choisissez Flow sampling → Every analysis pixel. Matching processor → Auto utilise Direct3D 11 pour la recherche dense et bascule sur le processeur si nécessaire. CPU impose le processeur. GPU signale toute indisponibilité de l’accélération.

Dans **Vidéos**, ouvrez la vue gauche puis la droite, de mêmes dimensions, format de pixel et cadence constante. Indiquez les images du même événement à partir de zéro ou comparez le mouvement au curseur (±24 images par défaut). Vérifiez le décalage puis créez une copie synchronisée avant le réglage géométrique. Elle reprend la durée commune des sources avec de nouveaux réglages.

La recherche de correspondances, l’alignement évolutif et la correction colorimétrique utilisent Rust/WASM avec repli automatique sur JSX.

**En développement.** ECS3D est expérimental. Les fonctions et la compatibilité peuvent évoluer. Testez sur une copie du projet.

**µGulp** · `installAll` (WASM + JSX + Native) · `installNative` (Native) · Advanced → `setup` (WASM + JSX)

Le panneau 4 calcule la convergence, le contraste RVB et la luminosité en une passe. Réglez la profondeur, le sujet et la fenêtre flottante pour chaque plan.

[Démo avec alignement automatique · CHD-Auto.ecproj](examples/CHD/CHD-Auto.ecproj)

Modifiez les 72 images clés dans CHD Anaglyph → ECS3D Controls → Effects. Le panneau permet de passer d’un réglage à l’autre.

[CHD.ecproj](examples/CHD/CHD.ecproj) · Ouvrez le projet. Ajustez Right dans CHD Stereo et vérifiez le résultat dans CHD Overlay 50% / CHD Anaglyph. Gardez les deux MP4 avec le projet. Le panneau affiche la progression et le temps restant estimé. Vous pouvez annuler avant l’écriture des clés. Chaque mesure associe les points, écarte les valeurs aberrantes et optimise la géométrie par évolution avant de créer les images clés.

### Montage vidéo stéréoscopique dans EffectCraft

[Manuel utilisateur (PDF)](docs/manual/fr-FR.pdf) · [Historique des versions](RELEASES.json)

ECS3D est la nouvelle version d’**[AE S3D](https://github.com/mamekudz/AES3D)** pour EffectCraft. Les scripts originaux pour Adobe After Effects ont servi à la postproduction stéréoscopique de *Bunker of the Dead*. Le couple stéréo CHD fourni est extrait d’une scène du film.

Dans **Analyse**, réglez l’intervalle (5 secondes par défaut) et cliquez sur **Arbeitsbereich analysieren und Keyframes setzen**. Enregistrez le projet pour conserver la dernière analyse et les clés. Python est facultatif.

### Préparer les vidéos

Utilisez deux vidéos SDR synchronisées de même cadence constante. Installez Python 3.11 ou supérieur et lancez ces commandes dans le dossier du projet.

```powershell
python -m pip install -r requirements.txt
python ecs3d.py examples/CHD/left.mp4 examples/CHD/right.mp4 stereo.mp4 --mode sbs-half --color
```

Ouvrez un projet et lancez `stereo.jsx` via File → Scripts → Run Script File. Au besoin, importez `stereo.mp4` manuellement. L’aperçu MPEG-4 muet sur 8 bits s’arrête à la fin du clip le plus court. Des bords noirs et des pertes de couleur en mode entrelacé sont possibles. La correction optique est indisponible. Chaque dépendance possède sa licence.

### Formats et réglages temporels

L’œil gauche sert de référence et apparaît en premier ou en haut. `sbs` et `tb` conservent la résolution par œil. Les variantes `-half` gardent les dimensions d’entrée. `rows` et `columns` alternent à partir de l’œil gauche et exigent un affichage 1:1. `anaglyph` utilise le rouge à gauche et le cyan à droite.

Par défaut, jusqu’à neuf images donnent un réglage unique. `--auto` analyse toutes les cinq secondes, extrémités comprises. Utilisez `--auto 2` pour deux secondes ou `--points 0,4.5,6,12` pour des instants précis. La géométrie et la couleur facultative suivent une interpolation linéaire avec maintien des valeurs aux extrémités. Traitez chaque plan séparément. L’analyse s’arrête si les paires SIFT fiables sont insuffisantes. `--dx 12` décale encore la vue droite de 12 pixels vers la droite.

### Effet et panneau

Avec Rust et `wasm32-unknown-unknown`, lancez `npx gulp plugin` puis chargez `ECS3D.wasm`. Appliquez une nouvelle instance ECS3D Align au calque droit original entier à vitesse normale. Sélectionnez-le et lancez `stereo.keys.jsx`. Les clés partent du début du calque et peuvent écraser les précédentes. Compilation et import restent à vérifier.

Installez `ECS3D.jsx` via File → Scripts → Install Script UI Panel et ouvrez-le dans Window.

1. Choisissez la zone de travail, des bornes en secondes de composition ou toute la durée. Le panneau relit la plage à l’application. La borne finale est exclue.
2. Relisez les valeurs après chaque changement de temps ou de calque. Les curseurs ajustent les champs autour des valeurs lues. Saisissez les grands écarts au clavier. Sélectionnez les paramètres puis validez pour écrire les clés. Une correction isolée préserve les images voisines.
3. Chargez le fichier `.ecs3d.json`. Les clés sont protégées par défaut. Le remplacement réécrit les courbes sélectionnées dans la plage. Un point manuel peut être écrasé à la tête de lecture. Les clés de bord préservent les images extérieures sur les courbes linéaires sans expressions. L’annulation porte sur toute l’opération.

Cet exemple analyse de 10 à 20 secondes, fin exclue. Le nom MP4 sert de base aux fichiers JSON et JSX. Ce mode ne produit aucune vidéo. Le panneau limite les résultats appliqués.

```powershell
python ecs3d.py examples/CHD/left.mp4 examples/CHD/right.mp4 segment.mp4 --range 10 20 --auto 2 --color
```

<a id="ja"></a>

## 日本語

<!-- highlights ja-JP -->

### 主な機能 · [ECS3D v0.13.0-beta](https://github.com/mamekudz/ECS3D/releases/tag/v0.13.0-beta)

- 3Dモニター. 行インターリーブ、半幅 SBS、半高 TAB、赤／シアンをすぐに切り替えられます。

### クイックスタート

ECS3D の **自動処理…** を開き、左右の映像を確認するか、2 ファイルを選択します。共通区間の新しいコンポジションに、編集可能な幾何補正と輻輳のキーフレームが作成されます。

独立したカメラでは同期を有効にします。必要に応じて色合わせ、両眼共通の手ぶれ補正、切り抜きを選び、開始します。赤／シアンのプレビューが開いたら、冒頭と末尾で動く輪郭を確認します。

ステレオペアを開いて3Dモニターを有効にします。外部出力はアクティブなコンポジションに従い、初回は行交互表示です。奥行きが逆なら左右を交換します。モードと左右順は保存されます。画面と同じ解像度に設定し、オーバースキャンを無効にしてください。SBS と TAB はテレビ側でも選択します。オフにすると元の映像設定に戻ります。 外部画面に全画面表示します。Windows では Win+Shift+矢印で移動します。偏光式ではフル解像度と等倍表示を使います。

同期を切ると既存ペアの時間差を維持します。新規ファイルは同時に開始します。時間ずれを確認してください。補正済みの映像では広角補正を切ります。必要なら位置合わせ前に強度を指定します。右が空欄なら左の値を使います。元の比率から最大 2.39:1 の映画形式まで選べます。

バックグラウンド追跡ではカウンターがゼロから始まります。途中で中止できます。早期終了したら静止物上の 2 点を確認します。エラー時には利用可能な補正済みプレビューに戻ります。確認後に保存します。

**手動調整**

コンパクト表示を解除するとタブが表示されます。設定は保存されます。動画、解析の順に開き、作業範囲で調整区間を限定します。欠落したリンク済みコントロールは読み込み時に復元されるため保存してください。Local Match では左右別々に動く輪郭と反射を確認し、二重になる場合は細部転送を弱めます。

**一括処理**

一括処理で左右ペアと保存先を確認し、並列または赤／シアンの MP4 を出力します。書き込み許可と空のレンダーキューが必要です。コピーはプロジェクト全体を含みます。個別に保存するには µGulp JSON を batch.local.json にコピーします。steady で手ぶれを補正します。

### 主な機能

- 自然選択に着想を得たステレオ調整で、数値計算の精度と、奥行き・構図・動きに応じた柔軟な評価を組み合わせます。 [進化的アルゴリズムの仕組み](#evolution-ja-JP)
- 複数の映像ペアを一括処理し、編集可能なプロジェクト、MP4、測定結果を出力
- 左右のカメラ間の水平方向と垂直方向の遠近差を補正します。
- 個別処理や一括処理の前に輻輳を選択し、前景または被写体を画面上に合わせて奥行きを調整できます。
- 動きやフレーム番号で左右の映像を同期
- 音声と動きを比較し、同期ずれと左右の順序を確認
- 試験的な奥行き圧縮と飛び出しマスクにネイティブ CPU または GPU を使用できます。
- 左右の色、明るさ、コントラストを統一
- 左右別の広角補正とカメラ設定の保存、最大2.39:1のワイド出力
- 共通の移動、回転、拡大率で左右を安定化
- 左右共通の固定または動的クロップ
- サブピクセル照合で位置を調整し、対応点の編集と上下ずれの測定を行う
- 指定範囲で補正前後の垂直誤差を測定し、95 パーセンタイルが最大の測定フレームに移動できます。
- アシスタント、プロファイル、バッチで自動フローティングウィンドウを設定できます。
- 3Dモニター. 行インターリーブ、半幅 SBS、半高 TAB、赤／シアンをすぐに切り替えられます。
- 左右、上下、行・列交互、アナグリフ表示
- GPU は Windows で Direct3D 11、macOS で Metal、Linux で Vulkan を使用します。Auto は必要に応じて CPU に切り替えます。 Windows x64 インストーラーにはパネル、WASM エフェクト、ネイティブ版 Local Match が含まれます。Direct3D 11 で高密度ステレオ照合を高速化し、必要に応じて CPU に自動で切り替えます。 ネイティブ版 Local Match は解析画像の各画素で変位を測定し、遮蔽の可能性がある領域の補正を弱め、前後フレームの点追跡で垂直位置と色の補正を平滑化できます。
- パネルとマニュアルは8言語対応。コードはMITライセンス。

<a name="evolution-ja-JP"></a>

### 進化的アルゴリズムの仕組み

ECS3D は左右の対応点を探し、外れ値を除きます。各候補は回転、上下移動、倍率、水平・垂直方向の遠近補正を組み合わせます。対応点の高さをそろえ、奥行きを伝える水平視差を生かします。

例えば、上下のずれの絶対値が 3、1、2 画素なら平均は 2 画素です。別の候補が 0.4、0.6、0.8 なら平均は 0.6 画素です。倍率と遠近補正による歪みに最大 0.1 画素を加算しても、後者が優れています。

目標を決めると ECS3D が設定を探します。数値解を初期候補に使い、その子孫も数値計算で微調整できます。上位最大 5 候補の設定を組み合わせ、小さな突然変異を加えて各世代で計 16 候補を評価します。主探索は平均誤差が 0.15 画素以下になった場合、60 世代にわたり目立った改善がない場合、または 500 世代に達した場合に終了します。微調整の幅は減衰係数で自動調節します。

#### 目標を柔軟に設定できる利点

フラミンゴの高さが同じ精度でそろっても、片方の案では切り抜きが大きくなったり、手前の鳥が画面端で切れたりします。パネルは切り抜き、水平視差の変化、奥行きの範囲、端の前景、動きも評価します。同じカット内のキーフレームをまとめて調整し、精度と安定性のバランスを取ります。開発者は評価基準を追加して探索処理を再利用できます。利用者は奥行き、被写体、調整対象を選べます。

アシスタントと一括処理で標準、Cinema、精度、構図、快適さ、Pop-out または独自の重みを選べます。安定性、切り抜き、奥行き、端、形状を評価し、検出したカット間で曲線を比較します。輻輳は別に設定します。品質レポートから測定時点へ移動できます。端の領域を結ぶ L/R 番号は重なりで変わる場合があります。

時間と出力ではプログレッシブ素材を使うか、TFF/BFF のフィールドを倍のフレームレートに分離します。動きで順序を確認してください。ずれ補正は複数区間の音と動きを比較し、信頼度が低い場合は固定オフセットを使います。重複や飛びの候補を確認してください。

カメラで解析済みの元映像からレンズを推定します。互換性のある他のペアも選択できます。提案を確認し、プロファイルを保存して補正と解析を再実行します。光学中心と P1/P2 は推定値です。倍率差はスケールで補正します。

奥行き圧縮 / Pop-out は左右並列と赤青の確認用コンポジションを作ります。深度レイヤーの圧縮を弱めから調整します。帯を追加し、左右別に楕円を動かします。連結モードでは楕円内の前景を選びます。元画像全体を残し、穴、ちらつき、歪み、端の切れを確認してください。 輻輳設定で自動フローティングウィンドウを有効にします（JSON: convergence.window = true）。前景の視差に応じて左右の縁を最大 10% マスクします。各 Linear Wipe は個別に編集できます。 エフェクトヘルパーを検索して新しい奥行きコンポジションを作成します。Auto は GPU を試し、利用できない場合は CPU に切り替えます。輪郭に差が出る場合があります。同じ入力画像の奥行きマップは再利用できます。Half で確認した後は書き出し前に Full に戻してください。 SANY の 1 フレームの処理時間（秒、WASM / ネイティブ CPU / RTX 4080 Laptop GPU） — 12.85 / 0.71 / 0.80.

<!-- end highlights ja-JP -->

**ECS3D – EffectCraft 用立体視 3D（S3D）プラグイン**

左右の動画を同期し、ステレオ映像を自動調整。EffectCraft のキーフレームで奥行きを細かく編集できます。 左右の目に別々の映像を見せ、水平視差で奥行きを表現します。通常の3D描画はモデルから画像を生成します。ECS3D は撮影した左右の映像を整えます。

[ウェブサイト](https://mamekudz.github.io/ECS3D/ja/) · [インストール](https://mamekudz.github.io/ECS3D/ja/#install) · [Word](docs/manual/ja-JP.docx)

<!-- download ダウンロード -->

**[ダウンロード · ECS3D 0.13.0-beta (ZIP)](https://github.com/mamekudz/ECS3D/releases/download/v0.13.0-beta/ECS3D-v0.13.0-beta.zip)** · [Windows x64 Setup (EXE)](https://github.com/mamekudz/ECS3D/releases/download/v0.13.0-beta/ECS3D-v0.13.0-beta-Windows-x64-Setup.exe)

### インストールと更新

[GitHub Releases](https://github.com/mamekudz/ECS3D/releases) を開き、プレリリースも含めて目的の版の Assets を展開します。本書は開発版 0.7.0 Beta が対象です。旧版では使える機能が限られます。0.4.0 からインストーラーを別途配布します。Git からはソースを取得できます。

**Windows でネイティブ版を導入する**

Windows x64、.NET Framework 4.x、EffectCraft（0.26.0 で確認）を用意し、末尾が Windows-x64-Setup.exe のファイルを取得します。PowerShell の Get-FileHash で SHA256SUMS と照合できます。EffectCraft を閉じて実行すると、パネル、4 個の WASM モジュール、ネイティブヘルパーがユーザーごとに入ります。Python、Rust、µGulp は任意です。

EffectCraft を起動し、Effect → Scan for Effect Helpers、Window → ECS3D の順に選びます。再起動後にエフェクトが見つからない場合は再スキャンします。

**ZIP、ライブラリ、ソース**

`ECS3D-v*.zip` を展開し、Effect → Install Effect Plug-in Bundle (Folder) で中の ECS3D フォルダーを選び、再起動します。パネルと 4 個の WASM モジュールが入ります。

承認された個別の WASM エフェクトは Plug-in Library から入手できる場合があります。同期と自動キーフレームのパネルには ZIP またはインストーラーを使います。

**動作確認と GPU**

ステレオペアを開き、Analysis でローカル補正と ECS3D Local Match Native を有効にします。新しい範囲を解析し、フル幅の Side-by-Side コンポジションの調整レイヤーを確認します。既存の範囲では元のエフェクトが維持されます。

Flow sampling → Every analysis pixel を選びます。Matching processor → Auto は高密度照合に Direct3D 11 を使い、必要に応じて CPU に切り替えます。CPU は常に CPU を使用し、GPU は利用できない場合にエラーを表示します。

「動画」で左、右の順に開きます。サイズ、ピクセル比、固定フレームレートを揃えてください。同じ瞬間のフレーム番号（0始まり）を入力するか、再生ヘッド付近の動きを比較します（既定は±24フレーム）。結果を確認して同期コピーを作成し、位置を調整します。コピーには両素材の共通区間と新しいコントロールが入ります。

対応点探索、進化的な位置合わせ、色合わせを Rust/WASM で実行し、必要に応じて JSX に自動で切り替えます。

**開発中です。** ECS3D は試験版です。機能や互換性が変わる場合があります。プロジェクトのコピーでお試しください。

**µGulp** · `installAll` (WASM + JSX + Native) · `installNative` (Native) · Advanced → `setup` (WASM + JSX)

パネル4では輻輳、RGBコントラスト、明るさを一括調整できます。奥行き範囲、被写体、フローティングウィンドウを指定し、カットごとに解析してください。

[自動調整済みデモ · CHD-Auto.ecproj](examples/CHD/CHD-Auto.ecproj)

CHD Anaglyph → ECS3D Controls → Effects で72個のキーフレームを編集できます。パネルで前後の調整点に移動できます。

[CHD.ecproj](examples/CHD/CHD.ecproj) · サンプルを開き、CHD Stereo の Right を調整して CHD Overlay 50% / CHD Anaglyph で確認します。両方の MP4 をプロジェクトと同じフォルダーに置きます。 進捗と残り時間の目安を表示します。キーの書き込み前に中止できます。各時点で対応点を検出し、外れ値を除いて進化的に位置合わせを最適化し、キーフレームを書き込みます。

### EffectCraft の立体映像編集

[ユーザーガイド (PDF)](docs/manual/ja-JP.pdf) · [更新履歴](RELEASES.json)

ECS3D は **[AE S3D](https://github.com/mamekudz/AES3D)** を EffectCraft 向けに刷新したプラグインです。元の Adobe After Effects 用スクリプトは、映画『Bunker of the Dead』の立体映像のポストプロダクションで使われました。付属の CHD 左右映像は、この映画のワンシーンです。

**Analyse** で間隔（初期値5秒）を設定し **Arbeitsbereich analysieren und Keyframes setzen** を押します。プロジェクトを保存すると最新の解析結果とキーが残ります。Python は任意です。

### 素材の準備

同じ固定フレームレートで同期した SDR 映像を左右に用意します。Python 3.11 以降をインストールし、プロジェクト内で実行します。

```powershell
python -m pip install -r requirements.txt
python ecs3d.py examples/CHD/left.mp4 examples/CHD/right.mp4 stereo.mp4 --mode sbs-half --color
```

プロジェクトを開き、File → Scripts → Run Script File で `stereo.jsx` を実行します。失敗したら `stereo.mp4` を直接読み込みます。無音の8ビット MPEG-4 は短い方の終了時点までです。黒縁や交互表示での色の劣化が生じる場合があります。レンズ補正は未対応です。依存ライブラリには各ライセンスが適用されます。

### 表示形式と時間

左目が基準で先頭または上です。`sbs` と `tb` は片目の解像度、`-half` は入力寸法を維持します。`rows` と `columns` は左から交互に配置するため等倍で表示します。`anaglyph` は左が赤、右がシアンです。

通常は最大9枚から共通補正を求めます。`--auto` は両端を含む5秒間隔、`--auto 2` は2秒間隔、`--points 0,4.5,6,12` は個別指定です。形状と任意の色補正は線形補間し、範囲外では端の値を保持します。カットごとに処理してください。信頼できる SIFT 対が不足すると停止します。`--dx 12` は右映像をさらに右へ12画素移動します。

### エフェクトとパネル

Rust と `wasm32-unknown-unknown` で `npx gulp plugin` を実行し、`ECS3D.wasm` を読み込みます。トリミングや速度変更のない右レイヤーに新しい ECS3D Align を適用し、選択して `stereo.keys.jsx` を実行します。先頭から既存キーを上書きする場合があります。ビルドと読み込みは未検証です。

File → Scripts → Install Script UI Panel で `ECS3D.jsx` を導入し Window から開きます。

1. 作業範囲、コンポジション秒数、全体から選択します。適用時に再取得し、終了時点は除外します。
2. 時刻やレイヤーを変えたら値を再取得します。スライダーは取得値を中心に欄を調整します。大きな変更は直接入力し、項目を選んでボタンで確定します。単一フレーム補正では前後を保持します。
3. 生成した `.ecs3d.json` を読み込みます。既存キーは初期設定で保護されます。置換は範囲内の選択曲線を更新します。手動点は再生位置で上書きできます。式のない線形曲線のみ対応し、境界キーで範囲外を維持します。一括で取り消せます。

次は10秒以上20秒未満を解析します。MP4名を JSON と JSX の基底名に使い、動画は生成しません。適用範囲はパネルで絞れます。

```powershell
python ecs3d.py examples/CHD/left.mp4 examples/CHD/right.mp4 segment.mp4 --range 10 20 --auto 2 --color
```

<a id="ko"></a>

## 한국어

<!-- highlights ko-KR -->

### 주요 기능 · [ECS3D v0.13.0-beta](https://github.com/mamekudz/ECS3D/releases/tag/v0.13.0-beta)

- 3D 모니터. 행 교차, 절반 너비 SBS, 절반 높이 TAB, 적색/청록색을 바로 전환합니다.

### 빠른 시작

ECS3D에서 **자동 처리…** 를 열고 좌우 영상을 확인하거나 두 파일을 선택합니다. 공통 구간에 새 컴포지션을 만들고 기하 및 수렴 조정에 편집 가능한 키프레임을 설정합니다.

독립 카메라는 동기화를 켭니다. 필요에 따라 색상 보정, 양안 공통 안정화, 자르기를 선택하고 시작합니다. 빨강/청록 미리보기가 열리면 처음과 끝에서 움직이는 윤곽을 확인합니다.

스테레오 쌍을 열고 3D 모니터를 켭니다. 외부 출력은 활성 컴포지션을 따르며 처음에는 행 교차 방식입니다. 깊이가 반대면 좌우를 바꾸세요. 모드와 좌우 순서는 저장됩니다. 화면 해상도에 맞추고 오버스캔을 끄세요. SBS와 TAB는 TV에서도 선택하세요. 출력을 끄면 이전 비디오 설정으로 돌아갑니다. 보조 화면 전체 보기. Windows에서는 Win+Shift+화살표로 이동합니다. 편광 방식은 전체 해상도와 1:1 표시를 사용하세요.

동기화를 끄면 기존 영상의 시간차를 유지합니다. 새 파일은 동시에 시작합니다. 시간차가 변하는지 확인하세요. 이미 보정한 영상은 광각 보정을 끕니다. 필요하면 정렬 전에 강도를 입력합니다. 오른쪽을 비우면 왼쪽 값을 사용합니다. 원본 또는 최대 2.39:1 화면비를 선택합니다.

백그라운드 추적은 0부터 별도로 진행률을 표시하며 취소할 수 있습니다. 조기에 끝나면 고정된 물체의 두 추적점을 확인하세요. 오류가 생기면 가능한 경우 정렬된 미리보기로 돌아갑니다. 확인 후 저장하세요.

**수동 조정**

간결한 보기를 끄면 탭이 표시됩니다. 선택은 저장됩니다. 영상 다음에 분석을 열고 작업 영역으로 범위를 제한하세요. 누락된 연결 컨트롤은 읽을 때 복원되므로 프로젝트를 저장하세요. Local Match에서 양쪽 눈의 움직이는 윤곽과 반사를 확인하고 이중 윤곽이 생기면 세부 전송을 줄이세요.

**일괄 처리**

일괄 처리에서 좌우 쌍과 출력 폴더를 확인하고 좌우 병렬 또는 적청 MP4를 선택합니다. 쓰기 권한과 빈 렌더 대기열이 필요합니다. 복사본은 전체 프로젝트를 포함합니다. 개별 프로젝트는 µGulp JSON을 batch.local.json에 복사하세요. steady로 안정화를 켭니다.

### 주요 기능

- 자연선택을 본뜬 스테레오 정렬은 수치 계산의 정밀도와 깊이, 구도, 움직임에 대한 유연한 평가를 결합합니다. [진화 알고리즘의 원리](#evolution-ko-KR)
- 여러 영상 쌍을 일괄 처리하고 편집 가능한 프로젝트, MP4 및 검사 보고서 생성
- 두 카메라 사이의 수평 및 수직 원근 차이를 보정합니다.
- 개별 또는 일괄 처리 전에 수렴을 선택하고 전경이나 피사체를 화면에 맞춘 뒤 깊이를 조정합니다.
- 움직임 또는 프레임 번호로 두 영상 동기화
- 음성과 움직임 비교, 동기화 오차 확인 및 좌우 순서 추정
- 실험적 깊이 압축과 돌출 마스크에 네이티브 CPU 또는 GPU 연산을 사용합니다.
- 두 카메라의 색상, 밝기, 대비 일치
- 눈별 광각 보정, 카메라 프로필 저장 및 최대 2.39:1 와이드 출력
- 동일한 이동, 회전, 배율로 양쪽 영상 안정화
- 양쪽에 공통으로 적용할 고정 또는 동적 자르기
- 서브픽셀 정합, 대응점 편집 및 잔여 수직 오차 측정
- 선택 구간에서 보정 전후의 수직 오차를 측정하고 95백분위 오차가 가장 큰 측정 프레임으로 이동합니다.
- 도우미, 프로필 및 일괄 작업에서 자동 플로팅 윈도우를 설정할 수 있습니다.
- 3D 모니터. 행 교차, 절반 너비 SBS, 절반 높이 TAB, 적색/청록색을 바로 전환합니다.
- 좌우, 상하, 행·열 교차 및 애너글리프 출력
- 선택적 GPU 처리는 Windows에서 Direct3D 11, macOS에서 Metal, Linux에서 Vulkan을 사용합니다. Auto는 필요하면 CPU로 전환합니다. Windows x64 설치 프로그램에는 패널, WASM 효과, 네이티브 Local Match가 포함됩니다. Direct3D 11로 고밀도 스테레오 정합을 가속하고 필요하면 CPU로 자동 전환합니다. 네이티브 Local Match는 분석 영상의 각 픽셀에서 변위를 측정하고 가려진 영역의 보정을 줄이며 인접 프레임의 점을 추적해 수직 정렬과 색상 보정을 부드럽게 합니다.
- 패널과 설명서는 8개 언어 지원. 코드는 MIT 라이선스 적용.

<a name="evolution-ko-KR"></a>

### 진화 알고리즘의 원리

ECS3D는 좌우 영상의 대응점을 찾아 이상치를 제거합니다. 각 후보는 회전, 수직 이동, 배율, 수평 및 수직 원근 보정을 조합합니다. 대응점의 높이를 맞추면서 깊이를 나타내는 수평 시차를 살립니다.

예를 들어 수직 오차의 절댓값이 3, 1, 2픽셀이면 평균은 2픽셀입니다. 다른 후보의 오차가 0.4, 0.6, 0.8이면 평균은 0.6픽셀입니다. 배율과 원근 왜곡에 최대 0.1픽셀을 더해도 두 번째 후보가 우수합니다.

사용자가 목표를 정하면 ECS3D가 설정을 찾습니다. 수치 해를 초기 후보로 사용하고 이후 자손도 수치적으로 미세 조정할 수 있습니다. 상위 최대 5개 후보의 설정을 조합하고 작은 돌연변이를 더해 세대마다 총 16개 후보를 평가합니다. 평균 오차가 0.15픽셀 이하이거나 60세대 동안 뚜렷한 개선이 없거나 500세대에 도달하면 주 탐색을 종료합니다. 적응형 감쇠로 미세 조정 폭을 제어합니다.

#### 목표를 유연하게 정하는 장점

두 후보가 홍학의 높이를 똑같이 맞춰도 한쪽은 화면을 더 많이 자르거나 가까운 새가 가장자리에서 잘릴 수 있습니다. 패널은 잘림, 수평 시차 변화, 깊이 한계, 가장자리 전경과 움직임을 평가합니다. 같은 장면의 키프레임을 함께 최적화해 정밀도와 안정성의 균형을 맞춥니다. 개발자는 평가 기준을 추가하면서 탐색 방식을 재사용할 수 있습니다. 사용자는 깊이, 피사체와 조정할 항목을 선택합니다.

마법사와 일괄 처리에서 표준, Cinema, 정밀도, 구도, 편안함, Pop-out 또는 사용자 가중치를 선택합니다. 안정성, 잘림, 깊이, 가장자리와 형태를 평가하고 감지된 컷 사이의 곡선을 비교합니다. 수렴은 별도로 설정합니다. 품질 보고서에서 측정 시점으로 이동합니다. 가장자리 영역을 연결하는 L/R 번호는 가려짐에 따라 바뀔 수 있습니다.

시간 및 출력에서 프로그레시브 영상을 사용하거나 TFF/BFF 필드를 두 배 프레임률로 분리합니다. 움직임으로 순서를 확인하세요. 드리프트 보정은 여러 구간의 소리와 움직임을 비교하고 신뢰도가 낮으면 고정 오프셋을 유지합니다. 반복 및 건너뜀 표시를 확인하세요.

카메라에서 분석한 원본 쌍으로 렌즈를 추정합니다. 호환되는 다른 쌍도 선택할 수 있습니다. 제안을 확인하고 프로필을 저장한 뒤 보정과 분석을 다시 실행하세요. 광학 중심과 P1/P2는 추정치입니다. 배율 차이는 스케일로 보정합니다.

깊이 압축 / 돌출은 좌우 병렬 및 적청 확인용 컴포지션을 만듭니다. 깊이 레이어에서 약한 압축부터 시작하세요. 검은 띠를 추가하고 눈마다 타원을 애니메이션합니다. 연결 모드는 타원 안의 전경을 선택합니다. 원본 전체를 유지하고 빈틈, 깜박임, 왜곡과 가장자리 잘림을 확인하세요. 수렴 설정에서 자동 플로팅 윈도우를 켭니다(JSON: convergence.window = true). 전경 시차에 따라 양쪽 가장자리를 최대 10%까지 가립니다. 각 Linear Wipe 트랙을 따로 편집할 수 있습니다. 효과 도우미를 검색하고 새 깊이 컴포지션을 만듭니다. Auto는 GPU를 먼저 시도하고 실패하면 CPU를 사용합니다. 경계에서 결과가 다를 수 있습니다. 입력이 같으면 깊이 맵을 재사용할 수 있습니다. Half로 미리 본 뒤 내보내기 전에 Full로 되돌리세요. SANY 한 프레임 처리 시간(초, WASM / 네이티브 CPU / RTX 4080 Laptop GPU) — 12.85 / 0.71 / 0.80.

<!-- end highlights ko-KR -->

**ECS3D – EffectCraft용 입체 3D(S3D) 플러그인**

좌우 영상을 동기화하고 자동으로 정렬한 뒤 EffectCraft 키프레임으로 깊이를 세밀하게 조절하세요. 두 눈에 서로 다른 영상을 보여 주며 수평 시차로 깊이를 표현합니다. 일반 3D 렌더러는 모델로 이미지를 만듭니다. ECS3D는 촬영한 두 영상을 정렬합니다.

[웹사이트](https://mamekudz.github.io/ECS3D/ko/) · [설치](https://mamekudz.github.io/ECS3D/ko/#install) · [Word](docs/manual/ko-KR.docx)

<!-- download 다운로드 -->

**[다운로드 · ECS3D 0.13.0-beta (ZIP)](https://github.com/mamekudz/ECS3D/releases/download/v0.13.0-beta/ECS3D-v0.13.0-beta.zip)** · [Windows x64 Setup (EXE)](https://github.com/mamekudz/ECS3D/releases/download/v0.13.0-beta/ECS3D-v0.13.0-beta-Windows-x64-Setup.exe)

### 설치 및 업데이트

[GitHub Releases](https://github.com/mamekudz/ECS3D/releases) 에서 사전 릴리스를 포함해 원하는 버전의 Assets를 펼칩니다. 이 설명서는 개발 버전 0.7.0 Beta를 기준으로 합니다. 이전 버전은 일부 기능만 지원합니다. 0.4.0부터 설치 파일을 별도로 배포합니다. Git에서 소스 코드를 받을 수 있습니다.

**Windows 네이티브 설치**

Windows x64, .NET Framework 4.x, EffectCraft(0.26.0에서 확인) 환경에서 Windows-x64-Setup.exe로 끝나는 파일을 받습니다. PowerShell Get-FileHash 결과를 SHA256SUMS와 비교할 수 있습니다. EffectCraft를 닫고 실행하면 패널, WASM 모듈 4개, 네이티브 도우미가 사용자 계정에 설치됩니다. Python, Rust, µGulp는 선택 사항입니다.

EffectCraft를 시작하고 Effect → Scan for Effect Helpers, Window → ECS3D를 차례로 선택합니다. 재시작 후 효과가 보이지 않으면 다시 검색합니다.

**ZIP, 라이브러리 및 소스**

`ECS3D-v*.zip`을 풀고 Effect → Install Effect Plug-in Bundle (Folder)에서 내부 ECS3D 폴더를 선택한 뒤 재시작합니다. 패널과 WASM 모듈 4개가 설치됩니다.

승인된 개별 WASM 효과는 Plug-in Library에서 제공될 수 있습니다. 동기화와 자동 키프레임 패널에는 ZIP이나 설치 프로그램을 사용합니다.

**설치 확인 및 GPU 설정**

스테레오 쌍을 열고 Analysis에서 로컬 보정과 ECS3D Local Match Native를 켭니다. 새 구간을 분석하고 전체 너비 Side-by-Side 컴포지션의 조정 레이어를 확인합니다. 기존 구간은 원래 효과를 유지합니다.

Flow sampling → Every analysis pixel을 선택합니다. Matching processor → Auto는 고밀도 검색에 Direct3D 11을 사용하고 필요하면 CPU로 전환합니다. CPU는 프로세서만 사용하며 GPU는 가속이 불가능하면 오류를 표시합니다.

동영상 탭에서 왼쪽과 오른쪽 영상을 차례로 엽니다. 크기, 픽셀 비율, 고정 프레임률이 같아야 합니다. 같은 순간의 프레임 번호를 0부터 입력하거나 재생 위치의 움직임을 비교합니다(기본 ±24프레임). 결과를 확인하고 동기화 사본을 만든 뒤 정렬하세요. 사본에는 원본의 공통 구간과 새 컨트롤이 들어갑니다.

대응점 검색, 진화 알고리즘 정렬, 색상 일치를 Rust/WASM으로 처리하며 필요하면 JSX로 자동 전환합니다.

**개발 중입니다.** ECS3D는 실험 버전입니다. 기능과 호환성이 변경될 수 있으므로 프로젝트 복사본으로 테스트하세요.

**µGulp** · `installAll` (WASM + JSX + Native) · `installNative` (Native) · Advanced → `setup` (WASM + JSX)

패널 4는 수렴, RGB 대비와 밝기를 함께 계산합니다. 깊이 범위, 피사체와 플로팅 윈도우를 설정하고 장면별로 분석하세요.

[자동 정렬된 데모 · CHD-Auto.ecproj](examples/CHD/CHD-Auto.ecproj)

CHD Anaglyph → ECS3D Controls → Effects에서 키프레임 72개를 편집할 수 있습니다. 패널에서 이전 또는 다음 조정 지점으로 이동하세요.

[CHD.ecproj](examples/CHD/CHD.ecproj) · 예제를 열고 CHD Stereo의 Right를 조정한 뒤 CHD Overlay 50% / CHD Anaglyph에서 확인합니다. 두 MP4를 프로젝트와 같은 폴더에 둡니다. 진행률과 예상 남은 시간이 표시됩니다. 키를 기록하기 전에 취소할 수 있습니다. 각 시점에서 대응점을 찾고 이상치를 제거한 뒤 진화 알고리즘으로 정렬을 최적화하고 키프레임을 기록합니다.

### EffectCraft 입체 영상 편집

[사용 설명서 (PDF)](docs/manual/ko-KR.pdf) · [버전 기록](RELEASES.json)

ECS3D는 **[AE S3D](https://github.com/mamekudz/AES3D)** 를 EffectCraft용으로 새롭게 개발한 플러그인입니다. 원래의 Adobe After Effects 스크립트는 영화 《Bunker of the Dead》의 입체 영상 후반 작업에 사용되었습니다. 함께 제공하는 CHD 좌우 영상은 이 영화의 한 장면입니다.

**Analyse**에서 간격(기본 5초)을 정하고 **Arbeitsbereich analysieren und Keyframes setzen**을 누릅니다. 프로젝트를 저장하면 최근 분석과 키가 유지됩니다. Python은 선택 사항입니다.

### 영상 준비

동일한 고정 프레임 속도로 동기화된 SDR 영상 두 개를 준비합니다. Python 3.11 이상을 설치하고 프로젝트 폴더에서 실행합니다.

```powershell
python -m pip install -r requirements.txt
python ecs3d.py examples/CHD/left.mp4 examples/CHD/right.mp4 stereo.mp4 --mode sbs-half --color
```

프로젝트를 열고 File → Scripts → Run Script File에서 `stereo.jsx`를 실행합니다. 실패하면 `stereo.mp4`를 직접 가져옵니다. 무음 8비트 MPEG-4는 짧은 영상에 맞춰 끝납니다. 검은 테두리와 인터레이스 색 손실이 생길 수 있습니다. 렌즈 보정은 지원하지 않습니다. 의존성마다 별도 라이선스가 적용됩니다.

### 형식과 시간

왼쪽 눈이 기준이며 먼저 또는 위에 표시됩니다. `sbs`와 `tb`는 각 눈의 해상도를, `-half`는 입력 크기를 유지합니다. `rows`와 `columns`는 왼쪽부터 교대로 배치하므로 원본 크기로 표시합니다. `anaglyph`는 왼쪽 빨강, 오른쪽 청록입니다.

기본값은 최대 9프레임에서 공통 보정을 구합니다. `--auto`는 양 끝을 포함한 5초 간격, `--auto 2`는 2초 간격이며 `--points 0,4.5,6,12`로 직접 지정할 수 있습니다. 기하와 선택적 색상은 선형 보간하고 범위 밖에서는 끝값을 유지합니다. 장면별로 처리하세요. 신뢰할 SIFT 쌍이 부족하면 중단됩니다. `--dx 12`는 오른쪽 영상을 오른쪽으로 12픽셀 더 옮깁니다.

### 효과와 패널

Rust와 `wasm32-unknown-unknown`으로 `npx gulp plugin`을 실행하고 `ECS3D.wasm`을 불러옵니다. 자르거나 속도를 바꾸지 않은 오른쪽 원본 레이어에 새 ECS3D Align을 적용하고 선택한 뒤 `stereo.keys.jsx`를 실행합니다. 시작부터 기존 키를 덮어쓸 수 있습니다. 빌드와 가져오기는 검증 전입니다.

File → Scripts → Install Script UI Panel에서 `ECS3D.jsx`를 설치하고 Window에서 엽니다.

1. 작업 영역, 컴포지션 초 단위 범위 또는 전체를 선택합니다. 적용 시 다시 읽으며 끝 시점은 제외합니다.
2. 시간이나 레이어가 바뀌면 값을 다시 읽습니다. 슬라이더는 읽은 값 주변에서 입력란을 조정합니다. 큰 값은 직접 입력하고 항목을 선택한 뒤 버튼으로 기록합니다. 단일 프레임 보정은 양옆을 유지합니다.
3. 생성된 `.ecs3d.json`을 엽니다. 기존 키는 기본적으로 보호됩니다. 교체하면 범위 내 선택 곡선을 다시 씁니다. 수동 지점은 재생 위치에서 덮어쓸 수 있습니다. 표현식 없는 선형 곡선에서 경계 키가 외부 프레임을 유지합니다. 한 번에 실행 취소할 수 있습니다.

아래는 10초 이상 20초 미만을 분석합니다. MP4 이름으로 JSON과 JSX를 만들며 영상은 생성하지 않습니다. 패널에서 적용 범위를 제한합니다.

```powershell
python ecs3d.py examples/CHD/left.mp4 examples/CHD/right.mp4 segment.mp4 --range 10 20 --auto 2 --color
```

<a id="ru"></a>

## Русский

<!-- highlights ru-RU -->

### Основные возможности · [ECS3D v0.13.0-beta](https://github.com/mamekudz/ECS3D/releases/tag/v0.13.0-beta)

- 3D-монитор. Быстро переключайтесь между чередованием строк, половинными SBS и TAB и красно-голубым анаглифом.

### Быстрый старт

Откройте **Автообработка…** в ECS3D. Проверьте левое и правое видео или выберите два файла. Для общего интервала мастер создаст композицию с редактируемыми ключами геометрии и конвергенции.

Для независимых камер включите синхронизацию. При необходимости выберите коррекцию цвета, общую стабилизацию и кадрирование. Нажмите «Начать». Откроется красно-голубой анаглиф. Проверьте движущиеся контуры в начале и конце.

Откройте стереопару и включите 3D-монитор. Вывод следует за активной композицией. Сначала используется чередование строк. При обратной глубине поменяйте глаза местами. Режим и порядок сохраняются. Установите разрешение экрана для композиции и отключите обрезку краёв телевизором. Для SBS и TAB выберите соответствующий режим телевизора. При выключении восстанавливаются прежние настройки видео. Полный экран на втором дисплее. В Windows используйте Win+Shift+стрелку. Для поляризации выберите полное разрешение и масштаб 1:1.

Без синхронизации сохраняется сдвиг открытой пары. Новые файлы стартуют вместе. Проверьте дрейф времени. Для уже исправленного видео отключите коррекцию объектива. Иначе задайте силу до выравнивания. Пустое правое поле повторяет левое. Доступны исходный формат и широкий экран до 2,39:1.

Фоновое отслеживание ведёт отдельный отсчёт с нуля. Его можно отменить. При ранней остановке проверьте обе точки на неподвижных деталях. При ошибке мастер по возможности откроет выровненную пару. Сохраните проект.

**Ручная настройка**

Отключите компактный вид для доступа к вкладкам. Выбор сохраняется. Откройте видео, затем анализ. Ограничьте изменения рабочей областью. При чтении восстанавливаются недостающие связанные регуляторы. Сохраните проект. В Local Match проверьте движение и отражения для каждого глаза. При двоении уменьшите перенос деталей.

**Пакетная обработка**

В пакетной обработке проверьте пары, выберите папку и MP4 с парой по горизонтали или анаглифом. Нужны разрешение записи и пустая очередь рендера. Копия содержит весь проект. Для отдельных проектов скопируйте JSON µGulp в batch.local.json. Включите steady для стабилизации.

### Основные возможности

- Стереовыравнивание по принципу естественного отбора сочетает точность численных методов с гибкой оценкой глубины, кадрирования и движения. [Как работает эволюционный алгоритм](#evolution-ru-RU)
- Пакетная обработка стереопар с экспортом редактируемых проектов, видео MP4 и отчётов
- Коррекция горизонтальных и вертикальных различий перспективы между камерами.
- Перед обработкой пары или пакета выберите конвергенцию. Совместите передний план или объект с плоскостью экрана и сместите сцену по глубине.
- Синхронизация по движению или номеру кадра
- Сравнение звука и движения, проверка дрейфа и оценка порядка ракурсов
- Экспериментальное сжатие глубины и маски выхода за рамку поддерживают нативные расчёты на CPU и GPU.
- Согласование цвета, яркости и контраста двух камер
- Раздельная коррекция широкоугольных объективов и профили камер для форматов до 2,39:1
- Общая стабилизация с одинаковым сдвигом, поворотом и масштабом
- Общее фиксированное или динамическое кадрирование
- Уточнение совмещения с субпиксельной точностью, правка пар точек и измерение остаточного вертикального смещения
- Измерьте вертикальную ошибку до и после коррекции и перейдите к проверенному кадру с максимальным 95-м процентилем.
- Автоматическое плавающее окно доступно в мастере, профилях и пакетных заданиях.
- 3D-монитор. Быстро переключайтесь между чередованием строк, половинными SBS и TAB и красно-голубым анаглифом.
- Стереопары по горизонтали и вертикали, чередование строк или столбцов, анаглиф
- Для ускорения на GPU используются Direct3D 11 в Windows, Metal в macOS и Vulkan в Linux. В режиме Auto при необходимости используется ЦП. Установщик Windows x64 включает панель, эффекты WASM и нативный Local Match. Direct3D 11 ускоряет плотное сопоставление стереопары с автоматическим переходом на ЦП. Нативный Local Match измеряет смещение в каждом пикселе анализируемого изображения, ослабляет коррекцию в вероятных зонах перекрытия и сглаживает вертикальное выравнивание и цвет по точкам соседних кадров.
- Панель и руководства на восьми языках. Код под лицензией MIT.

<a name="evolution-ru-RU"></a>

### Как работает эволюционный алгоритм

ECS3D находит соответствующие точки двух изображений и отсеивает выбросы. Каждый вариант сочетает поворот, сдвиг по вертикали, масштаб и коррекцию перспективы по обеим осям. Цель — выровнять точки по высоте. Горизонтальное смещение передаёт глубину.

Например, абсолютные ошибки по высоте в 3, 1 и 2 пикселя дают среднее значение 2. У второго варианта ошибки равны 0,4, 0,6 и 0,8, в среднем 0,6 пикселя. Он выигрывает даже при максимальном штрафе 0,1 пикселя за искажения масштаба и перспективы.

Вы задаёте цель, а ECS3D ищет параметры. Численное решение может стать начальным вариантом. Позже численный метод уточняет и его потомков. До пяти лучших вариантов передают свои параметры. Комбинации и небольшие мутации дают 16 кандидатов в каждом поколении. Основной поиск завершается при средней ошибке до 0,15 пикселя, после 60 поколений без заметного улучшения или по достижении 500 поколений. Адаптивное демпфирование регулирует шаг уточнения.

#### Гибкий выбор цели

Два варианта могут одинаково хорошо выровнять фламинго, но один сильнее обрезает кадр или отсекает близкую птицу у края. Панель учитывает обрезку, изменения горизонтального параллакса, пределы глубины, передний план у краёв и движение. Совместная оптимизация ключевых кадров одного плана сочетает точность с плавностью. Разработчик может добавить измеримый критерий оценки и сохранить алгоритм поиска. Вы выбираете глубину, объект и доступные параметры.

В мастере и пакетной обработке доступны Standard, Cinema, точность, кадрирование, комфорт, Pop-out и свои веса для стабильности, обрезки, глубины, краёв и формы. Оптимизация сравнивает кривые между обнаруженными склейками. Конвергенция задаётся отдельно. Из отчёта можно перейти к замеру. Номера L/R связывают близкие области у краёв и могут меняться при перекрытиях.

В настройках времени и вывода выберите прогрессивное видео или разделите поля TFF/BFF с удвоением частоты. Проверьте порядок по движению. Коррекция дрейфа сравнивает звук и движение на нескольких участках. При слабых данных сохраняется постоянный сдвиг. Проверьте возможные повторы и скачки.

На вкладке камеры оцените оптику по исходной проанализированной паре. Можно выделить другие совместимые пары. Проверьте результат, сохраните профиль и повторите коррекцию и анализ. Центр и P1/P2 оцениваются приближённо. Разницу увеличения компенсирует масштаб.

Сжатие глубины / Pop-out создаёт стереопару бок о бок и анаглиф. Начните со слабого сжатия в эффекте слоя глубины. Добавьте полосы и анимируйте эллипс для каждого глаза. Режим связной области выделяет передний план внутри эллипса. Сохраните полный кадр и проверьте пробелы, мерцание, искажения и обрезку по краям. Включите плавающее окно в настройках конвергенции (JSON: convergence.window = true). Параллакс переднего плана задаёт встречные боковые маски до 10 %. Дорожки Linear Wipe можно менять независимо. Выполните поиск помощников эффектов и создайте новую композицию глубины. Auto пробует GPU и при сбое использует CPU. Результаты на границах могут различаться. Для одинакового кадра карты глубины можно использовать повторно. После просмотра в режиме Half верните Full перед экспортом. Тест SANY, один кадр в секундах (WASM / нативный CPU / RTX 4080 Laptop GPU) — 12.85 / 0.71 / 0.80.

<!-- end highlights ru-RU -->

**ECS3D – Плагин стереоскопического 3D (S3D) для EffectCraft**

Синхронизируйте левую и правую записи, автоматически выравнивайте стереопару и настраивайте глубину по ключевым кадрам в EffectCraft. Каждый глаз видит свой ракурс. Горизонтальный параллакс передаёт глубину. Обычный 3D-рендерер строит изображения по моделям. ECS3D выравнивает две снятые проекции.

[Сайт](https://mamekudz.github.io/ECS3D/ru/) · [Установка](https://mamekudz.github.io/ECS3D/ru/#install) · [Word](docs/manual/ru-RU.docx)

<!-- download Скачать -->

**[Скачать · ECS3D 0.13.0-beta (ZIP)](https://github.com/mamekudz/ECS3D/releases/download/v0.13.0-beta/ECS3D-v0.13.0-beta.zip)** · [Windows x64 Setup (EXE)](https://github.com/mamekudz/ECS3D/releases/download/v0.13.0-beta/ECS3D-v0.13.0-beta-Windows-x64-Setup.exe)

### Установка и обновление

Откройте [GitHub Releases](https://github.com/mamekudz/ECS3D/releases) и разверните Assets нужного выпуска, включая предварительные версии. Руководство описывает разрабатываемую версию 0.7.0 Beta. В ранних версиях доступно меньше функций. Начиная с 0.4.0 установщик поставляется отдельно. Git содержит исходный код.

**Установка в Windows с нативной обработкой**

Для Windows x64 с .NET Framework 4.x и EffectCraft (проверено с 0.26.0) скачайте файл с окончанием Windows-x64-Setup.exe. Контрольную сумму Get-FileHash в PowerShell можно сверить с SHA256SUMS. Закройте EffectCraft и запустите установщик. Он установит панель, четыре модуля WASM и нативный вспомогательный процесс для вашей учётной записи. Python, Rust и µGulp необязательны.

Запустите EffectCraft. Выберите Effect → Scan for Effect Helpers, затем Window → ECS3D. Повторите поиск, если после перезапуска эффект отсутствует.

**ZIP, библиотека и исходный код**

Распакуйте `ECS3D-v*.zip`. Выберите Effect → Install Effect Plug-in Bundle (Folder), укажите вложенную папку ECS3D и перезапустите EffectCraft.

После одобрения в Plug-in Library могут появиться отдельные эффекты WASM. Для панели с синхронизацией и автоматическими ключевыми кадрами используйте ZIP или установщик.

**Проверка установки и настройка GPU**

Откройте стереопару. В Analysis включите локальную коррекцию и ECS3D Local Match Native. Проанализируйте новый диапазон и проверьте корректирующий слой в полноразмерной композиции Side-by-Side. Занятые диапазоны сохраняют свои эффекты.

Выберите Flow sampling → Every analysis pixel. Matching processor → Auto использует Direct3D 11 для плотного поиска и при необходимости переходит на ЦП. CPU принудительно выбирает ЦП. GPU сообщает об ошибке при недоступности ускорения.

На вкладке «Видео» откройте левую и правую записи с одинаковыми размерами, форматом пикселя и постоянной частотой кадров. Введите номера кадров одного события, считая с нуля, или сравните движение у курсора (по умолчанию ±24 кадра). Проверьте сдвиг и создайте синхронную копию до геометрической коррекции. Она содержит общий участок исходников с новыми регуляторами.

Поиск соответствий, эволюционное выравнивание и согласование цвета выполняются в Rust/WASM с автоматическим переходом на JSX.

**В разработке.** ECS3D пока экспериментальный. Функции и совместимость могут измениться. Используйте копию проекта.

**µGulp** · `installAll` (WASM + JSX + Native) · `installNative` (Native) · Advanced → `setup` (WASM + JSX)

Панель 4 рассчитывает конвергенцию, контраст RGB и яркость за один проход. Выберите диапазон глубины, объект и плавающее окно. Анализируйте каждый план отдельно.

[Демо с автоматическим выравниванием · CHD-Auto.ecproj](examples/CHD/CHD-Auto.ecproj)

Откройте CHD Anaglyph → ECS3D Controls → Effects для редактирования 72 ключевых кадров. Переходите между точками настройки с помощью панели.

[CHD.ecproj](examples/CHD/CHD.ecproj) · Откройте проект. Настройте слой Right в CHD Stereo и проверьте результат в CHD Overlay 50% / CHD Anaglyph. Оба MP4 должны лежать рядом с проектом. Панель показывает ход работы и оценку оставшегося времени. До записи ключей анализ можно отменить. Для каждого момента панель находит пары точек, исключает выбросы и оптимизирует геометрию эволюционным алгоритмом перед записью ключей.

### Монтаж стереовидео в EffectCraft

[Руководство пользователя (PDF)](docs/manual/ru-RU.pdf) · [История версий](RELEASES.json)

ECS3D — новая версия **[AE S3D](https://github.com/mamekudz/AES3D)** для EffectCraft. Исходные скрипты Adobe After Effects использовались при стереоскопической постобработке фильма «Bunker of the Dead». Входящая в проект стереопара CHD взята из сцены этого фильма.

В разделе **Analyse** задайте интервал (по умолчанию 5 секунд) и нажмите **Arbeitsbereich analysieren und Keyframes setzen**. Сохраните проект вместе с последним анализом и ключами. Python необязателен.

### Подготовка

Возьмите два синхронных SDR-клипа с одинаковой постоянной частотой кадров. Установите Python 3.11 или новее и выполните команды в папке проекта.

```powershell
python -m pip install -r requirements.txt
python ecs3d.py examples/CHD/left.mp4 examples/CHD/right.mp4 stereo.mp4 --mode sbs-half --color
```

Откройте проект и запустите `stereo.jsx` через File → Scripts → Run Script File. При сбое импортируйте `stereo.mp4` вручную. Длина немого 8-битного MPEG-4 равна длине короткого клипа. Возможны чёрные края и потеря цвета при чередовании. Коррекции объектива нет. У зависимостей свои лицензии.

### Форматы и время

Левый ракурс служит эталоном и идёт первым или сверху. `sbs` и `tb` сохраняют разрешение каждого глаза, варианты `-half` сохраняют размер входного кадра. `rows` и `columns` чередуют строки и столбцы начиная слева. Нужен масштаб 1:1. В `anaglyph` слева красный, справа голубой.

По умолчанию до девяти кадров дают общую поправку. `--auto` задаёт шаг пять секунд с включением концов, `--auto 2` задаёт две секунды, `--points 0,4.5,6,12` задаёт отдельные моменты. Геометрия и дополнительная цветокоррекция интерполируются линейно с сохранением крайних значений за пределами диапазона. Обрабатывайте планы отдельно. При нехватке надёжных пар SIFT анализ останавливается. `--dx 12` сдвигает правый ракурс ещё на 12 пикселей вправо.

### Эффект и панель

С Rust и `wasm32-unknown-unknown` выполните `npx gulp plugin` и загрузите `ECS3D.wasm`. Примените новый ECS3D Align к исходному правому слою без обрезки и изменения скорости. Выберите слой и запустите `stereo.keys.jsx`. Ключи записываются с начала слоя и могут заменить существующие. Сборка и импорт пока не проверены.

Установите `ECS3D.jsx` через File → Scripts → Install Script UI Panel и откройте в Window.

1. Выберите рабочую область, секунды композиции или весь диапазон. При применении панель перечитывает границы. Конечный момент исключается.
2. После смены времени или слоя считайте значения заново. Ползунки меняют поля относительно считанных значений. Большие поправки вводите вручную. Выберите параметры и нажмите кнопку записи. Коррекция одного кадра сохраняет соседние.
3. Загрузите созданный `.ecs3d.json`. Ключи по умолчанию защищены. Замена перезаписывает выбранные кривые в диапазоне. Ручную точку можно заменить у курсора. Граничные ключи сохраняют внешние кадры для линейных кривых без выражений. Операция отменяется целиком.

Пример анализирует от 10 до 20 секунд без конечного момента. Имя MP4 задаёт имена JSON и JSX. Видео не создаётся. Панель ограничивает применение результатов.

```powershell
python ecs3d.py examples/CHD/left.mp4 examples/CHD/right.mp4 segment.mp4 --range 10 20 --auto 2 --color
```

<a id="zh"></a>

## 简体中文

<!-- highlights zh-CN -->

### 主要功能 · [ECS3D v0.13.0-beta](https://github.com/mamekudz/ECS3D/releases/tag/v0.13.0-beta)

- 3D 显示器. 快速切换逐行交错、半宽左右、半高上下和红青模式。

### 快速入门

在 ECS3D 中选择 **自动处理…**，检查左右视频或选择两个文件。助手会按共同时间段新建合成，并生成可编辑的几何和会聚关键帧。

独立相机请启用同步。按需选择颜色匹配、双眼同步防抖和裁剪，然后点击开始。红青预览自动打开后，检查片头和片尾的运动边缘。

打开立体对并启用 3D 显示器。外部预览跟随当前合成，首次默认逐行交错。若深度反向，请交换左右眼。面板会记住模式和眼序。将合成分辨率设为屏幕分辨率并关闭过扫描。使用 SBS 或 TAB 时，请在电视上选择对应模式。关闭输出即可恢复原视频设置。 在第二块屏幕上全屏显示。Windows 使用 Win+Shift+方向键移动。偏光屏请使用完整分辨率和 1:1 像素映射。

关闭同步时保留当前视频对的时间差。新选文件同时开始。请检查时间漂移。已校正素材应关闭广角校正，否则请在对齐前输入强度。右侧留空时沿用左侧数值。可选原始比例或最高 2.39:1 的宽银幕格式。

后台跟踪从零单独计数，可随时取消。提前停止时请检查静止细节上的两个跟踪点。出错时助手会尽可能打开已对齐的预览。检查后保存项目。

**手动微调**

关闭紧凑视图即可显示选项卡。系统会记住此设置。先打开视频，再打开分析，用工作区限制调整范围。读取时会恢复缺失的关联控件，请保存项目。在 Local Match 中分别检查双眼的运动边缘和反光，出现重影时降低细节传递强度。

**批量处理**

批量处理中可核对左右配对，选择输出目录及左右并排或红青 MP4。面板需要脚本写入权限和空渲染队列。副本包含整个项目。若要分别保存项目，请将 µGulp JSON 复制到 batch.local.json。启用 steady 可同步防抖。

### 主要功能

- 受自然选择启发的立体校准将数值精度与深度、构图和运动等灵活目标相结合。 [进化算法的工作原理](#evolution-zh-CN)
- 批量处理立体视频对，生成可编辑项目、MP4 视频和质量报告
- 校正两台相机之间的水平和垂直透视差异。
- 单对或批量处理前可选择会聚模式，将前景或主体置于屏幕平面，再前后移动场景。
- 根据运动或帧号同步两段视频
- 对比声音和运动，检查同步漂移并估计左右眼顺序
- 实验性深度压缩和出框蒙版支持原生 CPU 或 GPU 计算。
- 匹配两台相机的颜色、亮度和对比度
- 分别校正双眼广角畸变，保存相机配置，支持最高 2.39:1 宽银幕
- 对双眼应用相同的平移、旋转和缩放以稳定画面
- 计算双眼共用的固定或动态裁剪区域
- 通过亚像素匹配微调对齐、编辑匹配点对并测量残余垂直误差
- 测量所选范围校正前后的垂直误差，并跳转到第 95 百分位误差最大的采样帧。
- 可在助手、配置文件和批处理任务中启用自动浮动窗口。
- 3D 显示器. 快速切换逐行交错、半宽左右、半高上下和红青模式。
- 支持左右、上下、行交错、列交错和红青立体
- 可选 GPU 加速在 Windows 上使用 Direct3D 11，在 macOS 上使用 Metal，在 Linux 上使用 Vulkan。Auto 会在需要时切换到 CPU。 Windows x64 安装程序包含面板、WASM 效果和原生 Local Match。Direct3D 11 加速稠密立体匹配，必要时自动切换至 CPU。 原生 Local Match 可逐像素测量分析图像中的位移，减弱疑似遮挡区域的校正，并跟踪相邻帧中的特征点以平滑垂直对齐和颜色校正。
- 面板和手册支持八种语言，代码采用 MIT 许可证。

<a name="evolution-zh-CN"></a>

### 进化算法的工作原理

ECS3D 在左右图像中寻找对应点并剔除异常值。每个候选方案组合旋转、垂直位移、缩放以及水平和垂直透视校正。目标是让对应点等高，同时保留传递深度的水平视差。

例如，三个点的垂直绝对误差为 3、1、2 像素，平均为 2 像素。另一方案的误差为 0.4、0.6、0.8，平均为 0.6 像素。即使加上缩放和透视变形的最高惩罚值 0.1 像素，第二个方案仍然更优。

你设定目标，ECS3D 搜索参数。数值解可以成为初始候选方案，后代也可通过数值方法微调。每代保留最多五个最佳方案，组合参数并加入小幅随机变异，共评估 16 个候选方案。平均误差降至 0.15 像素以内、连续 60 代无显著改善或达到 500 代时，主搜索结束。自适应阻尼控制微调步长。

#### 灵活设定目标的好处

两种方案都能同样准确地对齐火烈鸟，但其中一种可能裁去更多画面，或让近处的鸟被画面边缘截断。面板会评估裁切、水平视差变化、深度限制、边缘前景和运动。联合优化在同一镜头的相邻关键帧间平衡精度与稳定性。开发者可在评分中加入新的可测量目标并沿用原有搜索方法。用户可选择深度、主体和可调整参数。

向导和批处理中可选标准、Cinema、精度、构图、舒适度、Pop-out 或自定义权重，分别控制稳定性、裁切、深度、边缘和形状。联合优化比较检测到的切镜之间的整条曲线。会聚需另行设置。点击质量报告中的测量点可跳转。L/R 编号关联相邻边缘区域，遮挡时可能变化。

在时间与输出中使用逐行素材，或按 TFF/BFF 顺序分离场并将帧率加倍。通过运动检查场序。漂移校正比较多个区间的声音和运动，证据不足时保留固定偏移。请检查疑似重复和跳帧。

在相机中根据已分析的原始立体对估计镜头参数，也可选择其他匹配的立体对。检查建议、保存配置并重新校正和分析。光心和 P1/P2 为估计值，放大率差异通过缩放校正。

深度压缩 / 出框会创建左右并排和红青预览合成。在深度图层中从低压缩量开始。添加黑边并分别为左右眼设置椭圆位置动画。连通模式选择椭圆内相连的前景。保留完整原图，检查空洞、闪烁、变形和外框裁切。 在会聚设置中启用自动浮动窗口（JSON: convergence.window = true）。前景视差控制两侧方向相反的蒙版，最大为 10%。两个 Linear Wipe 轨道可独立编辑。 扫描效果助手并新建深度合成。Auto 优先尝试 GPU，失败时使用 CPU。边缘结果可能不同。输入画面相同时可复用深度图。使用 Half 预览后，请在导出前恢复 Full。 SANY 单帧测试，单位为秒（WASM / 原生 CPU / RTX 4080 Laptop GPU） — 12.85 / 0.71 / 0.80.

<!-- end highlights zh-CN -->

**ECS3D – 适用于 EffectCraft 的立体 3D（S3D）插件**

同步左右视频，自动校正立体画面，并在 EffectCraft 中用关键帧精细调整景深位置。 立体视频让左右眼分别看到不同视角，通过水平视差呈现深度。普通三维渲染器根据模型生成图像。ECS3D 校正两个实拍视角。

[网站](https://mamekudz.github.io/ECS3D/zh/) · [安装](https://mamekudz.github.io/ECS3D/zh/#install) · [Word](docs/manual/zh-CN.docx)

<!-- download 下载 -->

**[下载 · ECS3D 0.13.0-beta (ZIP)](https://github.com/mamekudz/ECS3D/releases/download/v0.13.0-beta/ECS3D-v0.13.0-beta.zip)** · [Windows x64 Setup (EXE)](https://github.com/mamekudz/ECS3D/releases/download/v0.13.0-beta/ECS3D-v0.13.0-beta-Windows-x64-Setup.exe)

### 安装与更新

打开 [GitHub Releases](https://github.com/mamekudz/ECS3D/releases)，展开所需版本的 Assets，也可查看预发布版本。本手册介绍开发版 0.7.0 Beta。早期版本仅提供部分功能。从 0.4.0 起单独发布安装程序。克隆 Git 仓库可获取源代码。

**安装 Windows 原生扩展**

在 Windows x64 上准备 .NET Framework 4.x 和 EffectCraft（已在 0.26.0 测试），下载以 Windows-x64-Setup.exe 结尾的文件。可用 PowerShell 的 Get-FileHash 与 SHA256SUMS 核对。关闭 EffectCraft 并运行安装程序，即可为当前用户安装面板、四个 WASM 模块和原生辅助程序。Python、Rust 和 µGulp 均为可选项。

启动 EffectCraft，依次选择 Effect → Scan for Effect Helpers 和 Window → ECS3D。若重启后找不到原生效果，请重新扫描。

**ZIP、插件库与源代码**

解压 `ECS3D-v*.zip`，选择 Effect → Install Effect Plug-in Bundle (Folder)，指定其中的 ECS3D 文件夹并重启。此方式安装面板和四个 WASM 模块。

单独的 WASM 效果经审核后可在 Plug-in Library 中提供。要使用同步和自动关键帧面板，请选择 ZIP 或安装程序。

**检查安装并启用 GPU**

打开立体视频对，在 Analysis 中启用局部匹配和 ECS3D Local Match Native。分析一个新范围，检查全宽左右并排合成中的调整图层。已有范围保留原有效果。

在效果控件中选择 Flow sampling → Every analysis pixel。Matching processor → Auto 使用 Direct3D 11 进行稠密匹配，必要时自动切换至 CPU。选择 CPU 可固定使用处理器。选择 GPU 时，若无法加速则会报错。

在“视频”中依次打开左右视频。两者的尺寸、像素比例和固定帧率须一致。输入同一事件的帧号（从 0 开始），或比较播放头附近的运动（默认 ±24 帧）。确认偏移后创建同步副本，再进行几何校准。副本使用两段原始视频的重叠区间和新的控制参数。

对应点搜索、进化式对齐和颜色匹配由 Rust/WASM 执行，必要时自动切换到 JSX。

**开发中。** ECS3D 仍处于实验阶段，功能和兼容性可能发生变化。请使用项目副本测试。

**µGulp** · `installAll` (WASM + JSX + Native) · `installNative` (Native) · Advanced → `setup` (WASM + JSX)

面板 4 可同时计算会聚、RGB 对比度和亮度。可设置深度范围、主体和浮动窗口。请逐个镜头分析。

[自动校准演示 · CHD-Auto.ecproj](examples/CHD/CHD-Auto.ecproj)

在 CHD Anaglyph → ECS3D Controls → Effects 中编辑 72 个关键帧。通过面板可跳转到上一个或下一个调整点。

[CHD.ecproj](examples/CHD/CHD.ecproj) · 打开示例，在 CHD Stereo 中调整 Right 图层，在 CHD Overlay 50% / CHD Anaglyph 中检查结果。两个 MP4 文件须与项目放在同一目录。 面板显示进度和预计剩余时间。写入关键帧前可以取消。每个采样点都会匹配特征点、剔除异常值并通过进化算法优化几何校正，然后写入关键帧。

### EffectCraft 立体视频编辑

[用户手册 (PDF)](docs/manual/zh-CN.pdf) · [版本历史](RELEASES.json)

ECS3D 是 **[AE S3D](https://github.com/mamekudz/AES3D)** 面向 EffectCraft 的全新版本。原版 Adobe After Effects 脚本曾用于电影《Bunker of the Dead》的立体影像后期制作。随附的 CHD 左右眼视频取自该片的一个场景。

在 **Analyse** 中设置间隔（默认 5 秒），点击 **Arbeitsbereich analysieren und Keyframes setzen**。保存项目即可保留最近一次分析和关键帧。Python 为可选工具。

### 准备素材

使用两段已同步且固定帧率相同的 SDR 视频。安装 Python 3.11 或更高版本，在项目目录中执行以下命令。

```powershell
python -m pip install -r requirements.txt
python ecs3d.py examples/CHD/left.mp4 examples/CHD/right.mp4 stereo.mp4 --mode sbs-half --color
```

打开项目，通过 File → Scripts → Run Script File 运行 `stereo.jsx`。如失败，请手动导入 `stereo.mp4`。无声的 8 位 MPEG-4 预览以较短片段为准。画面可能有黑边，交错输出可能损失色彩。暂不支持镜头校正。各依赖项遵循各自的许可证。

### 格式与时间

以左眼为基准，排在前面或上方。`sbs` 和 `tb` 保留单眼分辨率，`-half` 版本保持输入尺寸。`rows` 和 `columns` 从左眼开始逐行或逐列交替，需按原始像素播放。`anaglyph` 为左红右青。

默认用最多九帧计算统一校正值。`--auto` 每五秒分析一次并包括首尾，`--auto 2` 改为两秒，`--points 0,4.5,6,12` 指定时间点。几何和可选色彩参数线性插值，区间外保持端点值。请分镜头处理。可靠的 SIFT 匹配对不足时分析停止。`--dx 12` 将右眼再向右移动 12 像素。

### 效果与面板

安装 Rust 和 `wasm32-unknown-unknown`，运行 `npx gulp plugin` 并加载 `ECS3D.wasm`。给未经裁剪或变速的右眼原始图层添加新的 ECS3D Align。选中该层并运行 `stereo.keys.jsx`。脚本从图层起点写入，可能覆盖已有关键帧。构建与导入尚待验证。

通过 File → Scripts → Install Script UI Panel 安装 `ECS3D.jsx`，从 Window 打开。

1. 选择时间线工作区、以合成秒数指定范围或使用整个区间。应用时重新读取范围，不含终点。
2. 更换时间或图层后重新读取数值。滑块围绕读取值调整输入框，大幅修改可直接输入。选中参数后按按钮写入。单帧校正保留相邻两帧。
3. 加载生成的 `.ecs3d.json`。默认保护已有关键帧。替换会重写范围内选中的曲线。可在播放头覆盖手动点。仅支持无表达式的线性曲线，边界关键帧保持范围外画面。整个操作可一次撤销。

示例分析第 10 秒至第 20 秒之前的画面。MP4 名称用于命名 JSON 和 JSX，此模式不生成视频。面板限制结果的应用范围。

```powershell
python ecs3d.py examples/CHD/left.mp4 examples/CHD/right.mp4 segment.mp4 --range 10 20 --auto 2 --color
```
