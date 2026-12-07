# ECS3D

Stapelverarbeitung im Panel und über µGulp gemeinsam pflegen. Beide verwenden createQuickJob. Im Panel werden Paare im offenen Projekt verarbeitet, optionale Projektkopien enthalten alle bisherigen Kompositionen. Für getrennte Projekte die JSON-Warteschlange über batchStereo ausführen. Die Option steady aktiviert gemeinsames Tracking. Der Panel-Export benötigt die EffectCraft-Schreibfreigabe und für MP4 eine leere Renderliste. Die Freigabe entscheidet der Benutzer. Ordnersuche ordnet nur eindeutige Seitenkennungen zu.

Der Einstieg im Panel ist „Automatisch bearbeiten …“. Der Assistent verwendet die Quellen des geöffneten Paars oder zwei neu gewählte Videos und erstellt eine eigene Komposition über die gemeinsame Dauer. Die Reihenfolge links/rechts legt der Benutzer fest. Bei deaktivierter Synchronisation übernimmt der Assistent den vorhandenen Versatz. Neu gewählte Dateien beginnen dann gleichzeitig. Die Objektivstärke wird je Auge vor der Justage angewendet. Gemeinsames Tracking folgt auf die Justage. Nach Erfolg immer die fertige Rot/Cyan-Komposition öffnen, auch nach Tracking und Breitbildausgabe. Die Kompaktansicht merkt sich ihre Einstellung und lässt den Assistenten zugänglich.

