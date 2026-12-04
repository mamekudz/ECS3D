# ECS3D for EffectCraft

> **Development preview** · The plug-in is under active development. Expect incomplete features and changes between versions.

<img src="docs/s3d_logo.png" width="128" alt="S3D">

<a href="https://microgulp.dev/"><img src="docs/microgulp-ready.png" width="100" alt="µGulp ready"></a>

**Demo scene from *Bunker of the Dead***

![CHD stereo preview, left and right views](docs/chd-preview.webp)

[Download the automatically aligned EffectCraft project](examples/CHD/CHD-Auto.ecproj) · EffectCraft 0.24.1

The same project includes **CHD Original SBS** and **CHD Top-and-Bottom Full**. The two-stage alignment reduced mean vertical error from 1.826 to 1.719 source pixels across 515 independently matched pairs in this clip. [Reproduce the measurement](tools/check_alignment.py).

**CHD Anaglyph** · Red (L) / Cyan (R) · CHD Stereo and CHD Overlay 50% are also available.

**CHD · 1448 × 540 · 24 fps · 20.08 s · 3.96 MB** — [Download left MP4](examples/CHD/left.mp4) · [Download right MP4](examples/CHD/right.mp4)

[English](#en) · [Deutsch](#de) · [Español](#es) · [Français](#fr) · [日本語](#ja) · [한국어](#ko) · [Русский](#ru) · [简体中文](#zh)

<a id="en"></a>

## English

Global stereo matching, evolutionary alignment and color matching now run in Rust/WASM with automatic JSX fallback.

**In development.** ECS3D is experimental. Features and project compatibility may change. Test with a copy of your project.

µGulp · **Install or update ECS3D** (`setup`) · **Open demo in EffectCraft** (`openDemo`)

Panel 4 estimates convergence, RGB contrast and brightness in one pass. Use the Convergence tab for depth limits, subject selection and optional floating windows. Process each shot separately.

Run `npx gulp installPanel` on Windows and reopen ECS3D from Window. The CHD demo uses native controls. Manual adjustment needs no analysis file. Live mode writes a keyframe as you drag. If available, use the ≡ panel menu → **Move Panel to New Window** for a second monitor.

[Automatically aligned demo · CHD-Auto.ecproj](examples/CHD/CHD-Auto.ecproj)

Open CHD Anaglyph → ECS3D Controls → Effects to edit the 72 keyframes. Use the panel to jump between stereo adjustments.

[CHD.ecproj](examples/CHD/CHD.ecproj) · Open the demo. Edit Right in CHD Stereo and check alignment in CHD Overlay 50% / CHD Anaglyph. Keep both MP4 files beside the project. The progress bar shows completion and estimated time remaining. Cancel discards pending results. Each sample runs matching, outlier rejection and evolutionary alignment before writing native keyframes.

### Stereo video editing for EffectCraft

[German manual](docs/manual/de-DE.src.docx) · [Release history](RELEASES.json)

ECS3D brings **AES3D** to EffectCraft. The original Adobe After Effects scripts were used for stereoscopic post-production on *Bunker of the Dead*. The included CHD stereo pair comes from a scene in the film.

In **Analyse**, set the interval (default 5 seconds) and click **Arbeitsbereich analysieren und Keyframes setzen**. Save the project to retain the latest measurements and native keys. Python is optional.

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

### Project tasks

Run `npm install` with microGulp alongside ECS3D. In Windows PowerShell, `npx gulp manual` opens Word, `releases` shows changes and `check` checks versions, Python syntax and the Word document. Set `ECS3D_PYTHON` to select the interpreter. Without arguments `preview` shows help.

```powershell
$env:ECS3D_ARGS = '["examples/CHD/left.mp4","examples/CHD/right.mp4","test.mp4","--mode","tb"]'
npx gulp preview
```

Review changes with `gitStatus`. `gitCommit` commits all changes using optional `ECS3D_COMMIT`. `gitPush` sets up origin if needed, merges remote main and pushes without force. Resolve conflicts, commit and retry.

**The NAS mirror deletes obsolete files and folders.** It includes Git history and skips caches and test images. Override the destination with `MU_NAS_BACKUP` pointing to a dedicated ECS3D folder.

`npx gulp backup:nas` → `\\192.168.0.197\nas16tb\Projects\ECS3D`

<a id="de"></a>

## Deutsch

Punktsuche, evolutionäre Justage und Farbabgleich laufen in Rust/WASM. Bei Bedarf übernimmt automatisch JSX.

**In Entwicklung.** ECS3D ist noch experimentell. Funktionen und Projektkompatibilität können sich ändern. Bitte mit einer Projektkopie testen.

µGulp · **ECS3D einrichten / aktualisieren** (`setup`) · **Demo in EffectCraft öffnen** (`openDemo`)

Panel 4 berechnet Konvergenz, RGB-Kontrast und Helligkeit in einem Durchlauf. Unter Konvergenz stehen Tiefenbudget, Motivwahl und Floating Window zur Verfügung. Jede Einstellung separat analysieren.

Für die CHD-Demo in µGulp **ECS3D-Panel installieren oder aktualisieren** ausführen und das Panel über Window neu öffnen. Die Demo verwendet native Regler. Für manuelle Korrekturen ist keine Analysedatei erforderlich. Die Live-Justage setzt beim Ziehen einen Keyframe. Für einen zweiten Monitor im Menü ≡ den Eintrag **Move Panel to New Window** wählen, sofern er für das Panel verfügbar ist.

[Automatisch justierte Demo · CHD-Auto.ecproj](examples/CHD/CHD-Auto.ecproj)

Öffne CHD Anaglyph → ECS3D Controls → Effects, um die 72 Keyframes zu bearbeiten. Im Panel springst du vor und zurück zwischen den Justagepunkten.

[CHD.ecproj](examples/CHD/CHD.ecproj) · Öffne das Beispielprojekt. Bearbeite in CHD Stereo die Ebene Right und prüfe die Justage in CHD Overlay 50% / CHD Anaglyph. Beide MP4-Dateien gehören neben die Projektdatei. Der Fortschrittsbalken und die geschätzte Restzeit zeigen den Stand. Abbrechen verwirft die laufende Messung. Die Analyse sucht Punktpaare, entfernt Ausreißer und optimiert die Geometrie evolutionär, bevor sie native Keyframes setzt.

ECS3D ist die Neuauflage von **AES3D** für EffectCraft. Die ursprünglichen Skripte für Adobe After Effects kamen bei der stereoskopischen Postproduktion von *Bunker of the Dead* zum Einsatz. Das mitgelieferte CHD-Stereopaar zeigt eine Szene aus diesem Film.

[Deutsches Handbuch](docs/manual/de-DE.src.docx) · [Versionshistorie](RELEASES.json)

Für µGulp einmal `npm install` ausführen. Die lokale API liegt im Nachbarprojekt microGulp.
`npx gulp manual` öffnet Word unter Windows, `releases` zeigt die Historie und `check` prüft Versionsgleichheit, Python-Syntax und den Zugriff auf den Word-Dokumentteil.
`preview` zeigt ohne Argumente die CLI-Hilfe. Beispiel für PowerShell:

```powershell
$env:ECS3D_ARGS = '["examples/CHD/left.mp4","examples/CHD/right.mp4","test.mp4","--mode","tb"]'
npx gulp preview
```

Bei Bedarf den Interpreter über ECS3D_PYTHON auswählen.

### NAS-Sicherung

Der Task backup:nas (Standardziel \\192.168.0.197\nas16tb\Projects\ECS3D) ersetzt die NAS-Kopie einschließlich Git-Historie und löscht veraltete Dateien und Ordner. Das Ziel (optional MU_NAS_BACKUP) muss ECS3D heißen. Caches und Testbilder werden ausgespart.

### Git in µGulp

1. `gitStatus` zeigt die Änderungen einschließlich neuer Dateien.
2. `gitCommit` übernimmt alle Änderungen im Projekt. Optional bestimmt die Umgebungsvariable `ECS3D_COMMIT` den Commit-Text.
3. `gitPush` richtet bei Bedarf origin für mamekudz/ECS3D ein, integriert einen vorhandenen main-Branch und pusht ohne Force. Bei Konflikten die Dateien prüfen, Konflikte auflösen, committen und erneut pushen.

Offline-Prototyp für zwei synchronisierte SDR-Videos mit konstanter Bildrate. Python 3.11 oder neuer installieren. In PowerShell im Projektordner ausführen:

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

La búsqueda de puntos, el ajuste evolutivo y la igualación del color se ejecutan en Rust/WASM con retorno automático a JSX.

**En desarrollo.** ECS3D es experimental. Las funciones y la compatibilidad pueden cambiar. Utiliza una copia del proyecto.

µGulp · **Instalar o actualizar ECS3D** (`setup`) · **Abrir la demo en EffectCraft** (`openDemo`)

El panel 4 calcula convergencia, contraste RGB y brillo en una pasada. Permite elegir límites de profundidad, motivo y ventana flotante. Analiza cada plano por separado.

[Demo ajustada automáticamente · CHD-Auto.ecproj](examples/CHD/CHD-Auto.ecproj)

Edita los 72 fotogramas clave en CHD Anaglyph → ECS3D Controls → Effects. Usa el panel para saltar entre ajustes.

[CHD.ecproj](examples/CHD/CHD.ecproj) · Abre el proyecto. Ajusta Right en CHD Stereo y comprueba el resultado en CHD Overlay 50% / CHD Anaglyph. Mantén ambos MP4 junto al proyecto. El panel muestra el progreso y el tiempo restante estimado. Puedes cancelar antes de guardar las claves. Cada medición empareja puntos, descarta valores atípicos y optimiza la geometría mediante evolución antes de crear los fotogramas clave.

### Edición de vídeo estereoscópico en EffectCraft

[Manual en alemán](docs/manual/de-DE.src.docx) · [Historial de versiones](RELEASES.json)

ECS3D es la nueva versión de **AES3D** para EffectCraft. Los scripts originales de Adobe After Effects se utilizaron en la posproducción estereoscópica de *Bunker of the Dead*. El par estéreo CHD incluido corresponde a una escena de la película.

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

### Tareas del proyecto

Ejecuta `npm install` con microGulp junto a ECS3D. En PowerShell, `npx gulp manual` abre Word, `releases` muestra cambios y `check` verifica versiones, sintaxis Python y documento Word. Selecciona el intérprete con `ECS3D_PYTHON`. Sin argumentos, `preview` muestra ayuda.

```powershell
$env:ECS3D_ARGS = '["examples/CHD/left.mp4","examples/CHD/right.mp4","test.mp4","--mode","tb"]'
npx gulp preview
```

Revisa con `gitStatus`. `gitCommit` confirma todo con el mensaje opcional `ECS3D_COMMIT`. `gitPush` configura origin si hace falta, integra main remoto y envía sin forzar. Resuelve conflictos, confirma y repite.

**La réplica NAS elimina archivos y carpetas obsoletos.** Incluye Git y omite cachés e imágenes de prueba. Para otro destino, asigna una carpeta exclusiva ECS3D a `MU_NAS_BACKUP`.

`npx gulp backup:nas` → `\\192.168.0.197\nas16tb\Projects\ECS3D`

<a id="fr"></a>

## Français

La recherche de correspondances, l’alignement évolutif et la correction colorimétrique utilisent Rust/WASM avec repli automatique sur JSX.

**En développement.** ECS3D est expérimental. Les fonctions et la compatibilité peuvent évoluer. Testez sur une copie du projet.

µGulp · **Installer ou mettre à jour ECS3D** (`setup`) · **Ouvrir la démo dans EffectCraft** (`openDemo`)

Le panneau 4 calcule la convergence, le contraste RVB et la luminosité en une passe. Réglez la profondeur, le sujet et la fenêtre flottante pour chaque plan.

[Démo avec alignement automatique · CHD-Auto.ecproj](examples/CHD/CHD-Auto.ecproj)

Modifiez les 72 images clés dans CHD Anaglyph → ECS3D Controls → Effects. Le panneau permet de passer d’un réglage à l’autre.

[CHD.ecproj](examples/CHD/CHD.ecproj) · Ouvrez le projet. Ajustez Right dans CHD Stereo et vérifiez le résultat dans CHD Overlay 50% / CHD Anaglyph. Gardez les deux MP4 avec le projet. Le panneau affiche la progression et le temps restant estimé. Vous pouvez annuler avant l’écriture des clés. Chaque mesure associe les points, écarte les valeurs aberrantes et optimise la géométrie par évolution avant de créer les images clés.

### Montage vidéo stéréoscopique dans EffectCraft

[Manuel allemand](docs/manual/de-DE.src.docx) · [Historique des versions](RELEASES.json)

ECS3D est la nouvelle version d’**AES3D** pour EffectCraft. Les scripts originaux pour Adobe After Effects ont servi à la postproduction stéréoscopique de *Bunker of the Dead*. Le couple stéréo CHD fourni est extrait d’une scène du film.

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

### Tâches du projet

Lancez `npm install` avec microGulp à côté d’ECS3D. Dans PowerShell, `npx gulp manual` ouvre Word, `releases` affiche les changements et `check` vérifie les versions, la syntaxe Python et le document Word. Choisissez l’interpréteur via `ECS3D_PYTHON`. Sans arguments, `preview` affiche l’aide.

```powershell
$env:ECS3D_ARGS = '["examples/CHD/left.mp4","examples/CHD/right.mp4","test.mp4","--mode","tb"]'
npx gulp preview
```

Vérifiez avec `gitStatus`. `gitCommit` valide tout avec le message facultatif `ECS3D_COMMIT`. `gitPush` configure origin au besoin, fusionne main distant et envoie sans forcer. Résolvez les conflits, validez et réessayez.

**Le miroir NAS supprime les fichiers et dossiers obsolètes.** Il inclut Git et exclut les caches et images de test. Pour changer de destination, indiquez un dossier ECS3D dédié dans `MU_NAS_BACKUP`.

`npx gulp backup:nas` → `\\192.168.0.197\nas16tb\Projects\ECS3D`

<a id="ja"></a>

## 日本語

対応点探索、進化的な位置合わせ、色合わせを Rust/WASM で実行し、必要に応じて JSX に自動で切り替えます。

**開発中です。** ECS3D は試験版です。機能や互換性が変わる場合があります。プロジェクトのコピーでお試しください。

µGulp · **ECS3D をセットアップまたは更新** (`setup`) · **EffectCraft でデモを開く** (`openDemo`)

パネル4では輻輳、RGBコントラスト、明るさを一括調整できます。奥行き範囲、被写体、フローティングウィンドウを指定し、カットごとに解析してください。

[自動調整済みデモ · CHD-Auto.ecproj](examples/CHD/CHD-Auto.ecproj)

CHD Anaglyph → ECS3D Controls → Effects で72個のキーフレームを編集できます。パネルで前後の調整点に移動できます。

[CHD.ecproj](examples/CHD/CHD.ecproj) · サンプルを開き、CHD Stereo の Right を調整して CHD Overlay 50% / CHD Anaglyph で確認します。両方の MP4 をプロジェクトと同じフォルダーに置きます。 進捗と残り時間の目安を表示します。キーの書き込み前に中止できます。各時点で対応点を検出し、外れ値を除いて進化的に位置合わせを最適化し、キーフレームを書き込みます。

### EffectCraft の立体映像編集

[ドイツ語マニュアル](docs/manual/de-DE.src.docx) · [更新履歴](RELEASES.json)

ECS3D は **AES3D** を EffectCraft 向けに刷新したプラグインです。元の Adobe After Effects 用スクリプトは、映画『Bunker of the Dead』の立体映像のポストプロダクションで使われました。付属の CHD 左右映像は、この映画のワンシーンです。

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

### プロジェクト作業

隣に microGulp を置き `npm install` を実行します。PowerShell の `npx gulp manual` は Word、`releases` は履歴を開き、`check` は版、Python 構文、Word 文書を確認します。`ECS3D_PYTHON` で実行環境を選択します。`preview` は引数なしでヘルプを表示します。

```powershell
$env:ECS3D_ARGS = '["examples/CHD/left.mp4","examples/CHD/right.mp4","test.mp4","--mode","tb"]'
npx gulp preview
```

`gitStatus` で確認し `gitCommit` で全変更を記録します。メッセージは `ECS3D_COMMIT` で指定できます。`gitPush` は必要なら origin を設定し、リモート main を統合して通常のプッシュを行います。競合は解決してコミット後に再試行します。

**NAS ミラーは不要なファイルとフォルダーを削除します。** Git 履歴を含み、キャッシュとテスト画像を除きます。別の専用 ECS3D フォルダーは `MU_NAS_BACKUP` で指定します。

`npx gulp backup:nas` → `\\192.168.0.197\nas16tb\Projects\ECS3D`

<a id="ko"></a>

## 한국어

대응점 검색, 진화 알고리즘 정렬, 색상 일치를 Rust/WASM으로 처리하며 필요하면 JSX로 자동 전환합니다.

**개발 중입니다.** ECS3D는 실험 버전입니다. 기능과 호환성이 변경될 수 있으므로 프로젝트 복사본으로 테스트하세요.

µGulp · **ECS3D 설치 또는 업데이트** (`setup`) · **EffectCraft에서 데모 열기** (`openDemo`)

패널 4는 수렴, RGB 대비와 밝기를 함께 계산합니다. 깊이 범위, 피사체와 플로팅 윈도우를 설정하고 장면별로 분석하세요.

[자동 정렬된 데모 · CHD-Auto.ecproj](examples/CHD/CHD-Auto.ecproj)

CHD Anaglyph → ECS3D Controls → Effects에서 키프레임 72개를 편집할 수 있습니다. 패널에서 이전 또는 다음 조정 지점으로 이동하세요.

[CHD.ecproj](examples/CHD/CHD.ecproj) · 예제를 열고 CHD Stereo의 Right를 조정한 뒤 CHD Overlay 50% / CHD Anaglyph에서 확인합니다. 두 MP4를 프로젝트와 같은 폴더에 둡니다. 진행률과 예상 남은 시간이 표시됩니다. 키를 기록하기 전에 취소할 수 있습니다. 각 시점에서 대응점을 찾고 이상치를 제거한 뒤 진화 알고리즘으로 정렬을 최적화하고 키프레임을 기록합니다.

### EffectCraft 입체 영상 편집

[독일어 설명서](docs/manual/de-DE.src.docx) · [버전 기록](RELEASES.json)

ECS3D는 **AES3D** 를 EffectCraft용으로 새롭게 개발한 플러그인입니다. 원래의 Adobe After Effects 스크립트는 영화 《Bunker of the Dead》의 입체 영상 후반 작업에 사용되었습니다. 함께 제공하는 CHD 좌우 영상은 이 영화의 한 장면입니다.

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

### 프로젝트 작업

옆 폴더에 microGulp를 두고 `npm install`을 실행합니다. PowerShell에서 `npx gulp manual`은 Word를 열고 `releases`는 기록을 표시하며 `check`는 버전, Python 구문과 Word 문서를 검사합니다. `ECS3D_PYTHON`으로 인터프리터를 지정합니다. 인수 없는 `preview`는 도움말을 표시합니다.

```powershell
$env:ECS3D_ARGS = '["examples/CHD/left.mp4","examples/CHD/right.mp4","test.mp4","--mode","tb"]'
npx gulp preview
```

`gitStatus`로 확인하고 `gitCommit`으로 모두 커밋합니다. 메시지는 `ECS3D_COMMIT`으로 지정합니다. `gitPush`는 필요하면 origin을 설정하고 원격 main을 병합한 뒤 일반 푸시합니다. 충돌을 해결하고 커밋한 뒤 재시도하세요.

**NAS 미러는 오래된 파일과 폴더를 삭제합니다.** Git 기록을 포함하고 캐시와 테스트 이미지는 제외합니다. 별도 ECS3D 폴더는 `MU_NAS_BACKUP`으로 지정합니다.

`npx gulp backup:nas` → `\\192.168.0.197\nas16tb\Projects\ECS3D`

<a id="ru"></a>

## Русский

Поиск соответствий, эволюционное выравнивание и согласование цвета выполняются в Rust/WASM с автоматическим переходом на JSX.

**В разработке.** ECS3D пока экспериментальный. Функции и совместимость могут измениться. Используйте копию проекта.

µGulp · **Установить или обновить ECS3D** (`setup`) · **Открыть демо в EffectCraft** (`openDemo`)

Панель 4 рассчитывает конвергенцию, контраст RGB и яркость за один проход. Выберите диапазон глубины, объект и плавающее окно. Анализируйте каждый план отдельно.

[Демо с автоматическим выравниванием · CHD-Auto.ecproj](examples/CHD/CHD-Auto.ecproj)

Откройте CHD Anaglyph → ECS3D Controls → Effects для редактирования 72 ключевых кадров. Переходите между точками настройки с помощью панели.

[CHD.ecproj](examples/CHD/CHD.ecproj) · Откройте проект. Настройте слой Right в CHD Stereo и проверьте результат в CHD Overlay 50% / CHD Anaglyph. Оба MP4 должны лежать рядом с проектом. Панель показывает ход работы и оценку оставшегося времени. До записи ключей анализ можно отменить. Для каждого момента панель находит пары точек, исключает выбросы и оптимизирует геометрию эволюционным алгоритмом перед записью ключей.

### Монтаж стереовидео в EffectCraft

[Руководство на немецком](docs/manual/de-DE.src.docx) · [История версий](RELEASES.json)

ECS3D — новая версия **AES3D** для EffectCraft. Исходные скрипты Adobe After Effects использовались при стереоскопической постобработке фильма «Bunker of the Dead». Входящая в проект стереопара CHD взята из сцены этого фильма.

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

### Задачи проекта

Разместите microGulp рядом и выполните `npm install`. В PowerShell `npx gulp manual` открывает Word, `releases` показывает историю, `check` проверяет версии, синтаксис Python и документ Word. Интерпретатор задаёт `ECS3D_PYTHON`. Без аргументов `preview` выводит справку.

```powershell
$env:ECS3D_ARGS = '["examples/CHD/left.mp4","examples/CHD/right.mp4","test.mp4","--mode","tb"]'
npx gulp preview
```

`gitStatus` показывает изменения. `gitCommit` фиксирует всё с необязательным сообщением `ECS3D_COMMIT`. `gitPush` при необходимости настраивает origin, объединяет удалённую main и отправляет без принуждения. Разрешите конфликты, зафиксируйте и повторите.

**Зеркало NAS удаляет устаревшие файлы и папки.** История Git сохраняется, кеши и тестовые изображения исключаются. Другую выделенную папку ECS3D задаёт `MU_NAS_BACKUP`.

`npx gulp backup:nas` → `\\192.168.0.197\nas16tb\Projects\ECS3D`

<a id="zh"></a>

## 简体中文

对应点搜索、进化式对齐和颜色匹配由 Rust/WASM 执行，必要时自动切换到 JSX。

**开发中。** ECS3D 仍处于实验阶段，功能和兼容性可能发生变化。请使用项目副本测试。

µGulp · **安装或更新 ECS3D** (`setup`) · **在 EffectCraft 中打开演示** (`openDemo`)

面板 4 可同时计算会聚、RGB 对比度和亮度。可设置深度范围、主体和浮动窗口。请逐个镜头分析。

[自动校准演示 · CHD-Auto.ecproj](examples/CHD/CHD-Auto.ecproj)

在 CHD Anaglyph → ECS3D Controls → Effects 中编辑 72 个关键帧。通过面板可跳转到上一个或下一个调整点。

[CHD.ecproj](examples/CHD/CHD.ecproj) · 打开示例，在 CHD Stereo 中调整 Right 图层，在 CHD Overlay 50% / CHD Anaglyph 中检查结果。两个 MP4 文件须与项目放在同一目录。 面板显示进度和预计剩余时间。写入关键帧前可以取消。每个采样点都会匹配特征点、剔除异常值并通过进化算法优化几何校正，然后写入关键帧。

### EffectCraft 立体视频编辑

[德语手册](docs/manual/de-DE.src.docx) · [版本历史](RELEASES.json)

ECS3D 是 **AES3D** 面向 EffectCraft 的全新版本。原版 Adobe After Effects 脚本曾用于电影《Bunker of the Dead》的立体影像后期制作。随附的 CHD 左右眼视频取自该片的一个场景。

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

### 项目任务

将 microGulp 放在同级目录并运行 `npm install`。在 PowerShell 中，`npx gulp manual` 打开 Word，`releases` 显示历史，`check` 检查版本、Python 语法和 Word 文档。用 `ECS3D_PYTHON` 指定解释器。`preview` 无参数时显示帮助。

```powershell
$env:ECS3D_ARGS = '["examples/CHD/left.mp4","examples/CHD/right.mp4","test.mp4","--mode","tb"]'
npx gulp preview
```

`gitStatus` 查看更改，`gitCommit` 提交全部更改，可用 `ECS3D_COMMIT` 指定说明。`gitPush` 按需设置 origin，合并远程 main 后正常推送。如有冲突，请解决并提交后重试。

**NAS 镜像会删除过时的文件和目录。** 包含 Git 历史，排除缓存和测试图像。可用 `MU_NAS_BACKUP` 指定其他专用 ECS3D 目录。

`npx gulp backup:nas` → `\\192.168.0.197\nas16tb\Projects\ECS3D`
