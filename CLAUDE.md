# ECS3D

examples/CHD/CHD.ecproj mit EffectCraft 0.24.1 erstellt. CHD Stereo enthält Left und Right als getrennte Ebenen. CHD Overlay 50% verwendet dieselbe Komposition zweimal versetzt. Korrekturen an Right in CHD Stereo durchführen. Beide Ansichten funktionieren ohne Zusatzplugin. Nach erneutem Speichern die Medienpfade auf left.mp4 und right.mp4 relativ zur Projektdatei prüfen, da der Host absolute Pfade schreibt. Beide Kompositionen aus verschobenem Ordner bei Frame 0, 240 und 481 per CLI getestet.

Einziges Git-Beispiel ist das CHD-Stereopaar unter examples/CHD (left.mp4, right.mp4). Quelle: AES3D S3D Resources/templates/{{template}}_CHD_l.mov und _r.mov. Beide Augen mit Lanczos auf 1448 × 540 verkleinert, H.264 CRF 24, preset slow, 482 Bilder bei 24 fps. Für Messungen in Originalauflösung die externen MOV-Dateien verwenden.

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
Nach der globalen Justage sucht der Effekt pro Bild korrespondierende Blöcke in beiden Richtungen, verwirft unsichere Treffer und interpoliert lokale RGB-Korrekturen. Die Disparität steuert die Referenzabtastung. Detailübernahme ist optional und kann Doppelkonturen erzeugen. Region und weiche Kante begrenzen die Wirkung. View zur Ausgabe auf Result stellen. Keine zeitliche Stabilisierung oder Rekonstruktion verdeckter Flächen. Bedienung über Effect Controls. Praxistest mit Film und 4K-Messung offen.

Im Analyse-Tab ist „Lokalen Stereoabgleich anwenden“ standardmäßig aus. Bei neuer und gespeicherter Analyse erzeugt die Option direkt in der SBS-Komposition zeitlich begrenzte Einstellungsebenen für Lücken. Bestehende Bereiche behalten ihre Einstellungen. Der Effekt arbeitet beim Rendern. Die obige manuelle Einrichtung ist alternativ möglich. Das Panel zählt die Schlüssel der zwölf Hauptregler einschließlich Schutzpunkten. Nach jedem Schreiben prüft das Panel die Schlüsselzeit.

## Gemeinsame Stereo-Vorschau
µGulp setup baut und installiert auch ECS3DPreview.wasm aus preview.rs und preview.json. Eine wiederverwendete Komposition mit Kommentar ECS3D.preview.v1 verschachtelt die vollständige SBS-Quelle (Right rechts). Der Vorschau-Effekt schreibt die Ansicht in die linke Hälfte, die Komposition beschneidet auf Einzelaugenformat. Full wird für die Kontrolle eingepasst. Die Auswahl und Augenvertauschung sind Ansichtsparameter. Für zeilen- und spaltenweise Kontrolle volle Auflösung verwenden.
Die Analyse belässt die aktive Ansicht und setzt Kompositionsmarken an den tatsächlichen Schlüsselzeiten im Arbeitsbereich. Fremde Marken haben Vorrang. Marken sind Navigationshilfen. Änderungen an den nativen Kurven erfolgen zentral auf Right. Nach externen Änderungen Marken im Analyse-Tab aktualisieren. Vor/Zurück liest die echten Schlüssel und aktualisiert Regler sowie Abspielkopf.
In CHD Anaglyph und CHD Overlay 50% schaltet das Panel direkt im aktiven Tab um. Eine zusätzliche Vorschau-Ebene wird für die ursprüngliche Ansicht ohne Augentausch deaktiviert. Die gewählte Darstellung wirkt auch beim Rendern dieser Komposition. Aus CHD Stereo öffnet sich weiterhin die gemeinsame Vorschau.