Aktueller Stand und nächste Schritte siehe [Weiterentwicklung](#weiterentwicklung). Die fachlichen Details und Messverfahren stehen im Arbeitsplan vom 04.12.2026.

examples/CHD/CHD.ecproj mit EffectCraft 0.24.1 erstellt. CHD Stereo enthält Left und Right als getrennte Ebenen. CHD Overlay 50% verwendet dieselbe Komposition zweimal versetzt. Korrekturen an Right in CHD Stereo durchführen. Beide Ansichten funktionieren ohne Zusatzplugin. Nach erneutem Speichern die Medienpfade auf left.mp4 und right.mp4 relativ zur Projektdatei prüfen, da der Host absolute Pfade schreibt. Beide Kompositionen aus verschobenem Ordner bei Frame 0, 240 und 481 per CLI getestet.

Neben dem asynchronen SANY-Beispiel gibt es das CHD-Stereopaar unter examples/CHD (left.mp4, right.mp4). Quelle: AES3D S3D Resources/templates/{{template}}_CHD_l.mov und _r.mov. Beide Augen mit Lanczos auf 1448 × 540 verkleinert, H.264 CRF 24, preset slow, 482 Bilder bei 24 fps. Für Messungen in Originalauflösung die externen MOV-Dateien verwenden.

µGulp verwendet project.title und project.logo aus microgulp.config.json. README und µGulp verwenden docs/s3d_logo.png, einen transparenten Export (902 × 1021 Pixel) aus der Illustrator-Vorlage. Das historische 19 × 21 Pixel große Panel-Icon eignet sich nur für kleine Schaltflächen. Tasknamen über µDisplayName und i18xRegister pflegen.

Der Task backup:nas (Standardziel \\192.168.0.197\nas16tb\Projects\ECS3D) ersetzt die NAS-Kopie einschließlich Git-Historie und löscht veraltete Dateien und Ordner. Das Ziel (optional MU_NAS_BACKUP) muss ECS3D heißen. Caches und Testbilder werden ausgespart.

Logoquelle: `Z:\Projects\AE S3D\drafts\sd script logo.ai`.

Git über die lokale µGulp-Gruppe Git unter dem Windows-Benutzer ausführen. Reihenfolge gitStatus, gitCommit, gitPush. Remote main vor dem Push integrieren, auch bei unabhängiger erster Historie. Konflikte manuell prüfen. Kein Force-Push. Die Codex-Umgebung schützt .git vor Schreibzugriffen.

Auf Deutsch kommunizieren. Vor Änderungen README, RELEASES.json und die betroffenen Quellen lesen. Manuelle Änderungen erhalten. Änderungen über den tatsächlichen Einstieg prüfen und offene Tests nennen.

## Ziel und Stand

Verbindlicher Zielablauf wie bei Bunker of the Dead. Bildkorrespondenzen und zeitliche Justagepunkte unterscheiden. Im integrierten Werkzeug beide Augen direkt analysieren, Punktpaare prüfen, Parameter optimieren und editierbare Host-Keyframes setzen. Kein manuell gestartetes Grabberprogramm und kein manueller Datentransfer. Zeitpunkte von Hand oder automatisch, Richtwert fünf Sekunden. Bei hohem Restfehler zusätzliche Punkte, bei ruhigem Verlauf größere Abstände. Manuelle Punkte schützen, Schnitte trennen, unsichere Messungen markieren. Zwischen Punkten Parameter interpolieren. Renderaufrufe können in beliebiger Reihenfolge erfolgen. Analyse daher unabhängig vom Rendern planen.

Zwischenstand: Python unterstützt manuelle Zeiten und festes Raster. align.rs ist der ungeprüfte Renderteil für rechts. Die adaptive Zeitwahl fehlt. Installierter CLI-Host meldet API 2 und WASM. Im Skripttest war layer.sampleImage undefiniert und system.callSystem gesperrt. Host-Erweiterung mit direktem Zugriff auf Framepaare und Projektänderungen prüfen.

EffectCraft-Werkzeuge für stereoskopisches Material. Historische Referenz unter C:/Projects/adobe_scripts/AE S3D nur lesen. Vor Portierungen die jeweiligen JSX-Module und deren Parameter, Vorzeichen, Einheiten und Reihenfolge vergleichen. Keine alte DLL übernehmen. Abhängigkeiten und Lizenzbedingungen vor Auslieferung dokumentieren.

ecs3d.py ist ein Offline-Prototyp. OpenCV-SIFT und SciPy Differential Evolution ersetzen Teile des alten Ablaufs. Der JSX-Import verwendet ein gerendertes Video. Host-Kompatibilität noch prüfen. Horizontale Tiefenparallaxe bewahren, Konvergenz getrennt einstellen. Links ist die Referenz. Synchronität, Augenreihenfolge und vertikalen Restfehler an mehreren Zeitpunkten prüfen.

Ziel ist ein Panel mit editierbaren Parametern, Originalspuren, Vorschau, Synchronisation, Floating Window und Ausgabevorlagen. Analyse einmal pro Einstellung ausführen. Für das Rendering Rust/WASM prüfen. Vor Festlegung Host-ABI, Zugriff auf beide Augen, Farbtiefe und Kopierkosten messen. Bei 1080p und 4K Durchsatz und Bildqualität mit nativer Verarbeitung vergleichen.

## Versionen und µGulp

RELEASES.json im Projektstamm ist die führende Historie. Exakte Großschreibung. JSON-Array, neueste Version zuerst. main, minor und revision sind Zahlen, date im Format YYYY-MM-DD HH:mm, beta boolesch, info eine Liste kurzer englischer Anwendertexte. Die laufende Entwicklung oben zusammenfassen, veröffentlichte Einträge erhalten. Versionswechsel mit package.json synchronisieren. Keine erfundenen Commit-IDs oder Veröffentlichungen. Erst nach Freigabe veröffentlichen. Release-Anzeige über gulp releases als aufgeklappt lesbare µGulp-Historie mit deaktiviertem AutoClose pflegen.

## Syntax, Formatierung und Benennung

Bezeichner, Kommentare, JSDoc und Build-Konfiguration in amerikanischem Englisch schreiben. Die EditorConfig und der Formatter des Projekts haben Vorrang. In bestehenden Dateien Einrückung, Anführungszeichen, Kodierung und Zeilenenden beibehalten. Für neue JS-Dateien ohne lokale Vorlage den Stil der µJS2CS-Beispiele verwenden: vier Leerzeichen, Semikolon am Anweisungsende und öffnende geschweifte Klammer auf der Deklarations- oder Kontrollzeile.

| Element | Schreibweise | Beispiel |
| --- | --- | --- |
| Klassen, öffentliche Funktionen und Prototypmethoden | PascalCase | `Ship`, `UpdatePosition` |
| Interne Hilfsfunktionen | _PascalCase | `_ReadSprite` |
| Parameter | _lowerCamelCase | `_frameIndex` |
| Lokale Variablen | lowerCamelCase | `frameIndex` |
| Benannte Konstanten | UPPER_SNAKE_CASE | `SHIP_VIEW_COUNT` |

Öffentliche Schlüssel, Modellfelder und API-Verträge erhalten. Beim Destructuring eines Parameters kann ein Alias den Namen im Code anpassen, etwa `{ frameIndex: _frameIndex }`. Im JSDoc die tatsächlichen Parameternamen verwenden.

Neue Build-Module verwenden ESM mit `import` und `export`. JSX auf Host-Kompatibilität prüfen.

Für ECS3D sind die Beispiele oben reine Stilbeispiele. Python nach PEP 8 mit snake_case, Rust nach rustfmt. Generierte Dateien über ihre Quellen ändern.

## i18x

en-US als Quelle und Rückfall. Zielsprachen de-DE, es-ES, fr-FR, ja-JP, ko-KR, ru-RU und zh-CN. Hostsprache berücksichtigen, manuelle Wahl bevorzugen. UI, Tooltips, Meldungen und Tasktexte als vollständige englische Literale mit stabilem Kontext erfassen, etwa 'Open <file/><context="manual action"/>'. Platzhalter separat befüllen. Technische IDs und Pfade stabil halten. Auch die bisherigen deutschen CLI-Meldungen bei der UI-Portierung erfassen.

InstallStringExtensions initialisieren. .i18xRegister() für später verwendete Texte, .i18xTrans() bei Anzeige. Taskkataloge unter i18x/gulp/<locale>.json. Bestehende Übersetzungen nutzen. Kataloge und weitere Handbuchsprachen auf Übersetzungsauftrag oder zum beauftragten Release aktualisieren.

## Dokumentation

docs/manual/de-DE.src.docx ist die manuell gepflegte deutsche Word-Quelle. Immer die aktuelle Datei weiterbearbeiten. Formatvorlagen, Bilder, Kopf- und Fußzeilen, Seitenfelder und manuelle Umbrüche erhalten. Bei Bedienänderungen Handbuch und README mitführen. Exporte getrennt ablegen. Geplante Funktionen deutlich kennzeichnen.



## Interaktion
ECS3D.jsx ist das zentrale Panel. Den nativen Timeline-Arbeitsbereich bei jeder Aktion neu lesen. Automatik nur auf Anforderung und für markierte Parameter anwenden. Manuelle Nachkorrektur per Regler, Zahlen und nativen Keys ermöglichen. Außerhalb der Auswahl bildgenau prüfen. Einzelbild und interpolierten Justagepunkt unterscheiden. ApplyAlignment wird auch in generierte Skripte übernommen. Die integrierte Neuanalyse nutzt SampleEye und FitStereo.

Panel per gulp installPanel in das Windows-Profil kopieren und über Window neu öffnen. Die CHD-Demo nutzt zwölf native Slider Controls, Corner Pin und Channel Mixer mit Expressions auf Right. Auch aus CHD Anaglyph und CHD Overlay 50% greift das Panel auf diese Ebene zu. Die Vorschau-Kompositionen sind zeitgleich und ungetrimmt. Die Live-Justage schreibt beim Ziehen und bei Zahleneingabe nur den geänderten Parameter als Key. Manuelle Bedienung benötigt keine Analyse. Nach Zeitwechsel Werte neu lesen. Der WASM-Effekt bleibt für andere Projekte ein separater Entwicklungspfad.

CHD Anaglyph ist die aktive Startkomposition. Shift Channels und Add kombinieren Rot links mit Grün und Blau rechts aus CHD Stereo. Alle drei Ansichten verwenden dieselben Quellclips.

Analyse im Panel: Zeitraster in Sekunden, Standard 5, Arbeitsbereich inklusive letztem sichtbaren Frame. Temporäre Textebene liest beide Originalaugen mit sampleImage vor Effekten in kleinen Blöcken. Grobes Raster (80 Spalten), normierte Patch-Korrelation, robuste vertikale Anpassung, optionale RGB-Korrektur. Konvergenz ab Panel 4 wahlweise automatisch oder manuell. Noch keine Schnittprüfung. StartStereoAnalysis verarbeitet die Messungen über app.scheduleTask in kleinen Blöcken. Das Panel zeigt Fortschritt, Phase und geschätzte Restzeit an. Abbrechen verwirft die laufende Messreihe vor der Schlüsselübernahme. Temporäre Textebenen nach jedem Block entfernen. Letzte Messreihe je rechter Ebene als ECS3D.analysis.v1 im Kommentar, native Keys im Projekt. Bestehende Keys standardmäßig schützen. Import externer JSON bleibt optional. CLI 0.24.1 am CHD-Projekt getestet.

Evolution im selben Analyseschritt nach der robusten Vorjustage und Ausreißerfilterung. Vorbild S3D Geometric_2.jsx: zehn Kandidaten, fünf Eltern, Mutation 50 %, Kopie und Mischung je 25 %, bis 500 Generationen oder mittlerer absoluter Höhenfehler ≤ 0,5 px. Eigene Anpassungen: deterministische Zufallsfolge, abnehmende Mutationsweite, inaktive und geschützte Werte als feste Randbedingungen. quality speichert pro Zeitpunkt pairs, medianPx, generations, beforePx und afterPx. Die Fehler beziehen sich auf die verwendeten Korrespondenzen.

µGulp: setup prüft EffectCraft, baut WASM, installiert und prüft Plugin und Panel. µAttention, µInstalledVersion und µAttentionWatch verwenden den Installationsnachweis ECS3D-install.json und Datei-Hashes. openDemo startet examples/CHD/CHD.ecproj. Panel 4 ist am Titel des Zeitbereichs erkennbar. Entwicklungshinweis in allen acht README-Sprachen bis zur Freigabe pflegen.

Panel 4: Tiefenberechnung nach Geometrie aus x rechts minus x links. Robuste Nah-/Fernwerte (5./95. Perzentil), Histogramm, Budgetwarnung und heuristische Randwarnung. Automatik, Vordergrund, Motiv (Prozent oder animierter Point Control ECS3D Focus auf Left), manuell. Zeitglättung separat für Konvergenz und Farbe. Floating Window optional über gegenläufige Linear Wipes. AES3D S3D Convergence.jsx nutzte Original FPD/NPD, maximale Konvergenz und Floating Window Deep Position. Neue Implementierung verwendet relative Bildbreiten. MatchColor schätzt robuste RGB-Steigungen und Offsets an korrespondierenden Punkten. Projektanalyse enthält depthOptions und quality.depth. Vorschau nach manuellen Änderungen visuell prüfen, Histogramm zeigt letzte Messung.
Historische test.aep, test3.aep und mehrere Templates referenzieren RE:Match Stereo. Ausbauidee: eigene lokale photometrische Korrektur mit dichtem Stereo-Matching, Verdeckungsprüfung, zeitlicher Stabilisierung, Masken und Diagnoseansicht. Noch offen. Für den Renderpfad Zugriff auf beide Bilder prüfen.

## Lokaler Stereoabgleich (experimentell)
Die bytegleichen libsift.dll in Autopano-SIFT-2.3 und AES3DAutoPano/panotest des historischen AE-S3D-Projekts gehören zur Punktfindung. Keine Übernahme der Binärdateien. Im lokalen historischen Baum wurde kein RE:Match-AEX gefunden.
µGulp setup baut und prüft zusätzlich ECS3DLocal.wasm aus local.rs und local.json. ECS3D Local Match als nativen Effekt auf eine verschachtelte vollständige SBS-Ebene legen (links Referenz, rechts Ziel, gleich breite Hälften). Bei CHD eine neue Komposition aus CHD Stereo erstellen. Für zeitliche Begrenzung die Effektebene über einer unveränderten Kopie trimmen.
Nach der globalen Justage sucht der Effekt pro Bild korrespondierende Blöcke in beiden Richtungen, verwirft unsichere Treffer und interpoliert lokale RGB-Korrekturen. Die horizontale Disparität steuert die Referenzabtastung. Die vertikale Abweichung kann optional lokal korrigiert werden. Detailübernahme ist optional und kann Doppelkonturen erzeugen. Region und weiche Kante begrenzen die Wirkung. View zur Ausgabe auf Result stellen. Keine zeitliche Stabilisierung oder Rekonstruktion verdeckter Flächen. Bedienung über Effect Controls. Praxistest mit Film und 4K-Messung offen.

Im Analyse-Tab ist „Lokalen Stereoabgleich anwenden“ standardmäßig aus. Bei neuer und gespeicherter Analyse erzeugt die Option direkt in der SBS-Komposition zeitlich begrenzte Einstellungsebenen für Lücken. Bestehende Bereiche behalten ihre Einstellungen. Der Effekt arbeitet beim Rendern. Die obige manuelle Einrichtung ist alternativ möglich. Das Panel zählt die Schlüssel der zwölf Hauptregler einschließlich Schutzpunkten. Nach jedem Schreiben prüft das Panel die Schlüsselzeit.

## Gemeinsame Stereo-Vorschau
µGulp setup baut und installiert auch ECS3DPreview.wasm aus preview.rs und preview.json. Eine wiederverwendete Komposition mit Kommentar ECS3D.preview.v1 verschachtelt die vollständige SBS-Quelle (Right rechts). Der Vorschau-Effekt schreibt die Ansicht in die linke Hälfte, die Komposition beschneidet auf Einzelaugenformat. Full wird für die Kontrolle eingepasst. Die Auswahl und Augenvertauschung sind Ansichtsparameter. Für zeilen- und spaltenweise Kontrolle volle Auflösung verwenden.
Die Analyse belässt die aktive Ansicht und setzt Kompositionsmarken an den tatsächlichen Schlüsselzeiten im Arbeitsbereich. Fremde Marken haben Vorrang. Marken sind Navigationshilfen. Bei verknüpften Projekten liegen die maßgeblichen Kurven auf ECS3D Controls. Nach externen Änderungen Marken im Analyse-Tab aktualisieren. Vor/Zurück liest die echten Schlüssel und aktualisiert Regler sowie Abspielkopf.
In CHD Anaglyph und CHD Overlay 50% schaltet das Panel direkt im aktiven Tab um. Eine zusätzliche Vorschau-Ebene wird für die ursprüngliche Ansicht ohne Augentausch deaktiviert. Die gewählte Darstellung wirkt auch beim Rendern dieser Komposition. Aus CHD Stereo öffnet sich weiterhin die gemeinsame Vorschau.
Geometrie und Farbe besitzen getrennte Wiederherstellungsbuttons. automaticCurves im Analysekommentar speichert je Parameter die tatsächlich berechneten Werte über mehrere Analysen hinweg. Geschützte Schlüssel behalten ihre Referenz. Ältere Projekte verwenden die zuletzt gespeicherte Analyse. Wiederherstellung interpoliert linear am Abspielkopf und nutzt den normalen Schreibpfad mit Auswahl, Bereich und Einzelbildoption.
openDemo öffnet examples/CHD/CHD-Auto.ecproj. Aus CHD.ecproj mit dem Panel über die gesamte Szene erzeugt, Intervall 5 s, Geometrie, automatische Konvergenz und Farbe, lokaler Zusatzabgleich aus. Sechs Messungen, zwölf Kurven, 72 Schlüssel. Beide Projekte teilen left.mp4 und right.mp4. Nach erneutem Speichern Medienpfade relativ setzen und aus separatem Verzeichnis testen. README in allen acht Sprachen verlinkt beide Fassungen.
µGulp-Gruppe Info (i18x, standardmäßig eingeklappt) enthält releases mit der Accordion-Anzeige von RELEASES.json. Das Handbuch gehört zur Dokumentation.

## Steuerung und Optimierung, Dezember 2026
Bei einer Analyse aus der Vorschau richtet das Panel ECS3D Controls als Null-Ebene ein. Bestehende lineare Schlüssel werden kopiert. Die zwölf Regler auf Right lesen diese Werte über Expressions. Die ursprünglichen Kurven dienen dort als Rückfallwerte. Alle weiteren Panelzugriffe einschließlich Schutzprüfung, Navigation und Wiederherstellung verwenden die Steuerung. Eine Vorschau besitzt die maßgebliche Steuerung pro Stereopaar. Namen von Komposition und Steuerung wegen der Expressions beibehalten. Bei alten Projekten mit der Schaltfläche für editierbare Keyframes einrichten. Floating Window bleibt auf den Augenebenen. Marker sind optional nutzbare Orientierungshilfen. Die Navigation ermittelt die Vereinigung aller zwölf nativen Kurven einschließlich Schutzpunkten. Die optionale Abspielkopfverfolgung liest alle 250 ms bei Framewechsel.
CHD-Auto enthält die Steuerung bereits. Gegenseitige Korrespondenzprüfung, optionales 120er Raster, Speicherung der Referenzkoordinaten und vertikalen Restfehler. beforePx misst nun den Ausgangszustand vor der Grobsuche, seedPx den Start der Evolution. Nur die akzeptierten Paare gehen in den Vergleich ein. Früherer Stand mit Standardraster 1,78 auf 1,61 px auf Trainingspunkten. Aktuelle Vergleichsmessung siehe unten.
Optionale Szenenprüfung vergleicht 10 × 8 Helligkeitswerte des linken Auges je Bild. Die Schwellwerte sind heuristisch. Bei erkanntem Schnitt werden beide angrenzenden Frames aufgenommen und die zeitliche Glättung neu begonnen. Starke Veränderungen ergänzen Zwischenpunkte. Bei ungeeignetem Bildmaterial kann die Analyse abbrechen.
Ausgabe-Komposition für gewählte Ansicht erstellen legt eine verknüpfte Renderkomposition mit festem Format an. Für SBS/TAB werden zwei zugeschnittene Augenkompositionen verwendet. Full bleibt pixelgenau, Half skaliert die jeweilige Achse. Anaglyph und Interlaced verwenden ECS3D Preview. Bei Frame 120 stimmten beide Full-Formate pixelgenau mit CHD Stereo überein. Der Export erfolgt über die Render Queue.
Gemeinsamer Beschnitt: CropStereo prüft die vier projizierten Kanten des rechten Auges auf jedem Frame des Bereichs. Ein konstanter zentrierter Zoom mit Filterreserve wird auf beiden SBS-Hälften separat in ECS3D Preview (Stereo crop) angewendet. Voraussetzung ist das übliche unskalierte SBS-Layout mit unverformtem linken Auge. Die Einstellungsebene ECS3D Stereo Crop erhält zeitliche Schutzpunkte. Nach Analyse und Wiederherstellung der Geometrie standardmäßig aktiv. Nach manuellen Änderungen über den Geometrie-Button neu berechnen. Die portable Demo enthält keinen vorinstallierten WASM-Effekt. Frühere CHD-Version 112,89 %, aktuelle zweistufige Demo 111,31 %, Bereichstest 5 bis 6 s mit 100 % unmittelbar davor und danach.

## Verbindlicher Entwicklungsstand und Arbeitsplan vom 04.12.2026

Dieser Abschnitt hat Vorrang vor älteren Planungs- und Zwischenständen. Priorität bleibt 1 → 2 → 3 → 5 → 4 → 6 → 7. Änderungen am Analyseverfahren immer auch an zurückgehaltenen Daten und gerenderten Bildern prüfen. Bestehende manuelle Eingriffe, Grenzen des Arbeitsbereichs, beide Originalspuren, native Editierbarkeit, Abbruch und Rückgängig berücksichtigen.

### 1. Interaktive Justage
- CHD-Auto öffnet CHD Anaglyph. Unter ECS3D Controls → Effects befinden sich zwölf native Kurven mit insgesamt 72 Schlüsseln. Die Steuerung gilt gemeinsam für alle Ansichten. Vor/zurück und erster/letzter Punkt lesen native Zeiten. Die optionale Abspielkopfverfolgung aktualisiert das Panel. Die Anzeige vergleicht Schlüssel mit automaticCurves und kennzeichnet Automatik, geänderte und zusätzliche Punkte. Das ist ein Wertevergleich. Ein zusätzlicher Punkt kann auch ein Schutzpunkt sein.
- Die Timeline erlaubt manuelle Kurvenbearbeitung. Die automatische Übernahme und das Schreiben prüfen lineare Interpolation. Offen sind verlustfreies Bearbeiten beliebiger Bézier-/Hold-Kurven, eindeutige Herkunft nach Verschieben von Schlüsseln und eine zuverlässige Desktopprüfung des automatischen Aufklappens.

### 2. Justagequalität und historischer Vergleich
- Historische Quellen unter C:\Projects\adobe_scripts\AE S3D. S3D Geometric.jsx enthält unterschiedliche Evolutionsprofile. S3D Geometric_2.jsx verteilt Korrespondenzen über FilterPoints4Evo auf ein 4×2-Raster mit begrenzter Zahl je Zelle. EvoData erzeugt AE-Punktregler und transformiert über toComp. SetUpEvoIndiFitnesses mittelt absolute vertikale Differenzen. Optimierte Größen sind Höhenversatz, Rotation, Skalierung und beide Perspektivwinkel. Horizontale Disparität bleibt für die Tiefe erhalten.
- Die zweite historische Variante initialisiert zehn Individuen bei null. Fünf bleiben erhalten. Wegen m=Anzahl−1 erzeugt die Schleife sechs Kinder aus den ersten vier Eltern. Mutationen haben feste Spannweiten 10/5/5/3/3. Ende bei Generation >500 oder Fehler <0,5. ECS3D verwendet robuste Voroptimierung, Ausreißerprüfung, reproduzierbare Evolution mit abnehmender Streuung und ein eigenes projektives Modell.
- Vergleich der Suchverfahren: historische Kopplungs- und Selektionsfunktionen aus Geometric_2 mit drei Zufallsfolgen (42–44), gleicher ECS3D-Projektion, Prozent-Skalierung und tan(Winkel) als Näherung für Perspektive. Auf den separaten Punkten ergaben sich 2,120–2,185 px. Das ist ein isolierter Suchvergleich. Original-AE-Projektion, symmetrische Transformation, historische DLL und vollständige AE-Pipeline müssen separat mit der alten Umgebung verglichen werden.
- ECS3D verwendet beidseitige Zuordnungsprüfung und parabolische Subpixelkorrektur. Standard ist die zweistufige Suche mit 80 und 160 Pixeln Breite. Das grobe Ergebnis dient als Startwert. Die feinere Stufe verwendet bei mindestens 25 Treffern jeden fünften für die Kontrolle. Optional wird die einfachere Geometrie bevorzugt, wenn ein komplexeres Modell die Kontrollwerte kaum verbessert. Bei dieser Option sind die internen Kontrollpunkte Teil der Modellauswahl.
- Punkte zeigt eine farbige räumliche Fehlerkarte sowie die Tiefenverteilung. Koordinaten lassen sich numerisch und über native Point Controls beider Augen ändern. Danach das Paar übernehmen und bei Bedarf nur diesen Justagepunkt mit den markierten Geometrieparametern neu optimieren. Die Kontrollwerte dokumentieren die ursprüngliche Analyse. Die neue Optimierung nutzt die gespeicherten Referenzen. ECS3D Lens richtet native Lens Distortion je Auge ein. Bei der Analyse wird die aktivierte Objektivkorrektur auf einer temporären Ebenenkopie isoliert. Die Kalibrierung erfolgt manuell.
- Offen sind automatische radiale Kalibrierung, eine räumlich gleichmäßigere Auswahl wie in AES3D, robustere Behandlung von Tiefensprüngen, Bearbeitung beliebiger neuer Referenzpaare und Messungen nach tatsächlicher Ausgabe inklusive Objektiv, Beschnitt und lokalen Effekten.

### Reproduzierbarer CHD-Vergleich
Mit Python, NumPy, Pillow und installierter EffectCraft-CLI aus dem Projektordner ausführen: python tools/check_alignment.py. Optional --cli und --project. Python dient hier dem separaten Entwicklungstest. Das Plugin läuft ohne Python.
Der Test rendert CHD.ecproj an den sechs Messzeiten und sucht unabhängig von den gespeicherten Punkten im Viertelbild und anschließend mit 19×19-Patches in Originalauflösung. Vorwärts-/Rückwärtsprüfung und Subpixelmaximum liefern 515 Paare. Er bewertet die gespeicherte Geometrie in Quellpixeln. Kein Ground Truth, keine Prüfung der Zwischenbilder, derselbe Clip wurde für die Variantenwahl verwendet. Die beiden letzten Zeitpunkte liegen nur ein Bild auseinander.

| Variante | Mittelwert px | Median px |
|---|---:|---:|
| Unkorrigiert | 1,826 | 0,876 |
| Frühere Demo 80 px | 2,036 | 1,235 |
| 80 px mit reservierten Kontrollpunkten | 2,152 | 1,385 |
| 80 → 160 px, aktuelle Demo | 1,719 | 0,732 |
| 80 → 160 px, konservative Modellwahl | 1,774 | 0,845 |

Das 95. Perzentil der Demo fällt von 7,915 auf 7,652 px. Einzelne Bildbereiche bleiben problematisch. Der frühere Wert 1,70 → 1,68 beschrieb nur die Evolution nach der Voroptimierung. Vor Änderungen weitere unabhängige Szenen und zurückgehaltene Zeitpunkte prüfen.

### 3. Zeitabhängige Analyse
Optional prüft ein 10×8-Raster jedes Bild des linken Auges. Erkannte Schnitte erhalten direkt benachbarte Schlüssel und unterbrechen die Glättung. Starke Änderungen verdichten das Raster. Pro Intervall wird einmal der Mittelpunkt gemessen und mit der linearen Prognose verglichen. Überschreitet der Fehler die Toleranz und verbessert die Messung ihn um mehr als 0,1 px, bleibt der Zwischenpunkt erhalten. interpolationChecks dokumentiert die Entscheidung. Optionale Geometrieglättung akzeptiert höchstens 0,25 px zusätzlichen mittleren Fehler. Farbe und Konvergenz besitzen eigene Zeitkonstanten. Offen sind rekursive Zwischenprüfung, zuverlässigere Erkennung von Blitzen, Überblendungen und Schnitten sowie Prüfung bereits vorhandener manueller Kurven bei der Interpolationsprognose.

### 4. Tiefe
Tiefenbudget, Grenzwarnung, Motivpunkt auf Left, automatischer Konvergenzmodus, grafisches Histogramm im Reiter Punkte und animiertes Floating Window sind vorhanden. Der Randtest schätzt mögliche Scheinfensterverletzungen anhand weniger Korrespondenzen. Offen bleiben präzise Konturprüfung, asymmetrische Fenster und Aktualisierung aller Tiefenmetriken nach beliebigen manuellen Kurvenänderungen.

### 5. Lokaler Abgleich
ECS3D Local Match nutzt bidirektionales Blockmatching und einen lokalen Lucas-Kanade-Schritt zur Subpixelverfeinerung. Flow density verkleinert den Gitterabstand von fünf auf drei oder zwei reduzierte Pixel. Local vertical alignment verschiebt ausschließlich vertikal, Protect unmatched highlights dämpft einseitige Spitzlichter. Beide standardmäßig null. Verdeckungen und Reflexionen werden heuristisch behandelt. Unter Farbe kann eine animierbare native Maske ECS3D Region auf der lokalen Einstellungsebene angelegt werden. Test mit begrenzter Diagnosemaske im CHD-Render erfolgreich. Original/Korrektur schaltet aktive Korrektureffekte projektweit um. Zustand steht im Kommentar der Stereokomposition und beeinflusst den Export.
Offen sind zeitlich stabiler Fluss mit Nachbarbildern, echte per-Pixel-Verdeckungs- und Reflexionsmodelle sowie robustere Behandlung von Objektgrenzen. Keine vom zuletzt gerenderten Frame abhängigen Filter verwenden. Scrubbing und paralleles Rendern müssen reproduzierbar bleiben.

### 6. Leistung
Rust/WASM übernimmt Bildtransformation, lokalen Abgleich und Vorschau. Globale Messung, Optimierung und Schlüsselschreiben laufen noch in ScriptUI. Optionaler Sitzungspuffer für bis zu 24 Bildraster. Bei Medienwechsel oder geänderter Quelle manuell leeren. Bei Zeitverzerrung oder aktiver Lens-Korrektur wird er umgangen. Adaptive Vorschau aktiviert den Hostmodus. Die tatsächliche Auflösung beim Ziehen bestimmt EffectCraft. Fortschritt, Abbruch und Restzeitschätzung für die Hauptanalyse vorhanden.
Software-Render auf diesem Rechner, 3 CHD-Bilder ab Sekunde 5, hochskaliert mit Balken auf 7680×2160 (3840×2160 je Auge), lokaler Effekt, PNG-Ausgabe: 16,07 s bzw. 0,187 Bilder/s. Enthält Render- und Ausgabekosten. Separater älterer synthetischer WASM-Test ohne Host: ca. 22–25 ms Rot/Cyan und 508–525 ms lokaler Abgleich. Native 4K-Aufnahmen, längere Sequenzen, Vergleich mit GPU, automatische Cache-Invalidierung, schnellere Pixelübergabe und Verlagerung der globalen Analyse nach Rust bleiben offen.

### 7. Oberfläche und Veröffentlichung
Kompaktansicht, Originalvergleich, gemeinsame Vorschau, sieben Ausgabeformate, gemeinsamer zentrierter Beschnitt und zusätzliche Ansichten CHD Original SBS und CHD Top-and-Bottom Full in derselben Demo. Full-Layouts wurden pixelgenau geprüft. Beschnitt gilt für das projektive Standardmodell. Freie Masken, Objektivverzeichnung und lokale Verschiebungen können zusätzlichen Rand erfordern. Ein frei verschiebbarer optimaler Ausschnitt steht noch aus.
Die eingebettete Sprachwahl unterstützt Auto und acht Sprachen für die zentralen statischen Bedienelemente. Englische Schlüssel mit Kontext, deutsche Zuordnung und lokaler ScriptUI-Adapter. Die vollständige Integration in die i18x-Quellverwaltung, dynamische Meldungen, Tooltips, WASM-Parameter und Übersetzungen des Handbuchs sind offen. Ebenso einzeln aufklappbare Gruppen, Desktop-Layoutprüfung und vollständige Abnahme aller Sprachvarianten.

### 8. Stapelverarbeitung mehrerer Stereopaare (geplant, 06.12.2026)

Ziel: Mehrere Aufnahmen in einem Durchlauf automatisch justieren und als fertige Videos ausgeben. Ein Auftrag entspricht einem Stereopaar. Bestehende Einzelanalyse, Vorschau, Korrekturen und EffectCraft-Renderfunktionen wiederverwenden.

- [ ] Dateien oder Ordner hinzufügen, auch getrennte Kameraverzeichnisse. Paare anhand von Namen, Zeit, Dauer, Ton und Bildinhalt vorschlagen. Abweichende Dateinummern zulassen. Fehlende, doppelte und mehrdeutige Zuordnungen anzeigen. Manuelle Zuordnung und Augentausch ermöglichen.
- [ ] Warteschlange mit Reihenfolge, Status, Vorschau und gemeinsamen Vorgaben. Pro Paar abweichende Einstellungen und gespeicherte Kameraprofile zulassen. Bereits entzerrte Aufnahmen kennzeichnen.
- [ ] Vorprüfung von Decoder, Halbbildfolge, Bildrate, Auflösung, Ton und verfügbarem Speicherplatz. Bei Bedarf progressive Arbeitskopien erzeugen.
- [ ] Synchronversatz am Anfang, in der Mitte und am Ende prüfen. Drift, widersprüchliche Ton-/Bildmessungen und unsichere Augenfolge zur Prüfung vorlegen. Eindeutige Aufträge unbeaufsichtigt fortsetzen.
- [ ] Szenenweise Geometrie, Farbe, Konvergenz und Beschnitt berechnen. Manuelle Sperren berücksichtigen. Analyse, editierbare Keyframes und Projekt je Auftrag speichern.
- [ ] Zielordner, Namensschema, Ausgabeformat, Auflösung, Codec, Qualität und Tonspur wählen. Mehrere Ausgaben je Paar ermöglichen, z. B. SBS-Master und Anaglyphenvorschau. Quellen schützen und Namenskollisionen vorab prüfen.
- [ ] Fortschritt je Datei und insgesamt, Restzeit, Pause, Abbruch, Wiederaufnahme und gezielte Wiederholung fehlgeschlagener Aufträge. Erst nach erfolgreicher Renderprüfung als fertig markieren.
- [ ] Abschlussbericht mit Ausgabepfaden, Synchronwerten, Restfehlern, Warnungen und anklickbaren Problemstellen. Lokale Warteschlangen, private Medien und Protokolle von Git und Veröffentlichung ausschließen.
- [ ] Bedienung in allen acht Sprachen, Handbuch und Tests. Abnahme mit mehreren unterschiedlichen Paaren, einem unklaren Paar, einem Renderfehler und einem unterbrochenen Lauf.

## Stand 0.2.0-beta · 04.12.2026

Bei jeder funktionalen Änderung RELEASES.json mitpflegen. Aktuellen Eintrag mit Datum, Version und Änderungen aktualisieren, veröffentlichte Historie erhalten. Paket und Modulversionen abgleichen. Alle acht i18x/gulp-Sprachdateien mit Kontext release info ergänzen. gulp check prüft Paketversion und Übersetzungen. Handbuch und diese Dokumentation fortschreiben.

Die globale Einzelbildanalyse läuft standardmäßig in analysis.rs (ECS3DAnalysis.wasm). Zwei temporäre Kompositionen liefern beide Quellen und übertragen das Ergebnis als prüfsummengesichertes Pixelpaket per sampleImage an ECS3D.jsx. Rust übernimmt Rasterbildung, bidirektionale Korrelation mit Subpixelverfeinerung, Ausreißerfilter, geometrische Optimierung einschließlich Evolution und Farbabgleich. JSX verwaltet Zeitverlauf, Konvergenz, Projektanalyse und native Kurven. Bei Zeitabbildung, aktiver Objektivkorrektur oder fehlgeschlagener Übertragung übernimmt JSX. quality[].engine dokumentiert das Verfahren pro Messung, fallback den Fehler. Abbruch zwischen Messungen möglich. Für den Vergleich die WASM-Option deaktivieren.

EffectCraft-CLI, CHD, Feinmodus ohne automatischen Beschnitt, sechs Messungen, 3000 Generationen, 72 Schlüssel auf zwölf Kurven, rund 32 Sekunden einschließlich CLI und Speichern. tools/check_alignment.py prüfte 515 unabhängige Paare. Höhenfehler in Quellpixeln (Mittel / Median / P95) vorab 1,826 / 0,876 / 7,915, WASM 1,757 / 0,751 / 7,585, bisherige JSX-Demo 1,719 / 0,732 / 7,652. Die Raster liefern unterschiedliche Ergebnisse. Genauigkeitsvergleich auf weiteren Szenen und 4K-Messung bleiben offen.

### Nachtrag zur Justagegenauigkeit · 04.12.2026

Die WASM-Feinanalyse verfeinert die Rastertreffer direkt im Quellbild. Normalisierte Korrelation auf 13 × 13 Stichproben innerhalb von 25 × 25 Pixeln, anschließend parabolische Subpixelinterpolation. Kontrastarme, schwache und am Suchrand liegende Treffer entfallen. Unter 25 verfeinerten Paaren bleibt das Rasterverfahren aktiv. Der horizontale Versatz bleibt als Disparität erhalten. Regressionstest in analysis.rs mit bekanntem Versatz und strukturlosem Bild (rustc --edition=2021 --test analysis.rs).

Aktueller CHD-Vergleich mit tools/check_alignment.py, 515 Paare an sechs Zeitpunkten, Fehler in Quellpixeln. Mittel / Median / P95 jetzt 1,700 / 0,741 / 7,832 gegenüber bisherigem WASM 1,757 / 0,751 / 7,585. Der Mittelwert verbessert sich, große Restfehler bleiben ein Schwerpunkt. Die CHD-Szene diente zur Variantenwahl. Weitere unabhängige Szenen sind erforderlich. CHD-Auto bleibt die dokumentierte JSX-Referenz. Zum Nachmessen CHD.ecproj neu analysieren und die gespeicherte Kopie mit --project prüfen.

Versuch mit Rasterabstand 2 statt 3 im Feindurchlauf von Grid::matches ergibt 1,693 / 0,712 / 7,506, benötigt aber rund 160 statt 30 Sekunden. Standard bleibt Abstand 3. Für einen späteren Präzisionsmodus zuerst die wiederholte Berechnung beim Auslesen des Ergebnisses untersuchen.
## Panel-Sprachen und Veröffentlichung

Die acht UTF-8-Kataloge unter i18x/panel enthalten englische Schlüssel mit Kontext. Neue ScriptUI-Quelltexte in byGerman in ECS3D.jsx zuordnen. Diese Zuordnung bleibt beim redaktionellen Ändern der deutschen Übersetzung stabil. Den generierten Block ausschließlich mit gulp panelLanguages aktualisieren. setup und installPanel erzeugen ihn vor der Installation. gulp check prüft Schlüssel, Übersetzungen, eingebetteten Stand und Release-Texte. Dynamische Meldungen, Tooltips und WASM-Parameter noch auf vollständige Abdeckung prüfen.

Die öffentliche README in allen Sprachen frei von internen Git-, Backup- und Netzwerkdetails halten. Social Preview mit beiden Original-Logos unter docs/social-preview.jpg. Das deutsche Word-Handbuch wird zunächst vom Autor überarbeitet. Übersetzungen erst nach Freigabe dieser Fassung.

## Offene Aufgaben

- [ ] Batch-Verarbeitung und automatische Videoausgabe gemäß Entwicklungsplan, Abschnitt 8, umsetzen.

Stand 05.12.2026, 0.2.0-beta. Diese Liste bei weiteren Änderungen fortschreiben. Bei Widersprüchen zu älteren Zwischenständen gelten die jüngsten Messungen und der aktuelle Quellcode.

### Videoimport und zeitliche Synchronisation vom 05.12.2026

- [x] Reiter Videos in ECS3D.jsx. Links und rechts separat importieren, gleiches Format und konstante Bildrate voraussetzen. Full-SBS mit nativen Reglern erstellen. Zeitlich vor der geometrischen Justage synchronisieren.
- [x] Quellframes ab 0. Versatz rechts minus links. Positive Werte überspringen rechts Frames, negative links. Bewegungssuche über zeitliche Helligkeitsänderungen auf 8 × 5 Feldern, bis zu 48 Übergänge nahe dem Abspielkopf, Suchradius 1 bis 240 Frames um die Vorgabe. Unsichere Treffer ablehnen. Erst auf Knopfdruck eine neue Komposition aus dem gemeinsamen Quellbereich erzeugen. Bei zwei Tonspuren links verwenden.
- [x] EffectCraft-CLI mit CHD geprüft. Nullversatz und künstliche Verschiebungen um ±3 Frames erkannt, Ebenenzeiten und gemeinsame Dauer geprüft. Unbewegte und mehrdeutige Signale, fehlende Überlappung und gebrochene Framewerte abgewiesen. README und Kataloge in acht Sprachen ergänzt.
- [ ] Panel über µGulp installPanel aktualisieren (Schreibzugriff auf das Benutzerprofil war gesperrt). Dateidialoge, Abbruch, Undo, Ton, Vorschau, Speichern und erneutes Öffnen im Desktop prüfen. Nach Freigabe ins Handbuch aufnehmen.
- [ ] Als Ausbau Audio-Korrelation, längere Suchbereiche mit Fortschritt und Abbruch sowie Driftmessung zwischen mehreren Zeitpunkten prüfen. Derzeit gilt ein konstanter ganzzahliger Bildversatz.

### GitHub und nächste testbare Beta

- [x] 18 GitHub Topics und englische About-Beschreibung am 05.12.2026 öffentlich geprüft. Vorstellung im ArtCraft-Discord unter artcraft-plugins mit Tag EffectCraft bereits erfolgt.
- [x] Social Preview mit Original-S3D-Logo und µGulp-ready-Logo erstellt (`docs/social-preview.jpg`, 1280 × 640). Interne Git- und NAS-Anleitungen in allen acht README-Sprachabschnitten entfernt.
- [x] Hinterlegte GitHub Social Preview am 05.12.2026 mit beiden Logos geprüft.
- [ ] Lokale Änderungen einschließlich neuer Sprachdateien und JPG prüfen, über den vorgesehenen µGulp-Ablauf committen und pushen. Öffentliche README, Links, Demo und Repository-Stand anschließend kontrollieren.
- [x] gulp check mit ECS3D_PYTHON erfolgreich wiederholt.
- [ ] Rust-Tests, WASM-Build, JSX-Fallback sowie Speichern und Wiederöffnen in EffectCraft prüfen.
- [x] Reproduzierbares Installations-ZIP und isolierter Installationstest über libraryPrepare. Zweites Windows-System noch prüfen.
- [ ] README auf veraltete Installationsschritte, Dateinamen und Messwerte prüfen. Einfachen Download und Einstieg in allen acht Sprachen hervorheben. Versionsstände, RELEASES.json und übersetzte Release-Texte abgleichen. Nach Freigabe GitHub-Prerelease mit Tag und geprüftem ZIP veröffentlichen.

### i18x und Bedienoberfläche

- [x] Acht Panel-Kataloge angelegt, 96 Zuordnungen je Sprache geprüft und Generierung in Setup und Panelinstallation eingebunden.
- [ ] Verbliebene fest codierte Texte systematisch erfassen. Dialoge, Fehler, Fortschritt, dynamische Statuszeilen mit Platzhaltern, Tooltips, Menüs, Parameter und Gulp-Ausgaben in allen acht Sprachen abdecken. Technische IDs, gespeicherte Projekte und Keyframe-Zuordnungen stabil halten. Sprachabhängige WASM-Anzeigen mit den Möglichkeiten des Hosts abgleichen.
- [ ] i18x-Quellpflege und Aktualisierung nach µGulp-Vorbild einschließlich Kontext und .src-Dateien durchgängig prüfen. Fehlende, leere und veraltete Einträge beim Build erkennen. Sprachwechsel auch für bereits sichtbare Meldungen testen.
- [ ] Auto-Erkennung, englischen Rückfall, gespeicherte Sprachwahl, Sonderzeichen und Platzbedarf in allen acht Sprachen direkt in EffectCraft abnehmen. Einzeln aufklappbare Gruppen und Layout bei verschiedenen Fenstergrößen und DPI prüfen.

### Handbuch nach Freigabe durch Meinolf

- [x] Manuelles Layout übernommen. docs/manual/de-DE.src.docx mit +++VERSION+++ bleibt die geschützte Quelle.
- [x] Acht PDF- und Word-Ausgaben vorhanden und verlinkt. LibreOffice aktualisiert die Felder über GulpHelper.API_UpdateAndPDFExport.
- [ ] Übersetzungen und Seitenumbrüche redaktionell prüfen.

### Justage und Leistung

- [ ] Große vertikale Restfehler priorisieren. Aktuelle WASM-Referenz auf CHD bei 515 Paaren in Quellpixeln dokumentieren und reproduzieren (Mittel 1,700, Median 0,741, P95 7,832). JSX-Demo gesondert ausweisen. Weitere unabhängige Szenen, Zwischenbilder und gerenderte Ergebnisse messen. Horizontale Disparität erhalten.
- [ ] Referenzpunkte räumlich gleichmäßiger verteilen, Tiefensprünge und Ausreißer robuster behandeln, radiale Kalibrierung untersuchen und freie Referenzpaare bearbeitbar machen. Für den Präzisionsmodus wiederholte Berechnungen vermeiden und Laufzeit gegen Genauigkeit messen.
- [ ] Detailpunkte des Arbeitsplans 1 bis 4 abarbeiten. Insbesondere manuelle und automatische Schlüssel unterscheiden, Bézier-/Hold-Kurven erhalten, Bereichsgrenzen, Abspielkopfsynchronisation, Schnittwechsel, zeitliche Stabilität und Tiefenwarnungen testen.
- [ ] Lokalen Abgleich mit Nachbarbildern, Verdeckungen, Reflexionen und Objektgrenzen verbessern. Ergebnisse bei beliebiger Renderreihenfolge, Scrubbing und Parallelbetrieb prüfen. Frei verschiebbaren optimalen Beschnitt einschließlich Masken und Verzeichnung untersuchen.
- [ ] Native 4K-Stereosequenzen über längere Zeit messen. Pixeltransfer, Cache-Invalidierung, CPU/GPU und Speicherbedarf prüfen. Die globale Analyse läuft bereits in Rust/WASM.

### Weitere Bekanntmachung

- [ ] Kurze Vorher-nachher-Demo mit Anaglyphenansicht, automatischer Analyse und manueller Keyframe-Korrektur vorbereiten.
- [ ] Katalogstatus erneut prüfen. Nach Freigabe den Download im bestehenden Discord-Thread ergänzen und geeignete Stereoskopie-Communitys ansprechen.

## Website, GitHub und Suchmaschinen · 05.12.2026

### Öffentlicher Stand und Quellen

- Ziel ist https://mamekudz.github.io/ECS3D/ mit Englisch am Projektstamm und de/, es/, fr/, ja/, ko/, ru/, zh/. Den Großbuchstaben im Projektpfad beibehalten. GitHub Pages steht auf GitHub Actions. Bei der Prüfung lieferte die Zieladresse noch „Site not found“. Die neue README und die Website benötigen Commit, Push und Deployment.
- Die englische About-Beschreibung bezeichnet ECS3D als unabhängiges stereoskopisches EffectCraft-Plugin und nennt Synchronisation, Justage, Farbe, Keyframes und Ausgabe. Alle zwölf bisherigen Topics blieben erhalten. Hinzu kamen s3d, stereo-alignment, video-synchronization, wasm, visual-effects und motion-graphics. Die gesetzte Grafik docs/social-preview.jpg zeigt beide Originalmarken und dient auch als Social Card.
- README.md enthält alle acht Sprachabschnitte. Die englische Hauptüberschrift, Einstiege, stabile Sprachanker, Links und die Erklärung von S3D gegenüber Objektrendering wurden ergänzt. Die GitHub-Releases-Seite war leer. Bis zum geprüften Paket auf das Quell-ZIP und Windows-Setup verweisen. Bei Veröffentlichung den Hinweis availability, den Download und den Beta-Status aktualisieren.
- package.json bezieht gulp-mu-gulp-api aus npm (^0.8.1). Das beseitigt die Abhängigkeit vom lokalen Nachbarprojekt beim Installieren aus GitHub. Bei lokaler API-Entwicklung bei Bedarf npm link separat verwenden. Die Website selbst läuft mit Node 22.16+ ohne npm-Installation im Pages-Runner.
- website/en-US.src.json liefert die englischen Texte. i18x/website/<locale>.json verwendet die englische Phrase mit stabilem Kontext wie die Taskkataloge. websiteTranslations gleicht die Schlüssel ab. Neue Zieltexte redaktionell ergänzen und den Task erneut ausführen. Fehlende Übersetzungen sperren den Build. Tasktexte über i18x/gulp pflegen. Bei Änderungen auch die entsprechenden README-Abschnitte prüfen.
- website/build.mjs erzeugt statisches HTML mit Sprachlinks, selbstreferenziellen Canonicals, x-default, Open Graph, Twitter Cards, SoftwareApplication, WebPage und BreadcrumbList für Unterseiten. package.json liefert die Version, RELEASES.json führt die Historie. Die Sitemap enthält die acht kanonischen Seiten. Alle fertigen Handbücher werden explizit kopiert. Die deutsche Word-Quelle bleibt außerhalb des Builds.
- website/effectcraft.webp und videos.webp sind zugeschnittene echte Aufnahmen des CHD-Auto-Projekts mit Geometrie- und Videos-Panel. before.webp und after.webp zeigen Frame 120 bei 24 fps aus CHD Original SBS und CHD Stereo, jeweils Rot links und Grün/Blau rechts. Die Messung 1,826 → 1,719 px betrifft 515 unabhängige Paare des Clips. Bei Bildwechsel Herkunft und Veröffentlichungsrechte erneut prüfen.

### Betrieb über µGulp

- Gruppe Website mit lokalisierten Namen, Versionsplatzhalter, Icons und Tooltips. websiteBuild erzeugt und prüft website/dist. websitePreview öffnet die lokale Ausgabe. websiteTranslations aktualisiert Kataloge. websiteSeo prüft zusätzlich externe HTTP-Ziele. websiteSitemap erzeugt Sitemap und robots.txt. websiteLive, websiteGoogle und websiteBing öffnen die jeweiligen Dienste.
- Git und NAS sichern die Quellen einschließlich Bilder und Workflow. website/dist ist reproduzierbar und von Git und NAS ausgeschlossen. Nur das frisch erzeugte dist aus dem Actions-Runner wird ausgeliefert.
- [ ] Änderungen prüfen und über gitStatus, gitCommit und gitPush auf main bringen. websitePublish prüft einen sauberen und mit GitHub identischen Stand und startet website.yml. Ohne angemeldete GitHub CLI öffnet sich die Workflow-Seite. Dort „Run workflow“ für main auswählen. Alternativ direkt https://github.com/mamekudz/ECS3D/actions/workflows/website.yml verwenden. Bei der ersten Ausführung ggf. die Umgebung github-pages freigeben. Der Workflow ist bewusst manuell. Ein Push allein startet kein Deployment.
- [ ] Nach grünem Lauf öffentliche Seiten, Bilder, Downloads und Sitemap prüfen. In GitHub About die Website https://mamekudz.github.io/ECS3D/ eintragen. Installation aus einem frischen öffentlichen ZIP auf einem zweiten Windows-System prüfen. Die Beta-Veröffentlichung separat freigeben.
- Lokale Prüfung mit Node 22, gulp check (ECS3D_PYTHON), Website-Build, Katalogen und Links. Separater Test mit dem API-Quellstand 0.8.1 und beiden Verifizierungsvariablen. Browserprüfung aller Sprachen und der mobilen Breite. GitHub-Links einschließlich ZIP im Browser geprüft. Die Shell konnte GitHub und externe HTTP-Ziele nicht erreichen. websiteSeo auf einem Rechner mit Netz wiederholen.

### Eigentum, Indexierung und Erfolgskontrolle

1. In https://search.google.com/search-console/ eine URL-Präfix-Property für die exakte Projektadresse einschließlich abschließendem Schrägstrich hinzufügen. HTML-Tag wählen. Unter GitHub → Settings → Secrets and variables → Actions → Variables den reinen content-Wert als GOOGLE_SITE_VERIFICATION speichern. Die öffentliche Kennung beim nächsten Deployment einbetten, danach in Google bestätigen und dauerhaft behalten.
2. In https://www.bing.com/webmasters/ die bestätigte Google-Property importieren oder separat per Meta-Tag bestätigen. Dafür den content-Wert als BING_SITE_VERIFICATION setzen und neu veröffentlichen. Beide Variablen können gemeinsam gesetzt werden.
3. In beiden Diensten https://mamekudz.github.io/ECS3D/sitemap.xml einreichen. Startseite und Sprachseiten per URL-Prüfung live testen und die erste Indexierung anfordern. Später Abruf, gewählte Canonical, Indexstatus und Ausschlussgründe nachsehen.
4. Nur https://mamekudz.github.io/robots.txt gilt für den Host. Die Projektdatei unter /ECS3D/ dient als Vorlage. Falls das Benutzerseiten-Repository verwaltet wird, dort die Sitemap-Zeile ergänzen und bestehende Regeln für andere Projekte respektieren.
5. Impressionen, Klicks, Suchbegriffe und Zielseiten für EffectCraft, ECS3D, S3D, Stereo Alignment und AE S3D monatlich vergleichen. In Google den Bericht zur generativen Suche verwenden, sofern freigeschaltet. In Bing AI Performance die zitierten URLs und Suchanfragen verfolgen. Stichproben mit Sprache, Datum und Quellen protokollieren. Indexierung und Erwähnungen in KI-Antworten entscheiden die jeweiligen Dienste.

### EffectCraft und Community

Die [Plugin-Dokumentation](https://github.com/storytold/effectcraft/blob/main/docs/plugins.md) beschreibt die Plug-in Library. Die [Katalogvorlage](https://github.com/storytold/effectcraft/tree/main/examples/plugin-catalog) enthält das Einreichungsverfahren. Das dort verlinkte Repository storytold/effectcraft-plugins lieferte beim Aufruf 404. Im Hauptprojekt war kein Discussions-Reiter sichtbar. Den aktiven Einreichungsort beim Maintainer klären. Der bestehende ArtCraft-Discord-Thread ist ein möglicher Kontakt.

- [x] Lizenz, Paket-IDs, Host und lokale Validierung sind im Abschnitt EffectCraft Plugin Library dokumentiert. Öffentliche Einreichung bleibt offen.
- [ ] Folgenden englischen Entwurf vor Verwendung freigeben lassen. Kein Beitrag und kein PR wurde abgesendet.

#### Discussion draft

**ECS3D — stereoscopic video alignment and synchronization for EffectCraft**

Hi EffectCraft team,

I built ECS3D mainly for my own stereo footage. It follows AE S3D, my earlier After Effects script used on *Bunker of the Dead*.

ECS3D opens left and right recordings, estimates a whole-frame offset from motion and lets you check the timing manually. You can align one shot at a time, match color and contrast, and refine convergence with editable EffectCraft keyframes. The repository includes a stereo pair from the film, a worked project and manuals in eight languages.

The Windows beta combines a JSX panel with Rust/WebAssembly modules. What is the preferred place to list a community plugin with both components? Would you recommend submitting eligible WASM effects to the Plug-in Library and linking separate panel installation instructions?

Project, source and demo: https://github.com/mamekudz/ECS3D

Thanks,
Meinolf Amekudzi

## EffectCraft Plugin Library · Stand 05.12.2026

Dieser Abschnitt aktualisiert die frühere Planung unter „GitHub und nächste testbare Beta“ sowie „EffectCraft und Community“. MIT für den ECS3D-Code wurde von Meinolf ausdrücklich gewählt. LICENSE und package.json sind angepasst. Film, Standbilder, Logos, Marken und Fremdinhalte sind ausgenommen. Rechte für eine weitergehende Nutzung der Medien gesondert klären.

### Offizielle Vorgaben und Status

- [Katalog](https://github.com/storytold/effectcraft-plugins) beim erneuten direkten Aufruf in GitHub mit HTTP 404. Keine öffentlich erreichbare Einreichung und kein verifizierbarer Fork. Ein privates oder umbenanntes Repository ist möglich. Der Quellcode der Plug-in Library und die Anleitung nennen weiterhin diese Adresse. Einträge werden nach CI und Review durch die Maintainer übernommen. Eine Aufnahme oder dauerhafte Verlinkung ist bislang offen.
- Geprüft wurden [Veröffentlichung](https://github.com/storytold/effectcraft/blob/main/docs/publishing-plugins.md), [Plugin-API](https://github.com/storytold/effectcraft/blob/main/docs/plugins.md), [Katalogvorlage und CI](https://github.com/storytold/effectcraft/tree/main/examples/plugin-catalog) und der Parser in crates/engine/src/system/library.rs. Referenzcommit 0702e31545ece58f74b74884307e1ea3ba93ce17. Bei Eröffnung aktuelle Regeln und Zielbranch erneut prüfen.
- Schema 1 mit packages, höchstens 4 MiB und 10.000 Paketen laut Schema. ID dauerhaft eindeutig, bis 100 Zeichen, Buchstaben/Ziffern/Punkt/Bindestrich/Unterstrich, keine doppelten oder randständigen Punkte. Effekt-IDs exakt aus dem Manifest, kein reserviertes ec.-Präfix. Name, zutreffende Beschreibung, Autor, offene SPDX-Lizenz mit Lizenzdatei, öffentliches Quellrepository und passende kleingeschriebene Tags pflegen. Keine fremden Adobe-Marken oder Medien im Eintrag. Optionales kurzes Vorschauvideo auf unterstütztem HTTPS-Host.
- Pro Version genau ein WASM-Release-Asset im angegebenen GitHub-Repository, höchstens 64 MiB. Reproduzierbarer Quelltag, keine Imports, unterstützte ABI, korrekte effects-Liste, minApp, exakte Bytezahl und SHA-256. Version rein numerisch mit Punkten, maximal 32 Zeichen. Für v0.2.0-beta ist 0.2.0 vorgesehen. Sobald öffentlich gelistet, diese Nummer und die Assets niemals ersetzen. Auch für die folgende stabile Fassung eine höhere Nummer verwenden. Vorherige Versionen und Prüfsummen beim Ergänzen erhalten.
- Aussagekräftige Vorgaben, reproduzierbare Ergebnisse bei verschiedenen Größen, funktionierende Live-Vorschau und manuelles Review gehören zur Aufnahme. Preview verändert das Beispiel sichtbar. Align startet absichtlich neutral. Local Match findet auf dem künstlichen Katalogbild keine wirksame Korrektur. Beide zeigen auf dem Testmotiv ein unverändertes Bild. Dies im Review offenlegen und bei Bedarf zunächst nur Preview einreichen. Die echten Screenshots stammen aus dem vollständigen Paket. Kein Video erfunden.

### Technische Entscheidung und Testergebnisse

- Installierter Host 0.26.0 unter Windows. Katalogformat, WASM-ABI und native Manifest-API sind getrennt versioniert. Format 1 funktioniert, Format 2 wurde ausdrücklich abgewiesen. Alle vier regulären Module exportieren ABI 1 und verwenden Manifest-API 1. Der Host unterstützt auch ABI 2 mit ec_render2 und Nachbarframes. Ein separater temporärer ABI-2-Test auf Basis von Preview mit Manifest-API 1 und Katalog-api 2 wurde erfolgreich mit 24 Frames gerendert und installiert. Er reicht den aktuellen Frame weiter und ist kein Release-Asset. ECS3D braucht für die vorhandenen Einzelbild-Effekte keine Nachbarframe-ABI. minApp 0.26.0 ist konservativ die getestete Version für den Katalog.
- Paketnamespace io.github.mamekudz.ecs3d mit den Endungen .align, .preview und .local. Alle bisherigen Effekt-IDs de.dongleware.ecs3d.* bleiben für Projektkompatibilität stabil. Analysis liefert Messdaten für ScriptUI und gehört nur in das vollständige Paket. Die Library kann keine JSX-Panels oder Mehrdateipakete installieren. Ihr repo-Feld führt nach Aufnahme über „Open on GitHub“ zum ECS3D-Repository.
- Vollständige Installation per entpacktem ZIP und Effect → Install Effect Plug-in Bundle (Folder). Das lokale Bündel enthält vier WASM-Dateien, ECS3D.jsx, INSTALL.txt und LICENSE. Entpacktes ZIP über die echte Desktop-Bridge in ein frisches EFFECTCRAFT_CONFIG_DIR installiert. Vier Effekte und Panel nach Neustart nachgewiesen, kopierte Dateien geprüft und JSX im CLI ausgeführt. Der reine Headless-Befehl effect.plugins.install hat in 0.26.0 keinen Installationsordner. Einzelpakete und Vollinstallation wegen identischer Effekt-IDs getrennt testen.
- Offizielles Draft-2020-12-Schema gegen den HTTPS-Index und die kombinierte Vorlage mit Ajv erfolgreich geprüft. Originales scripts/validate.sh mit Git Bash, jq 1.8.2, curl, sha256sum und EFFECTCRAFT_CLI erfolgreich ausgeführt. Für file-URLs gemäß Anleitung SKIP_SCHEMA=1, da das öffentliche Schema HTTPS verlangt. Windows-jq läuft mit -b für LF. Alle drei Module geprüft, heruntergeladen, installiert, erneut geladen und nach Neustart im Desktop gefunden. Je 24 Vorschauframes. Absichtlich falsche Prüfsumme abgelehnt. Die echte öffentliche Downloadprüfung und die CI des Zielprojekts bleiben offen.
- Local Match überschritt zunächst das WASM-Rechenlimit der Library-Vorschau. local.rs berechnet Summe und Varianz der 7×5-Fenster einmal pro Position und überspringt unbrauchbare Fenster. Ergebnis vor/nach der Änderung für CHD Frame 120 bei 320×60, 724×135 und 1448×270 jeweils in Ergebnis- und Kontrollansicht bitidentisch. Alle vier Module ohne Imports, doppelte deterministische Test-Render bei 320×180, 160×90 und 642×358 mit zwei Vorschaufaktoren. Dichte Suchraster, große Suchradien und weitere reale Szenen weiterhin separat auf Laufzeit prüfen.
- rustc 1.100.1, wasm32-unknown-unknown, Edition 2021, -O und strip=symbols. Vier eigenständige Rust-Quellen ohne Cargo-Abhängigkeiten, deshalb kein Cargo.lock. Relative Quelldateinamen und LF für eingebettete Manifeste, Panel und Lizenz. Zwei Builds je Modul und wiederholte komplette Paketerstellung mit identischen SHA-256-Werten geprüft. Der Release-Build läuft getrennt von der regulären Plugin-Installation.

### µGulp-Gruppe „EffectCraft Plugin Library“

- Vorbereitung unter Windows mit npm install (einschließlich Ajv 8), Python 3, passendem rustc und EffectCraft. Bei Bedarf ECS3D_PYTHON und EFFECTCRAFT_HOME setzen. Git Bash und jq.exe auf PATH für die offizielle Prüfung bereitstellen. Im aktuellen Test wurden Ajv über NODE_PATH aus der vorhandenen µGulp-Installation und das anhand des Herstellerhashes geprüfte jq aus dem temporären Testordner verwendet.
- libraryPrepare prüft das Projekt, baut und testet die Module, das vollständige ZIP und den Katalog. Startet vorübergehend eigene EffectCraft-Instanzen mit isolierten Profilen. libraryTest wiederholt die Library-Installation. libraryOpen öffnet die Ausgabe. libraryValidate nutzt die per Hash fixierte Referenz oder das ausdrücklich angegebene vertrauenswürdige ECS3D_CATALOG-Verzeichnis. Dessen Prüfskript wird ausgeführt.
- dist/library/v0.2.0-beta/ enthält assets/ mit ZIP, vier Modulen und SHA256SUMS, release.md, index.json (öffentliche URLs), local.json (nur dieser Rechner), tests.json und pull-request.md. librarySubmission erzeugt submission.json und catalog.patch unter Erhalt älterer Versionen. Patch gegen die offizielle leere Vorlage mit git apply --check geprüft. Ausgaben sind regenerierbar und Git-ignoriert. Vor manuellen Änderungen Entwürfe außerhalb der Ausgabe sichern.
- libraryDraft erstellt nach erfolgreicher Prüfung über gh ausschließlich einen GitHub-Entwurf für den geprüften, bereits gepushten Commit. libraryPublished vergleicht nach Veröffentlichung alle echten Downloads und startet das vollständige offizielle Skript. libraryFork prüft den Katalog und legt bei explizitem Taskstart über gh einen Fork an. Kein Task sendet einen PR oder ein Issue ab.
- Englischer Feature Request für überprüfbare kombinierte Pakete und ausführliche Arbeitsschritte in [docs/plugin-library.md](docs/plugin-library.md). PR-Entwurf mit Links auf die echten Dateien website/effectcraft.webp und website/videos.webp am geplanten Tag. Diese Links werden erst mit dem öffentlichen Tag auflösbar.

### Offene Schritte in Reihenfolge

- [ ] Aktive Katalogadresse und Annahme von Beiträgen bei den Maintainern klären. Keine öffentliche Anfrage, kein Issue und kein Pull Request ohne ausdrückliche Freigabe.
- [ ] Arbeitsstand einschließlich vorheriger Website-Änderungen prüfen, über µGulp committen und pushen. GitHub-CLI authentifizieren. Aktuell ist Git in der Arbeitsumgebung eingeschränkt und gh kann die Anmeldung nicht bestätigen.
- [ ] libraryDraft ausführen, Entwurf und Medienrechte prüfen. Erst nach Freigabe Beta veröffentlichen. Danach libraryPublished, Quelltag, Screenshots und Downloads prüfen. Website und README auf das veröffentlichte Bundle umstellen.
- [ ] Sobald erreichbar, libraryFork ausführen, Fork klonen und mit dem Zielbranch synchronisieren. Branch add-ecs3d anlegen. ECS3D_CATALOG auf den Fork setzen, librarySubmission wiederholen, Patch und bestehende IDs prüfen, vollständigen Index offiziell validieren, Commit vorbereiten und englischen Text überprüfen. Erst nach gesonderter Freigabe extern einreichen.
- [ ] Bei Annahme die in der Library angezeigte Verlinkung und Installation auf einem zweiten System kontrollieren. Bei Bedarf den vorbereiteten JSX-Feature-Request nach Freigabe einreichen.

## Veröffentlichung am 05.12.2026

Dieser Stand ersetzt die früheren offenen Punkte zu Pages und Release. Website und acht Sprachen sind live, About ist verlinkt. Google-Inhaberschaft bestätigt, Startseite zur Indexierung eingereicht, Sitemap im Live-Test erreichbar, Verarbeitung noch prüfen. Bing hat acht URLs erkannt und die Einreichungen angenommen.

GitHub-Prerelease v0.2.0-beta ist öffentlich. Alle sechs GitHub-Digests stimmen mit dem lokalen Build überein. ZIP heruntergeladen und SHA-256 geprüft. Assets und Katalogversion 0.2.0 ab jetzt unveränderlich behandeln. Website und README lokal auf den Download umgestellt. Nach Push websitePublish ausführen und öffentliche Links prüfen. Bei künftigen Releases PUBLISHED_VERSION und README erst nach Veröffentlichung umstellen. Vollständiger Netztest libraryPublished und tatsächliche Katalogeinreichung bleiben offen.

## 06.12.2026 – Lokaler Entwicklungsstand nach der veröffentlichten Beta

- Private Stereoaufnahmen ausschließlich lokal prüfen. Keine Dateien, Pfade, Vorschaubilder oder daraus erzeugten Projekte in Git, Website, Releases oder Katalog übernehmen.
- Feine WASM-Analyse sucht bei weniger als 100 verfeinerten Treffern zusätzlich im dichteren Raster. Räumlich gewichtete robuste gemeinsame Optimierung der freigegebenen Geometrieparameter. Ab 20 Kontrollpaaren entscheidet der Vergleich von Mittel, Median und P95 über die zusätzliche Korrektur. Kontrollpaare dienen damit der Modellauswahl.
- Separater lokaler Vergleich der WASM-Geometrie vor nachgelagerter Panel-Modellauswahl und Glättung. 14 private SBS-Frames, 709 unabhängig gesuchte Korrespondenzen mit Rückprüfung. Absolute vertikale Fehler in Quellpixeln, alt / neu: Mittel 2,127 / 2,110, Median 0,742 / 0,742, P95 7,049 / 6,513. CHD-Stichprobe (0,120,240,360,450), 425 Paare: Mittel 1,906 / 1,902, Median 0,723 / 0,728, P95 8,929 / 8,929. Andere Stichprobe als die historische CHD-Referenz. Weitere unabhängige Sequenzen prüfen.
- Diagnose: Koordinaten eingeben und Paar hinzufügen, ändern oder löschen. Max |Δy| wählt den größten vertikalen Fehler. Cyan markiert manuelle Paare und das rechte Gegenstück. Rechteckmodus entfernt automatische Paare am aktuellen Zeitpunkt, mindestens zehn bleiben erhalten. Kein dauerhafter Ausschlussbereich für die automatische Bildsuche. Danach Geometrie neu optimieren. Manuelle Paare zählen beim lokalen Refit vierfach und überstehen dessen Ausreißerfilter. Stabile Point-Control-Nummern, bearbeitete Referenzsätze bleiben bei erneuter Analyse zur manuellen Nacharbeit verfügbar.
- Acht Panel- und Release-Kataloge aktualisiert. Entwicklungseintrag unter aktueller Beta, veröffentlichtes Paket separat versioniert lassen. Gulp check, zwei Rust-Tests, Editorlogik mit simulierten Hostobjekten und Setup in isoliertem Profil bestanden.
- [ ] Reguläres µGulp setup durch Benutzer ausführen (Profilzugriff EPERM), EffectCraft neu starten. Zeichnung, Rechteckauswahl, Point Controls, erneute Teilanalyse und Projekt-Neuladen interaktiv prüfen.
- [ ] Große CHD-Restfehler, Verdeckungen, Tiefensprünge und radiale Verzerrung untersuchen. Zeitliche Stabilität und Laufzeit dichter Suche messen. Qualitätswarnungen in Timeline, dauerhafte Masken und explizite Sperren bei automatischer Neuanalyse ergänzen.
06.12.2026: µGulp preview öffnet ohne Argumente über openDemo das interaktive CHD-Auto-Projekt (aktive Komposition CHD Anaglyph). Nur explizite ECS3D_ARGS verwenden weiterhin das Python-Werkzeug. Vorschau und Plugin-Installation (setup) sind getrennte Tasks.
Points lädt beim Öffnen die gespeicherten Messzeiten und springt zum nächsten vorhandenen Messpunkt nach zeitlichem Abstand. Auswahl zeigt Sekunden, Frame und Paarzahl. CHD-Auto enthält sechs Messzeiten. Auswahl mit Projektdaten getestet, interaktive Prüfung nach setup offen.
06.12.2026: Bei geöffnetem Panel prüft der bestehende Timer unabhängig von Follow playhead die aktive Komposition. Bei Wechsel der Objektidentität (auch gleiche Datei und ID nach erneutem Öffnen) vorhandene animierte ECS3D-Steuerung in der aktiven Komposition auswählen und anim.reveal ausführen. Keine Migration von Keyframes oder Umschaltung in andere Kompositionen. CLI-Test mit CHD-Auto: einmaliges Aufklappen, Scrubbing, erneutes Öffnen, 72 Schlüssel erhalten. Sichtprüfung im Desktop nach Panel-Update offen.

## 06.12.2026 – Weitwinkel, Fehlerkontrolle und zeitliche Stabilität

- Das Bunker-/CHD-Beispiel wurde mit Weitwinkel aufgenommen und bereits entzerrt. Als Referenz ohne zusätzliche Entzerrung verwenden. Das zweite, ausschließlich lokale Testpaar stammt aus einer extremen Weitwinkelaufnahme. Aufnahmebildwinkel, Projektion und bereits angewandte Korrektur getrennt betrachten.
- Explorative Prüfung an 425 bzw. 709 unabhängigen Korrespondenzen mit jeweils ausgelassenem Bild: Ein einfacher radialer Zusatzterm rechts verschlechterte beim CHD-Material den mittleren Fehler von 1,902 auf 1,941 px. Beim privaten Material sank er von 2,110 auf 2,084 px. Ein einzelner Disparitätsterm verbesserte P95 bei keiner Sequenz. Diese Messung ersetzt keine Kalibrierung beider Objektive.
- Geometrie richtet bei Bedarf pro Auge Optics Compensation als ECS3D Lens ein (FOV 0, Reverse Lens Distortion aktiv). Vorhandene Effekte behalten ihre Werte. Die temporäre WASM-Eingabe übernimmt die zum Messzeitpunkt ausgewerteten individuellen Einstellungen einschließlich Bildzentrum. Auch bisherige Lens-Distortion-Effekte bleiben unterstützt. Nach optischen Änderungen erneut analysieren.
- P95 in der Messzeitliste wird mit der aktuellen Geometrie an den gespeicherten Referenzen ermittelt. Die separate Kontrollzeile bezieht sich auf den Analysezeitpunkt. Ausrufezeichen kennzeichnen Überschreitungen der Fehlertoleranz. Navigation springt zyklisch zur nächsten Überschreitung und selektiert deren schlechtestes Paar. Timeline-Markierungen über „Keyframes in Vorschau markieren“ aktualisieren. Fremde Markierungen haben Vorrang.
- Modellwahl und zeitliche Glättung berücksichtigen große Restfehler ab 20 Kontrollpaaren. Glättung nach der Modellwahl schrittweise reduzieren, wenn Mittel, Median oder P95 zu stark steigen. Adaptive Zwischenmessungen bei relevanten P95-Verbesserungen behalten. Keine Glättung über erkannte Schnitte. Beim Scrubbing die Messzeitliste weiterverwenden.
- CLI 0.26.0 benötigt in den isolierten Tests explizites effect.plugins.load je WASM-Datei. Ohne Registrierung läuft die JSX-Alternative. Panel-Test am CHD-Projekt: sechs Messungen, bei 3 px Sprung von 0 auf 15 s und Paar 26, Warnmarken aktualisiert, eigene Benutzermarke erhalten. Desktop-Sichtprüfung und längere Laufzeitmessung offen.
- Offen: echte Kalibrierung je Kamera mit Bildzentrum und mehreren radialen Koeffizienten, systematische Randprüfung, gespeicherte Objektivprofile, unabhängige Testaufnahmen und dauerhafte Ausschlussmasken.

## 06.12.2026 – Augenfolge, Synchronisation und weiterer privater Test

- Ohne Hardware-Synchronisation den Versatz für jede Aufnahme ermitteln. Audio über temporäre EffectCraft-Kompositionen und keys.audioToKeyframes getrennt je Quelle auswerten. Korrelation der Pegeländerungen auf Framebasis. Bildbewegung mit horizontal verschobenen Vergleichsrastern prüfen, bei widersprüchlichen oder grenzwertigen Treffern weitere Zeitfenster vergleichen. Panel zeigt beide Ergebnisse an. Separater Audio-Task im Videos-Reiter. Automatische kontinuierliche Driftkorrektur bleibt offen.
- Augenfolge auf Anforderung anhand des Tiefenverlaufs in mehreren Spalten und fünf Zeitpunkten schätzen. Heuristik für aufrechte Szenen mit näherem Vordergrund unten. Bei unklarer Perspektive manuell prüfen. Augentausch erzeugt ein neues Paar mit umgekehrtem Zeitversatz.
- Drittes privates Testpaar ohne Weitwinkel. Interlaced-H.264 im eingebauten Decoder problematisch. Lokale progressive Arbeitskopien mit 59,94 Bildern/s und übernommener Tonspur getestet. Bewegung über drei Abschnitte konstant um vier Frames verschoben, Audio um drei. Keine privaten Pfade oder Medien veröffentlichen.
- WASM-Feinabgleich verwendet pro Suchbereich einen lokalen Helligkeitspuffer. Fünf CHD-Frames mit identischer Ausgabe im Node-Test, durchschnittlich 45,7 auf 36,6 ms im zweiten Durchlauf. Bei Zeitüberschreitung der Host-Expression Header einmal erneut lesen und nach JSX-Ersatz beim nächsten Zeitpunkt WASM wieder versuchen.
- Offen: EffectCraft-Zeitlimit bei großen Bildern weiter untersuchen. Langlauf mit adaptiver Analyse, Desktop-Bedienung, Kalibrierung, Drift und Batch gemäß Abschnitt 8 prüfen. Neue Funktionen vor nächster Veröffentlichung in das Handbuch übernehmen.

### 2026-12-06 – Geometrie am Abspielkopf (in Entwicklung)

Im Reiter Geometry berechnet ein Klick die aktivierten Geometrieparameter am aktuellen Frame, auch außerhalb des Arbeitsbereichs innerhalb der gemeinsamen Clipdauer. Vorhandene Werte dieser Kanäle am selben Zeitpunkt werden ersetzt. Andere Keyframes bleiben erhalten, die Kurven interpolieren zwischen den Nachbarn. Die Einzelanalyse überspringt automatischen Beschnitt und lokale Farbanpassung. Messungen und automatische Referenzwerte werden ins Projekt übernommen.

Auch ältere Anaglyph-Ausgaben mit ECS3D Preview führen zur verschachtelten Left/Right-Komposition. CLI-Test mit CHD über die Ausgabe, zweimal am selben Zeitpunkt, fünf Kurven und sieben Messzeiten. Desktop nach µGulp setup und Neustart prüfen.

Geometrie und Konvergenz nutzen den gesamten Bereich aus manifest.json. Die Regler arbeiten um den eingelesenen oder eingegebenen Wert fein und werden zum Rand hin progressiv. Bei Änderungen der Effektgrenzen geometryLimits in ECS3D.jsx abgleichen.

Panelregler intern 0 bis 2000 mit neutraler Mitte 1000. Die Konvergenz in Pixeln ist vorzeichenbehaftet. Negative Eingabe und Keyframes am Abspielkopf per CLI prüfen.

### 2026-12-06 – Kamera, Stabilisierung und Breitbild (Entwicklung)

Camera erzeugt aus der justierten Full-SBS-Komposition getrennte Augen, Cinema SBS und Cinema Anaglyph. Quadratische Pixel. Original, 1.85, 2.35 oder 2.39 bei gleicher Höhe und gerader Breite. ECS3D Preview WASM neu bauen und installieren. Modus 12 (Popup 13) entzerrt jedes isolierte Auge mit derselben inversen radialen Projektion auf erweiterter Fläche. Stärke 0 für bereits entzerrtes Material, etwa CHD. Vorheriger Beschnitt begrenzt das verfügbare Bildfeld. Kein kalibriertes Kameraprofil.

Optional erstellt ECS3D einen nativen Zweipunkt-Stabilisierungstracker auf Camera in L motion. Zwei feste Hintergrunddetails wählen, analysieren und anwenden. R motion übernimmt Anker, Position, Rotation und Skalierung per Expression. Generierte Namen beibehalten. Nach Tracking gemeinsam einpassen berechnet über alle Frames einen konstanten Zoom für beide Augen und öffnet Cinema Anaglyph. Nach Änderungen erneut einpassen. Vorhandene Quellränder separat prüfen.

CLI: kurzer CHD-Track, beide Transformationen identisch, gemeinsamer Zoom, Projekt gespeichert. 16:9-Test auf 2582 × 1080 je Auge mit Bildprobe. Offen: Desktop-Langtest, GoPro-Kalibrierung, Entzerrung vor Stereoanalyse und erneute Messung der vertikalen Restdisparität. Die radiale Abbildung nach der Justage und gemeinsame Rotation können Höhenversatz erzeugen. Handbuch nachführen.

### 2026-12-06 – Entzerrung vor Analyse, Synchronbeispiel, Feinjustage

Camera → Rectify and reanalyze erzeugt aus den synchronisierten Quellen ein neues Paar und analysiert es mit den gewählten Parametern. Die bisherigen Korrekturen gehören zum alten Koordinatensystem und bleiben im Ausgangsprojekt. Die optischen Kompositionen enthalten den Zeitversatz. Erst synchronisieren, dann entzerren. Für andere Stärken beim Original beginnen. Nach der Analyse wie gewohnt Cinema-Ausgabe vorbereiten. Bei bereits entzerrtem CHD diesen Schritt überspringen.

Privater Weitwinkeltest bei 3, 18 und 33 s, identische Startframes angenommen. Direkte WASM-Messung unabhängiger Kontrollpunkte, 1080 Zeilen, Mittel der drei bildweisen mittleren absoluten Höhenfehler. Original 1,50 px, 2,39:1 mit 25 % 3,72 px, 45 % 4,76 px, 65 % 8,16 px. Unterschiedliche Bildausschnitte und Punktmengen. Keine dieser Stärken als GoPro-Vorgabe verwenden. Kameras einzeln kalibrieren, gemeinsame Stereo-Rektifizierung prüfen. Bei hoher Auflösung weiterhin Expression-Timeout mit langsamem JSX-Ersatz möglich.

Ausnahme für das SANY-Beispiel: Nur die komprimierten MP4-Kopien und das relative, absichtlich asynchrone Projekt unter examples/SANY sind fürs Repository vorgesehen. Originale und weiteres privates Material lokal behalten. 960 × 540, 59,94 fps, Mono-AAC. Bewegung an drei Stellen −4 Frames, Audio −3. Bei 640 × 360 war die Bewegung uneindeutig.

Strg beim Ziehen oder Feinjustage aktivieren. Alle zwölf Regler verwenden dann einen linearen Schritt von einem Zehntel der bisherigen Empfindlichkeit in der Mitte. Nach dem Loslassen zentriert sich der Regler auf den neuen Wert. CLI mit simuliertem Strg geprüft. Physische Taste im Desktop prüfen.

Nachtest über die Panel-Schaltfläche mit zwei Bildern des komprimierten Beispiels: WASM hat zwölf Kurven geschrieben, Zeitversatz links −0,066733 s erhalten. Alle zwölf Regler mit simuliertem Strg, Loslassen und Rückweg über die Checkbox geprüft. Zusätzlichen langen CLI-Vergleich nach dem Expression-Timeout durch den direkten WASM-Vergleich ersetzt.

Convergence → Restore automatic convergence stellt Kanal 6 am Abspielkopf aus der gespeicherten Automatikkurve wieder her, interpoliert zwischen Messzeiten und berücksichtigt Einzelbildmodus und automatischen Beschnitt.

### 2026-12-06 – Kurven verschieben und Konvergenz im Bereich

Alt vor dem Ziehen eines der zwölf Regler halten. Während des Ziehens erscheint das Delta, beim Loslassen wird es einmal auf die lineare Kurve im gewählten Bereich angewendet. Strg+Alt oder die Feinjustage-Checkbox erlauben kleine Schritte. Randwerte sichern die angrenzenden Frames. Nichtlineare Kurven werden wie bei der bisherigen Bereichsbearbeitung abgewiesen. Der Vorgang ist ein eigener Bereichsbefehl, unabhängig von Live-Justage und Einzelbildmodus.

Convergence bietet drei Befehle. Auto convergence – Work area analysiert nur die Konvergenz im EffectCraft-Arbeitsbereich und ersetzt deren Keys. Restore automatic convergence in range stellt die gespeicherte Kurve innerhalb ihrer zeitlichen Abdeckung wieder her. Apply offset in range addiert den angegebenen Pixelwert. Die letzten beiden Befehle verwenden die Bereichsauswahl im Panel. Automatischer Beschnitt kann den gemeinsamen Zoom der gesamten Komposition ändern.

CLI-Test mit simuliertem Alt+Strg, numerischem Offset und Wiederherstellung über 300 Frames einschließlich der Bereichsgrenzen. Physisches Alt-Ziehen im Desktop noch prüfen.

## Weiterentwicklung

### 0.12.0-beta – Zielprofile, Zeitverlauf und experimentelle Bildgestaltung

- Assistent, Panel und Stapelverarbeitung verwenden gemeinsame Gewichte. Die Sequenzsuche kombiniert pro Geometrieparameter die gemessene und die geglättete Kurve innerhalb erkannter Schnitte. Die Konvergenz folgt der gewählten Tiefenvorgabe. Der Qualitätsbericht springt zu Messzeiten und ordnet benachbarte Randrisiken einander zu.
- Die optionale Driftkorrektur prüft lokale Audio- und Bewegungssignale einschließlich normalem optischem Fluss. Unsichere Daten führen zum festen Versatz. Wiederholungen und Sprünge sind Prüfhinweise aus Stichproben. TFF/BFF nutzt einfache Halbbildinterpolation mit doppelter Bildrate.
- Objektivschätzung aus vorhandenen Messpunkten, optional über weitere ausgewählte Originalpaare. Relative Vergrößerung über die Geometrieskalierung. Kalibrierung vor Übernahme prüfen.
- Erster Frame-Break-Prototyp im Kamera-Reiter. Eigene SBS-Komposition mit Effektparametern für Tiefenkompression, Balken, animierbare Ellipsenpositionen und optional zusammenhängenden Vordergrund. Offene Arbeiten sind zeitstabile dichte Masken, freie Konturen, Verdeckungsrekonstruktion und automatische Verfolgung des freigestellten Motivs. Der Modus benötigt das volle Ausgangsbild.

### 0.11.0-beta – natürliche Auslese und numerische Feinjustage

Die Zielfunktion legt fest, welche Korrektur bevorzugt wird. Numerische Lösungen konkurrieren schon vor der Ausreißerfilterung mit der bisherigen Startlösung. Die Hauptsuche erhält bis zu fünf Kandidaten und bewertet je Generation insgesamt 16 Varianten. Abbruch bei 0,15 px mittlerem Höhenfehler, 60 Generationen ohne Verbesserung über 0,0001 oder 500 Generationen. Die gekoppelte Feinjustage passt die Dämpfung an. Im Panel bewertet eine zweite kurze Suche auch Beschnitt, Tiefenbudget, Randrisiko und zeitliche Änderungen. Die optionale gemeinsame Optimierung berücksichtigt beide Nachbarn und erkannte Schnitte.

Vergleich mit `node tools/benchmark-alignment.mjs 4b7c792`. Die fünf Teilmengen stammen aus bereits gefilterten Referenzen. Ergebnisse gelten für den Geometrieschritt im Skript. Bildruhe, Synchronisation und Fensterverletzungen zusätzlich am Film prüfen. Bei geänderten Beispieldaten die Tabelle im README erneut messen. Keine weltweite Alleinstellung behaupten.

### Konzept für später – Stereo Pop-out über die Kinobalken (Frame Break)

Filmidee aus *Bunker of the Dead*, mit *Ghostbusters* als visueller Referenz. Ein Motiv bewegt sich auf das Publikum zu und ragt scheinbar über den oberen oder unteren Rand des Kinobildes hinaus. Die schwarze Blende verdeckt den Hintergrund. Das freigestellte Motiv bleibt vor der Blende sichtbar. Die räumliche Wirkung entsteht durch seine Lage vor der Bildebene und die sichtbare Überdeckung des Rahmens.

- Das volle Bild beider Kameras bis zum Compositing erhalten. Beispielsweise einen Ausschnitt von 2,39:1 innerhalb einer Ausgabe von 16:9 anlegen. Die Kinobalken als eigene Blende erzeugen. Bereits abgeschnittene Motivteile benötigen zusätzliches Bildmaterial.
- Erster Prototyp mit manuell animierbaren Masken für jedes Auge. Pro Auge das justierte Vollbild, darüber die schwarze Blende und darüber das freigestellte Motiv aus demselben Vollbild zusammensetzen. Beide Bildpfade müssen dieselbe Zeit, Entzerrung, Stabilisierung, Konvergenz und Skalierung verwenden. Erst danach die Stereoausgabe erzeugen.
- Im Panel Motiv, Zeitraum, oberen oder unteren Balken, Balkenhöhe und weichen Maskenrand wählen. Masken und Korrekturen als editierbare Keyframes erhalten.
- Später das Motiv per Klick auswählen und über die Zeit verfolgen. Die Maske anhand der Disparität auf das zweite Auge übertragen. Verdeckungen, Bewegungsunschärfe und unsichere Konturen pro Auge nachbearbeiten können.
- Die Disparitätsvorschau soll beabsichtigte Überdeckungen der inneren Blende kennzeichnen und weiterhin vor Konflikten am tatsächlichen äußeren Bildrand warnen. Auch seitliche Anschnitte und das Tiefenbudget prüfen.
- Als Test eine Sequenz verwenden, in der ein Vordergrundmotiv den inneren Rand überquert und wieder zurückkehrt. In beiden Augen auf flackerfreie Konturen, korrekte Verdeckung, durchgehende Tiefe und sichtbare Hintergrundreste im Balken prüfen.

Status 07.12.2026 – Konzept für eine spätere experimentelle Erweiterung.

### Ziel 0.4.0-beta – native lokale Stereokorrektur (in Arbeit, 06.12.2026)

Ausgangspunkt ist ECS3D Local Match in local.rs. Die [EffectCraft-Dokumentation](https://github.com/storytold/effectcraft/blob/main/docs/plugins.md) beschreibt die native Rust-API 2 mit render_v2, Ebenenzugriff und zeitlichen Abfragen. Die WASM-ABI hat eine eigene Versionszählung.

1. Zuerst mit einem minimalen Effekt unter Windows prüfen, wie die installierte Hostversion externe Effekte lädt. Direkte DLL-Unterstützung und Kataloginstallation sind offen. Alternativen sind ein externer Hilfsprozess oder die Registrierung im Host. Build, Installation und Verteilung dokumentieren.
2. Den Rust-Rechenkern mit der WASM-Version teilen. Native CPU-Ausführung parallelisieren und messen. GPU-Beschleunigung optional nach Vergleich von Laufzeit, Speicher und Bildqualität ergänzen.
3. Dichten optischen Fluss mit Vorwärts-/Rückwärtsprüfung und Konfidenzmaske entwickeln. Verdeckungen und unsichere Bereiche aussparen. Vertikale Restfehler reduzieren und horizontale Tiefenparallaxe erhalten.
4. Korrekturen über benachbarte Frames stabilisieren. Schnitte beachten und bei freiem Springen sowie parallelem Rendering reproduzierbare Ergebnisse sicherstellen.
5. Lokale Korrektur im Panel optional nach der globalen Justage anbieten. Restfehler neu messen, manuelle Keyframes schützen und bestehende WASM-Projekte weiterhin laden können.
6. Abnahme mit CHD, SANY und ausschließlich lokalem GoPro-Material. Median und P95 des Höhenfehlers an unabhängigen Punkten, Flimmern, Tiefentreue, Laufzeit und Speicher gegen WASM vergleichen. Vorschau, Export und erneutes Öffnen testen.

Aktueller Stand siehe unten. Umgesetzte Teilfunktionen in RELEASES.json erfassen.

Stand 06.12.2026, lokal in Entwicklung. Die veröffentlichte 0.2.0-beta bleibt der historische Ausgangspunkt. Vor der nächsten Veröffentlichung eigene Versionsnummer vergeben und Handbücher, Website, Release-Paket und Katalogdaten aktualisieren.

### Umgesetzt und geprüft

- Gemeinsamer Beschnitt. Die maximale gleichformatige Fläche ergibt sich aus den vier transformierten Kanten je Frame und den Grenzen des linken Auges. Beide Augen erhalten denselben Ausschnitt. Bei reiner horizontaler Verschiebung ergibt das eine symmetrische Aufteilung. Konvergenzwerte und Analysekoordinaten bleiben kompatibel. Gespeicherte ältere Crop-Instanzen mit linearen Zoomkeys werden beim Neuberechnen aktualisiert. Setup muss das neue Preview-WASM installieren.
- Wahlweise dynamischer Beschnitt mit etwa einer Sekunde Abstand und überlappenden Prüfintervallen. SANY mit konstantem Zoom 118,60 statt 145,70 Prozent. Dynamisch 19 Zeitpunkte, alle 1080 Frames geometrisch geprüft. Drei gerenderte Stichproben mit deckenden Ecken. Der Algorithmus verwendet die geometrischen Bildgrenzen. Eingebrannte schwarze Balken oder vorhandene Masken sind separat zu prüfen.
- Kamera. Getrennte radiale Stärken und benannte lokale Profile für beide Augen und Ausgabeformat. Keine automatische Objektivkalibrierung. Leeres rechtes Feld übernimmt links.
- Zwei räumlich getrennte Trackingpunkte aus lokalen Helligkeitsgradienten vorschlagen. Hintergrund und Bewegung vor dem Start kontrollieren. Analyse und Anwendung über nativen Tracker, gemeinsames Einpassen, Stärke über Expressions nachträglich änderbar. Kurzer CHD-Test mit 0, 50 und 100 Prozent und identischen Transformationen beider Augen. Längere Analyse kann das Panel blockieren.
- Prüfung des fertigen Stereopaars am Abspielkopf über unabhängige Korrespondenzen. Ausgabe von Anzahl, mittlerem absolutem Höhenfehler, P95 und Analyseauflösung. Werte in Ausgabepixeln. CHD-Test mit 24 Kontrollpunkten, 1,64 px Mittel und 6,42 px P95. Einzelbild, keine allgemeine Qualitätsaussage.
- Bei fehlgeschlagener WASM-Rückgabe und passenden geraden Abmessungen erneuter Versuch in halber Auflösung vor JSX. Rückrechnung der Pixelwerte. Im privaten Weitwinkeltest funktionierte der Ersatz, größere Restfehler bleiben. Panel liest die gespeicherte Analyse für die Keyframe-Anzeige beim Scrubben nur einmal.
- Analysis kann beim Ersetzen zusätzliche und gegenüber der letzten Automatikkurve veränderte lineare Schlüssel schützen. Vergleich mit und ohne Schutz getestet. Explizites Wiederherstellen bleibt möglich.
- Videos prüft Bildversatz an drei Positionen, bei Bedarf mit engerem Suchfenster. SANY jeweils −4 Frames. Unklare Messungen als Fragezeichen. Driftkorrektur bleibt offen.
- µGulp batchStereo verarbeitet eine lokale JSON-Warteschlange. Schema und Beispiel in README.md. Pro Paar eigener CLI-Prozess mit lokalen WASM-Modulen, Synchronisation, optionaler Entzerrung, Analyse, Beschnitt, Projekt, Messbericht und optionalen H.264-Ausgaben. Fertige Aufträge überspringen, Fehler sammeln und weitere Paare bearbeiten. Getestet mit fehlender Quelle, Folgeauftrag, Wiederaufnahme und Videoexport. batch.local.json und batch-output sind in Git ausgeschlossen. Andere Zielordner für private Ausgaben außerhalb des Repositories wählen. Bei geändertem Programm für eine Neuberechnung neuen Auftragsnamen verwenden.

### Nächste Arbeitsschritte

1. Desktop-Abnahme mit neuem Setup, alten Projekten, unterschiedlichen Vorschauauflösungen und langen Aufnahmen. Cache bei Leerlauf und während der Wiedergabe getrennt untersuchen. GPU, 4K und Langzeitverhalten bleiben offen.
2. Objektivkalibrierung mit optischem Zentrum je Auge, gemeinsamer Rektifizierung und unabhängigen Kontrollpunkten. Fehler an Bildrändern und Tiefensprüngen priorisieren.
3. Tracker über längere Szenen prüfen, Ausreißer, Schwenks und Schnitte behandeln. Zeitdrift erst nach belastbarer Messung kompensieren. Bézier- und Hold-Kurven unterstützen.
4. Batch um Ordnerzuordnung, grafische Warteschlange, Vorprüfung, Drift- und Augenfolgeprüfung, Stabilisierung, Pause und Wiederaufnahme innerhalb eines Auftrags erweitern. Aktuell sind Paare explizit zugeordnet und Wiederaufnahme erfolgt je fertigem Auftrag.
5. Deutsche Handbuchquelle unter Erhalt des manuellen Layouts nachführen, Übersetzungen, Website und nächste Beta vorbereiten. Externe Beiträge nur nach Freigabe.
Abnahme SANY 960 × 540 je Auge: kompletter Batch mit sieben Messzeiten, −4 Frames, Zoom 118,64 %, Projekt erneut geöffnet, beide H.264-Ausgaben mit je 1080 Frames vollständig dekodiert. An allen Messzeiten meldet die Tiefenanalyse mögliche Fensterkonflikte. Nach dem endgültigen Beschnitt visuell prüfen. Gulp check, isoliertes Setup, zwei Analyse- und zwei Vorschautests bestanden.
Highlights in README und Website werden aus website/en-US.src.json und i18x/website gepflegt. websiteTranslations aktualisiert die markierten README-Blöcke. Der Build prüft alle acht Sprachen auf Übereinstimmung. Bei einer Veröffentlichung Funktionszuordnung und PUBLISHED_VERSION gemeinsam aktualisieren.

## 06.12.2026 - ECS3D 0.3.0-beta

Die neuen Funktionen seit v0.2.0-beta stehen in RELEASES.json unter 0.3.0-beta. Paket und vier Effektmanifeste verwenden diese Entwicklungsversion. Website und README beziehen sie aus package.json. Bei der Freigabe ZIP, WASM, Pruefsummen und Katalog neu erzeugen, testen und erst nach dem Upload PUBLISHED_VERSION, README-Downloads, Highlights und Handbuecher aktualisieren.

## 06.12.2026 – 0.4.0-beta, erster nativer Effekt

0.3.0-beta ist ein lokaler Zwischenstand. Öffentlich bleibt der Download v0.2.0-beta. Der optionale Windows-x64-Effekt nutzt das [Helper-Protokoll 1](https://github.com/storytold/effectcraft/blob/main/docs/external-helpers.md). EffectCraft startet den C#-Prozess, der die Rust-DLL aufruft. Eigene ID de.dongleware.ecs3d.local.native für parallelen Betrieb mit WASM. Beide nutzen local.rs. Nativ wird das Suchgitter auf bis zu acht Threads verteilt. Ein Geschwindigkeitsgewinn einschließlich Bildtransfer ist noch zu messen.

- Voraussetzungen sind Rust stable x64 MSVC mit Linker und .NET Framework 4.x. µGulp nativePlugin baut nach dist/native. installNative baut und kopiert EXE, DLL und local.json nach %APPDATA%/EffectCraft/helpers/ECS3D. Vor Updates EffectCraft schließen.
- In EffectCraft „Effect > Scan for Effect Helpers“ aufrufen. „ECS3D Local Match Native“ auf die vollständige verschachtelte SBS-Ebene anwenden, links Referenz, rechts Ziel. Für geometrische Korrekturen den vertikalen Korrekturanteil erhöhen. Bei erneutem Start bei Bedarf erneut scannen. Der separate Helper wird außerhalb des WASM-Katalogpakets installiert.
- Prüfung mit gulp plugin, gulp nativePlugin und node tools/check-native.mjs. Synthetisches versetztes Paar, WASM-Vergleich, Dateigrenzen und Fehlerbehandlung bestanden. Installation im isolierten Profil, Scan, Effektanwendung und 1920×1080-Demovorschau mit EffectCraft CLI 0.26.0 geprüft.
- Als Nächstes echte Stereoaufnahmen vermessen, Laufzeiten vergleichen, Verdeckungsmasken und dichteren Fluss entwickeln. Zeitliche Filterung, Panel-Integration, GPU, erneutes Öffnen und separates natives Release-Paket bleiben offen.

### 06.12.2026 – Panel, Tiefenkanten und Downloadstatistik

- Info → GitHub-Release-Downloads (releaseDownloads) liest die öffentliche REST-API seitenweise. ZIP ist in der Summe aller hochgeladenen Dateien enthalten. Vorabversionen zählen mit. Automatische Quellarchive und eindeutige Nutzer sind darüber nicht erfasst. Test mit simulierten Seiten bestanden, Live-Zugriff hier durch EACCES blockiert.
- Setup aktualisiert das Panel und WASM. installNative installiert zusätzlich den Helper. Im Analyse-Tab lokalen Abgleich aktivieren und optional Native wählen. Neue Bereiche verwenden die Auswahl. Vorhandene Ebenen beider Typen bleiben einschließlich Masken und Keyframes erhalten. Gemischte Bereiche im Modell getestet. Interaktiven Ablauf im Host noch prüfen.
- Protect depth edges (%) reduziert bei widersprüchlichen horizontalen Disparitäten die lokale Korrektur. Standard 0 für bestehende Projekte. Verfügbar in WASM und DLL. Vollständige Verdeckungserkennung, dichter Fluss, zeitliche Filterung und GPU bleiben offen.
- Vergleich mit node tools/benchmark-native.mjs links.mp4 rechts.mp4 [SekundeLinks SekundeRechts]. FFMPEG kann den Programmpfad setzen. ECS3D_EDGE_PROTECTION wählt 0 bis 100. Je ein Bild bei Sekunde 1 aus CHD und SANY, 640×360 pro Auge, Median aus fünf warmen Durchläufen inklusive Bildtransfer, ohne Dekodierung. Bei 0 Prozent nativ/WASM 27,04/39,96 ms und 28,98/56,49 ms. Bei 100 Prozent 27,57/41,61 und 28,78/60,97 ms. Alle Ausgaben je Einstellung pixelgleich zwischen den Implementierungen. Synchronität und visuelle Qualität separat beurteilen.

### 06.12.2026 – dichter nativer Abgleich und zeitliche Stabilisierung

Stand 0.4.0-beta. Die drei zusätzlichen Parameter entstehen beim Task nativePlugin im nativen Manifest. installNative erneut ausführen und Effect > Scan for Effect Helpers wählen. Im Analyse-Tab lokalen Abgleich und Native aktivieren. Bestehende WASM-Ebenen werden beibehalten. Neue Parameter stehen in den Effektsteuerungen der nativen Einstellungsebene. Standardwerte erhalten das bisherige Verhalten.

- Flow sampling → Every analysis pixel misst für jedes Pixel des verkleinerten Analysebildes (maximal 400 Pixel Breite je Auge) bidirektionale Blockkorrespondenzen mit Lucas-Kanade-Verfeinerung. Fehlerhafte Punkte werden verworfen. Die Ausgabe interpoliert auf die Zielauflösung. Höherer CPU-Aufwand als bei grobem Raster.
- Protect occlusions (%) prüft die subpixelgenaue Rückprojektion und lokale Farbabweichungen. Wahrscheinliche Verdeckungen erhalten geringere Gewichte. Das ist eine Schätzung und kann feine Strukturen oder Reflexionen mit erfassen.
- Temporal smoothing (%) fordert per input_at ein Nachbarbild je Richtung an, sofern vorhanden. Getrennte Bewegungssuche in beiden Augen (±4 Analysepixel), Rückprüfung, Stereo- und Sprungprüfung. Bei weniger als 20 % verfolgbaren Korrespondenzen entfällt das betreffende Nachbarbild. Glättet Höhenversatz und lokale Farbparameter. Horizontale Disparität und linkes Auge bleiben erhalten. Für sichtbare Höhenkorrektur Local vertical alignment (%) über null einstellen. Keine Abhängigkeit von der Abspielreihenfolge.
- Test mit rustc --test local.rs, tools/check-native.mjs und isoliertem EffectCraft 0.26.0. Host-Trace bei explizitem Scan bestätigt beide input_at-Aufrufe und Rückgabe. Bei separaten CLI-Prozessen die Helper-Erkennung jeweils prüfen. Drei Videobilder je CHD/SANY bei 640×360 pro Auge über das Protokoll getestet. Alle Werte endlich, Referenzauge identisch. Vergleich ist ein Funktionstest. Visuelle Langzeitprüfung, Export mit erneut geöffnetem Projekt, privates GoPro-Material, unabhängige Restfehlermessung, GPU und natives Release-Paket bleiben offen.

### 06.12.2026 – Direct3D 11 und Windows-Installer für 0.4.0-beta

- Native Einstellung Matching processor. Auto nutzt die GPU bei Every analysis pixel und fällt bei fehlgeschlagener Initialisierung oder Verarbeitung auf CPU zurück. CPU erzwingt den bisherigen Pfad. GPU verlangt Direct3D 11 und meldet Fehler. Der Shader übernimmt die bidirektionale Suche. Subpixelverfeinerung, Verdeckungsschutz und zeitliche Glättung laufen weiterhin auf der CPU.
- Build benötigt zusätzlich Visual Studio C++ x64 Build Tools und Windows SDK mit fxc. Shader und statische Laufzeit sind in der Rust-DLL enthalten. Test mit node tools/check-native.mjs --gpu. Für tools/benchmark-native.mjs ECS3D_BENCH_GPU=1 setzen. RTX 4080 Laptop, 640×360 je Auge, dichter Abgleich mit Verdeckungsschutz, fünf warme Läufe inklusive Bildtransfer. CHD CPU 132,03 ms, GPU 50,96 ms. SANY CPU 190,90 ms, GPU 54,75 ms. Maximale absolute Kanalabweichung unter 0,001. Andere GPU-Treiber und längere Sequenzen noch prüfen.
- µGulp nativeInstaller erzeugt unter dist/native ein unsigniertes Windows-x64-Setup und eine SHA-256-Datei. Effekt, Helper, Panel, Lizenz und vier WASM-Module werden pro Benutzer installiert. Voraussetzung Windows x64 mit .NET Framework 4.x und EffectCraft. Vor Update EffectCraft schließen, danach Effect > Scan for Effect Helpers und Window > ECS3D. --quiet für automatisierte Tests. Installation, Update, Rollback, Panel und Helper im isolierten Profil geprüft.
- libraryPrepare übernimmt das Setup in die Release-Assets und SHA256SUMS. Für die spätere Prüfung den exakten Release-Build archivieren, da ein erneuter EXE-Build andere Bytes erzeugen kann. Vor Veröffentlichung Signierung prüfen. GPU und Installer sind lokal implementiert.

### 06.12.2026 – Installation, Handbücher und µGulp

- 14 Aufgaben in der Standardansicht. Advanced blendet einzelne Builds, Diagnosen, Katalog und Webmaster-Werkzeuge ein. CLI-Aufrufe bleiben verfügbar. Versionsbezogene Anzeigenamen verwenden <version/> aus den Projektmetadaten.
- installNative prüft den nativen Build und installiert ausschließlich abweichende Helper-Dateien. installAll baut das Windows-Setup und öffnet es. setup bleibt für WASM und Panel verfügbar. dist/native/cache enthält lokale Prüfsummen für Eingaben, Build-Rezept und Ausgaben. Ein zweiter Lauf übersprang alle Compiler. Eine im Testprofil veränderte local.json wurde einzeln repariert.
- libraryPrepare erzeugt und prüft beide Pakete. libraryDraft führt die Vorbereitung selbst aus und lädt EXE, ZIP, WASM und SHA256SUMS als Vorabentwurf hoch. Vorher main committen und pushen. Auf GitHub anschließend Publish release wählen. Die Katalogvalidierung und Einreichung laufen separat über Advanced. Nach Veröffentlichung öffentliche Downloadverweise umstellen.
- Git enthält die Quellen. dist/native und dist/library sind ignoriert. Ein Push veröffentlicht keine Binärdateien. GitHub-API in dieser Umgebung gesperrt. 0.4.0 lokal vorbereitet.
- Installationskapitel in die vorhandene deutsche Word-Quelle eingefügt. Alle bisherigen Absätze, Layoutteile und +++VERSION+++ erhalten. Bestehende Übersetzungen um das Kapitel ergänzt. Acht Word- und PDF-Ausgaben mit LibreOffice GulpHelper.API_UpdateAndPDFExport aktualisiert und auf Versionsangabe, Installationswege und GPU-Hinweise geprüft.

Der Release-Entwurf prüft vor dem Build und vor dem Upload Branch, Arbeitsbaum, Remote-Commit, Tag und GitHub-Anmeldung. Bei offenen Änderungen zuerst gitCommit und gitPush ausführen.

Aktueller Ablauf: libraryDraft prüft GitHub und main, übernimmt offene Änderungen wie gitCommit, baut und testet beide Pakete, pusht bei Bedarf und erstellt oder aktualisiert den unveröffentlichten Entwurf. Manuelle Release-Texte bleiben erhalten. Veröffentlichung über Publish release. Einzelne Git-Tasks unter Advanced.

## 06.12.2026 – Entwicklung 0.5.0-beta

- Reiter Prüfung misst die vertikale Abweichung auf einem eigenen Raster vor und nach der Korrektur. Optional nach der Bereichsanalyse starten. Der Sprung führt zum größten gemessenen P95. Die Punktmengen können abweichen. Stichproben erfassen keine Fehler zwischen den Messzeiten.
- EffectCraft CLI, Abstand 5 s, CHD bei 50 % Analyseauflösung: 6 gültige Stichproben, maximaler Ausgabe-P95 4,44 px bei Bild 360. Engere Stichprobe bei Bild 7 zeigte eine Verschlechterung. SANY zeigte identische Werte an mehreren Stellen. Als Nächstes aktive Korrektur und Ebenenzuordnung dort prüfen, danach private GoPro-Aufnahmen und längere Exporte testen.
- Website und README verwenden website/release.json für öffentliche Downloads. GitHub Actions prüft bei neueren Releases ZIP und Setup gegen SHA256SUMS und aktualisiert main. Danach lokal git pull ausführen. Bei älteren Tags ggf. Website-Workflow auf main manuell starten. Letzter lokal hinterlegter öffentlicher Stand 0.2.0-beta. Veröffentlichung von 0.4.0-beta (f50a1af) auf GitHub prüfen. Pakete je Version unter dist/library/v*/assets.
- Offen sind der Live-Test des Workflows, die Bedienprüfung im Panel und die Erweiterung der Handbücher (Stand 0.4) für die Prüfung. Manuelles Word-Layout erhalten. Katalogeinreichung erst nach Freigabe.

### Nachtrag zur Höhenjustage
SANY enthält neutrale Geometrieregler. Das erklärt den identischen Ausgangsbefund. Die Modellwahl ist für neue Einstellungen aktiv. Sie testet zusätzlich je Modell eine medianbasierte Höhenkorrektur vor der perspektivischen Division. Gesperrte Höhe bleibt erhalten. Gespeicherte Profile können die Modellwahl deaktivieren.
CLI-Test bei 0/5/10 s mit temporären Regler-Keyframes, Analyse 50 %, unabhängige Ausgabemessung 100 %: SANY mittlerer absoluter Höhenfehler 12,02/12,31/12,82 auf 0,97/1,35/1,73 px. Gewählt wurden projektiv, starr und reine Höhe. Somit kein isolierter Nachweis eines Vorteils der zusätzlichen Modellvarianten. CHD-Auto behielt bei allen drei Stichproben die Ausgangslösung. Bestehende Korrekturen im Projekt berücksichtigen. Synthetischer Perspektivtest mit 8 px Versatz und gesperrter Höhe bestanden. Beispielprojekte unverändert. Offen: Vergleich über ganze Sequenzen einschließlich zeitlicher Stabilität bei Modellwechseln.
README zeigt oben die Quellversion aus package.json und den separat veröffentlichten Download. libraryDraft erstellt einen Entwurf. Erst Publish release macht die Pakete öffentlich.
Website: Push auf main löst Pages aus. websitePublish startet den Workflow für GitHub main erneut, auch bei lokalen Änderungen. websitePreview und websiteBuild zeigen vorhandene lokale EXE und ZIP der Quellversion. Fehlen Pakete, gilt der veröffentlichte Stand. Nach einem öffentlichen Build die lokale Vorschau erneut starten.

## 06.12.2026 – Abschlussarbeiten 0.5.0 Beta
- Alle acht DOCX/PDF mit Kapitel zur Prüfung, P50/P95 und Stichproben aktualisiert. Deutsche Vorlage mit bestehenden Formatierungen erweitert. Versionsplatzhalter auch im Installationstext. LibreOffice-Felder und PDF per Makro aktualisiert. PDF-Text aller Sprachen geprüft.
- Pages baut nur einmal in downloads inklusive Verifikationstags, übergibt das Artefakt an publish. Actions auf Node-24-Generation aktualisiert. Die Wartezeit beim eigentlichen Pages-Deployment hängt von GitHub ab. Live-Lauf und öffentlicher Release-Status noch prüfen.
- Vorarbeit zur zeitlichen Stabilität in 0.5: bei aktivierter Geometrieglättung bis zu acht Schritte für die zulässige Mischung mit dem Vorwert. Fehlerschranken beziehen sich auf die ungeglättete Lösung. Synthetisch 0,24946 px bei 0,25 px Grenze, keine Übernahme bei Schnitt oder gesperrter Höhe. Für 0.6 längere Sequenzen und Modellwechsel quantitativ prüfen. Vor Veröffentlichung Entwurf mit neu gebauten Paketen aktualisieren. Bei bereits veröffentlichtem Tag neue Version verwenden.
Windows: Hintergrundbefehle im Gulpfile mit windowsHide starten. Interaktives Setup sichtbar lassen. Herkunft der beobachteten leeren Fenster nicht eindeutig ermittelt.
Website und README zeigen eine gemeinsame Highlight-Liste für den Quellstand. Ohne passendes verifiziertes Release führt der Download zur Release-Übersicht. Mit passendem Release direkte EXE/ZIP-Links. Beide Fälle lokal getestet.
Verbindlicher Release-Ablauf ab 06.12.: libraryPublish ersetzt libraryDraft. Ein Aufruf übernimmt Commit, Build, Tests, Push, Upload, SHA-256-Abgleich und öffentliche Freigabe. Vorhandene Entwürfe desselben Tags werden fortgesetzt. Beta bleibt öffentlich als prerelease markiert. Bereits veröffentlichte Tags benötigen bei Änderungen eine neue Version. Website und README zeigen einheitlich die Projektversion. Vier GitHub-Szenarien simuliert, Live-Test offen.
Korrektur: package.json ist die einzige Website-Version. website/release.json und automatischer Bot-Commit entfallen. Bei fehlendem Paket zeigt Pages die Release-Übersicht. Nach Deployment prüft der Workflow den SHA-256 der öffentlich ausgelieferten Startseite. Push auf main genügt.
libraryPublish erkennt vorhandene öffentliche Tags. Bei Website-, Dokumentations- und Verwaltungsänderungen prüft der Task die Website und pusht main. Ohne neuen Commit startet er Pages erneut. Änderungen an Plugin-Dateien gegenüber dem veröffentlichten Tag erfordern eine neue Version. Szenarien mit simuliertem GitHub und lokalem Git-Vergleich geprüft.
Der frühere Pages-Bot hat bf66c04 mit bereits übernommenem README und veralteter website/release.json erzeugt. libraryPublish integriert diesen Sonderfall automatisch nach Inhaltsvergleich. Merge und Push mit den tatsächlichen Git-Ständen in isolierten lokalen Repositories erfolgreich getestet.

## 0.7.0 Beta – Stapelverarbeitung

Neue Pakete für den Stapeldialog und die gemeinsame Verarbeitung über µGulp. Das Gulpfile nutzt gulp-mu-gulp-api als Entwicklungsabhängigkeit. Für die Installation in EffectCraft genügt das ZIP oder das Windows-Setup. Im SANY-Beispiel die beiden Videopfade vor der Veröffentlichung relativ zur Projektdatei halten.

## 0.6.1 Beta – Bedienung und Fehlerkorrekturen

Die Zeitfelder zeigen den ausgewählten Bereich in Sekunden mit exklusivem Ende. Für globale Konvergenz den Bereich „Gesamte Analyse“ wählen und „Konvergenzkurve im gewählten Bereich verschieben“ aktivieren. Bestehende Keys werden direkt geändert, konstante Werte bleiben statisch. Teilbereiche können zusätzliche Randpunkte benötigen. „Paar anzeigen“ öffnet die Punktregler beider Augen. Der Tracking-Zähler steht in einer eigenen Zeile. README-Highlights werden aus RELEASES.json und den Gulp-Übersetzungen erzeugt.

## 0.6.0 Beta - Local Match
Referenzzugriff bilinear in vormultipliziertem RGBA, begrenzt auf das Referenzauge. Die bisherige Ganzzahlrundung nach der Subpixelsuche entfällt. Regressionstest für Alpha und SBS-Grenze. Rust-Tests, WASM/DLL-Vergleich, GPU-Test und Paketbau bestanden.
Kontrollversuch gegen WASM 0.5: SANY0012 und CHD/left bei 0, 5, 10 s auf 320×180, zweites Auge durch lineare Verschiebung um 3,25/3,5/3,75 px erzeugt. Detailtransfer 100 %, übrige Standardwerte. Mittlere absolute RGB-Abweichung zum unveränderten Ziel ohne 10 px Rand: SANY 0,009998 auf 0,003365, CHD 0,002004 auf 0,000805. Synthetische Textur 0,001606 auf 0,001321. Die lineare Erzeugung begünstigt bilineare Abtastung. Offen: echte Verdeckungen, Reflexionen, Flimmern bei Bewegung und Laufzeit im Vollbild vergleichen. Handbücher Stand 0.5. Release 0.6 lokal vorbereitet.

### Local Match – Schutz und Laufzeit
- Protect depth edges dämpft zusätzlich photometrisch unplausible Zuordnungen an Tiefensprüngen. Protect unmatched highlights berücksichtigt auch gleich helle Farbreflexionen. Beide verwenden die lokale Belichtungsvorhersage. Heuristik für widersprüchliche Ansichten, keine getrennte Rekonstruktion transparenter Schichten.
- Native zeitliche Glättung gewichtet Nachbarfarben anhand der geschätzten Schatten- und Lichterkorrektur. Bei starken Unterschieden bleibt die aktuelle Farbkurve erhalten, während die Höhenkorrektur weiter geglättet werden kann.
- Native Ausgabe parallelisiert disjunkte Zielzeilen mit bis zu acht Arbeitsthreads. Referenzzeilen gemeinsam lesbar, keine zusätzliche Vollbildkopie. WASM arbeitet seriell.
- Benchmark tools/benchmark-native.mjs mit ECS3D_BENCH_GPU=1, ECS3D_EDGE_PROTECTION=100, ECS3D_HIGHLIGHT_PROTECTION=100 und ECS3D_BENCH_HEIGHT=1080 bzw. 2160. CHD links/rechts bei 5 s skaliert, Auflösung je Auge. Median von fünf Wiederholungen nach Aufwärmen inklusive Helfer-Dateitransfer, zeitlicher Filter aus. Vorher/nachher in ms: Full HD CPU 362/308, GPU 269/202. UHD CPU 2137/915, GPU 2089/879. Laufzeiten schwanken. Mittlere absolute CPU/GPU-Abweichung nach Änderung unter 0,000001, einzelne UHD-Werte bis 0,019. Hardware RTX 4080 Laptop.
- Offen: längere reale Sequenzen mit Glas, Wasser, Verdeckungen und Kamerabewegung visuell vergleichen, zeitliche Stabilität messen und 0.6-Handbücher ergänzen.

### Nachtrag 0.6.0 – Mischflächen, Direct3D und Filmtest
- Bei aktivem Tiefenkantenschutz prüft Local Match konkurrierende nahe und ferne Zuordnungen. Erklärt eine gewichtete Farbmischung das Ziel besser als beide Einzelwerte, werden Farb-, Detail- und Höhenübertragung reduziert. Das schützt vorhandene Transparenzen. Eine eindeutige Rekonstruktion verdeckter Bildinhalte oder separater Glas- und Hintergrundebenen bleibt offen.
- Direct3D verwendet gleich große Ressourcen je Thread erneut und bündelt kleine Suchläufe. Vertikale Rückabbildung arbeitet streifenweise. Benchmark protokolliert die Helferzeit separat. Letzter CHD-Test in ms (CPU/GPU): Full HD 326/220, davon Helfer 254/144. UHD 875/774, davon Helfer 583/497. Vorlauf UHD 939/962, daher keine gesicherte Beschleunigung in UHD. Der zusätzliche Datentransfer im Benchmark gehört nicht zwingend zur EffectCraft-Wiedergabe.
- SANY-Test: beide Quellen ab Start, rechte Testansicht um vier Pixel nach oben versetzt, 320×180 je Auge, 12 fps, 216 Paare. Native GPU, dichtes Raster, Schutz 100 %, Detail 50 %, Höhe 80 %. Zeitfilter 0/80 %. Referenzauge unverändert und alle Werte endlich. Verhältnis der aufsummierten absoluten zeitlichen Änderung des Korrektursignals 0,999955. Kein relevanter Rückgang in dieser Stichprobe. Stichproben visuell geprüft. Lokaler Vergleich unter dist/native/SANY-Local-Match-comparison.mp4 (links Eingang rechts Ergebnis desselben Auges). Weitere Prüfung mit synchronisiertem Glas-/Spiegelmaterial und längeren Sequenzen in Originalauflösung offen.
- Acht Handbücher auf 0.6 aktualisiert, vorhandenes Kapitel zum lokalen Abgleich ergänzt, deutsche Quellvorlage mit Versionsplatzhaltern erhalten. PDF-Text geprüft.
SANY-Diagnose: Das gespeicherte Demo startet beide Quellen bei Frame 0. Fünf Bewegungsfenster ergeben R minus L = -4 (links 4, rechts 0). Über 1055 Bildwechsel sank die mediane horizontale Bewegungsdifferenz im oberen Bildbereich von 0,189 auf 0,053 px. Vertikal 0,073 auf 0,064 px. Nach Sync schwankt der mediane Höhenversatz oben bis Sekunde 13 um 12 px und ab Sekunde 14 um 10 px. Wechselnde Messpunkte erlauben keine eindeutige Aussage über das Rig. Lokale Vergleichskopie dist/native/SANY-Sync.ecproj mit fester Höhe -12,5 px und Rot-Cyan-Vorschau. Für die weitere Entwicklung stabile Hintergrundpunkte über die Zeit verfolgen und Geometrie szenenweise gemeinsam schätzen.
Panel-Reihenfolge: Analyse folgt direkt auf Videos, danach Geometrie. Die Reiterauswahl arbeitet mit Objektreferenzen. Der im Screenshot sichtbare TypeError benötigt zur Reproduktion die auslösende Aktion.
Punkte-Fehler reproduziert: Im SANY-Autosave fehlte ECS3D Blue offset auf der verknüpften Vorschau-Steuerung. AlignmentTarget rekonstruiert fehlende, eindeutig verknüpfte Regler aus dem Quellwert bzw. linearen Quellkeys. Bestehende Regler bleiben erhalten. Kopie dist/native/SANY-Repaired.ecproj nach erneutem Öffnen geprüft: Frame 494, 275 Paare, P95 0,69 px. Änderungen ausschließlich am verlorenen Regler lassen sich nur soweit aus der Quelle wiederherstellen, wie dort gespeichert.

## ECS3D 0.8 – Plattformpakete

Windows verwendet Direct3D 11. Für macOS und Linux baut der Workflow native.yml den .NET-Helfer und die Rust-Bibliothek mit wgpu (Metal bzw. Vulkan). Die Windows-HLSL- und WGSL-Suche bei Änderungen gemeinsam prüfen. Auto fällt auf CPU zurück. Der Linux-Test mit Software-Vulkan prüft den Shader, die Hardwareleistung muss separat gemessen werden.

libraryPublish wartet auf den Build desselben Commits und übernimmt PKG, DEB und TAR.GZ vor der Prüfsummenbildung und Freigabe. Die Dateinamen stehen in website/packages.mjs. Das macOS-Paket ist unsigniert. Nach der DEB-Installation pro Benutzer ecs3d-install ausführen. Vor der ersten Freigabe die GitHub-Runner und die Installation in EffectCraft auf den Zielsystemen prüfen.
