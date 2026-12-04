# ECS3D für EffectCraft

<a href="https://microgulp.dev/"><img src="docs/microgulp-ready.png" width="160" alt="µGulp ready"></a>

[Deutsches Handbuch](docs/manual/de-DE.src.docx) · [Versionshistorie](RELEASES.json)

Für µGulp einmal `npm install` ausführen. Die lokale API liegt im Nachbarprojekt microGulp.
`npx gulp manual` öffnet Word unter Windows, `releases` zeigt die Historie und `check` prüft Versionsgleichheit, Python-Syntax und den Zugriff auf den Word-Dokumentteil.
`preview` zeigt ohne Argumente die CLI-Hilfe. Beispiel für PowerShell:

```powershell
$env:ECS3D_ARGS = '["links.mp4","rechts.mp4","test.mp4","--mode","tb"]'
npx gulp preview
```

Bei Bedarf den Interpreter über ECS3D_PYTHON auswählen.

## NAS-Sicherung

Der Task backup:nas (Standardziel \\192.168.0.197\nas16tb\Projects\ECS3D) ersetzt die NAS-Kopie einschließlich Git-Historie und löscht veraltete Dateien und Ordner. Das Ziel (optional MU_NAS_BACKUP) muss ECS3D heißen. Caches und Testbilder werden ausgespart.

## Git in µGulp

1. `gitStatus` zeigt die Änderungen einschließlich neuer Dateien.
2. `gitCommit` übernimmt alle Änderungen im Projekt. Optional bestimmt die Umgebungsvariable `ECS3D_COMMIT` den Commit-Text.
3. `gitPush` richtet bei Bedarf origin für mamekudz/ECS3D ein, integriert einen vorhandenen main-Branch und pusht ohne Force. Bei Konflikten die Dateien prüfen, Konflikte auflösen, committen und erneut pushen.

Offline-Prototyp für zwei synchronisierte SDR-Videos mit konstanter Bildrate. Python 3.11 oder neuer installieren. In PowerShell im Projektordner ausführen:

```powershell
python -m pip install -r requirements.txt
python ecs3d.py links.mp4 rechts.mp4 stereo.mp4 --mode sbs-half --color
```

In EffectCraft ein Projekt öffnen und über File → Scripts → Run Script File die erzeugte stereo.jsx ausführen. Falls der Import scheitert, stereo.mp4 manuell importieren.

Links ist die Referenz und steht zuerst bzw. oben. sbs und tb erhalten die Einzelauflösung, sbs-half und tb-half die Eingangsabmessungen. rows und columns verschachteln abwechselnd Zeilen bzw. Spalten, beginnend links. anaglyph verwendet Rot links und Cyan rechts. Für verschachtelte Ausgabe pixelgenau wiedergeben.

Ohne Zeitvorgabe gilt eine gemeinsame Lösung aus bis zu neun Bildern. Mit `--auto` alle fünf Sekunden analysieren, mit `--auto 2` alle zwei Sekunden. Anfang und Ende sind eingeschlossen. Alternativ `--points 0,4.5,6,12` für individuelle Zeiten. Vor dem ersten und nach dem letzten Punkt gilt der jeweilige Randwert. Schnitte separat bearbeiten. Jeder Zeitpunkt braucht ausreichend SIFT-Paare. Bei unzuverlässiger Messung stoppt die Analyse. Geometrie und optionale Farbwerte werden linear interpoliert. Mit --dx 12 verschiebt man rechts zusätzlich zwölf Pixel nach rechts.

Experimenteller Effekt für das rechte Auge. Mit Rust und installiertem Target wasm32-unknown-unknown über `gulp plugin` bauen. ECS3D.wasm in EffectCraft als Effekt laden. ECS3D Align auf die unveränderte rechte Originalebene anwenden, diese auswählen und die erzeugte Datei stereo.keys.jsx ausführen. Eine frische Effektinstanz und ungetrimmtes Material bei Originalgeschwindigkeit verwenden. Das Skript setzt Schlüssel ab Ebenenbeginn. Vorhandene Schlüssel können überschrieben werden. Build und Import sind ungeprüft. Die Punktanalyse läuft derzeit im Python-Prototyp.

Die Ausgabe endet mit dem kürzeren Clip. MPEG-4-Vorschau ohne Ton, 8 Bit, mögliche schwarze Ränder und Farbverluste bei verschachtelter Ausgabe. Keine Objektivkorrektur. Abhängigkeiten unterliegen eigenen Lizenzen.


## Interaktives Panel

ECS3D.jsx über File → Scripts → Install Script UI Panel installieren und unter Window öffnen. Auf der rechten Originalebene muss ECS3D Align liegen. Verwende synchrones Material mit gleicher Bildrate ohne Zeitdehnung. Das Panel ist experimentell.

1. In der Timeline den Arbeitsbereich setzen. Das Panel liest ihn beim Anwenden erneut. Alternativ eigene Grenzen in Kompositionssekunden eingeben oder den gesamten verfügbaren Bereich wählen. Das Ende ist exklusiv.
2. Abspielkopf positionieren und Werte lesen. Die Regler stehen mittig auf den eingelesenen Werten. Für größere Änderungen eine Zahl eingeben. Nach einem Wechsel der Zeit oder Ebene erneut lesen.
3. Nur die gewünschten Parameter markieren und den Justagepunkt setzen. Die Regler ändern zunächst die Eingabefelder. Erst der Knopf schreibt Schlüssel. Bei Einzelbildkorrektur bleiben beide Nachbarbilder erhalten.
4. Für automatische Werte die erzeugte .ecs3d.json laden. Vorhandene Schlüssel bleiben standardmäßig geschützt. Ersetzen löscht die Schlüssel der markierten Parameter innerhalb der Auswahl und übernimmt die Analyse. Manuelle Justagepunkte können am Abspielkopf gezielt überschrieben werden.
5. Randstützpunkte sichern die Werte außerhalb der Auswahl bildgenau. Nur lineare Kurven ohne Expressions werden unterstützt. Eine Änderung lässt sich als Gruppe rückgängig machen.

Die Bildanalyse läuft noch separat. Beispiel für Sekunde 10 bis vor Sekunde 20 der Quelldateien mit zwei Sekunden Abstand und Farbanalyse:

python ecs3d.py links.mp4 rechts.mp4 ausschnitt.mp4 --range 10 20 --auto 2 --color

Im Bereichsmodus dient der MP4-Name als Basis für die JSON- und JSX-Dateien. Es entsteht kein Video. Die Wahl im Panel begrenzt die Übernahme bereits berechneter Daten.
