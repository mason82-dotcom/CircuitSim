# CircuitSim

Unabhängiger elektronischer Schaltungssimulator auf Basis von [CircuitJS1](https://github.com/pfalstad/circuitjs1). Kein Fork des nicht veröffentlichten VoltSim-Anwendungscodes.

## Start unter Debian / Linux

Voraussetzungen: Git, Node.js 22 (mindestens 22.12), npm, Python 3, Internet für Erstbuild.

```sh
bash scripts/build.sh
bash scripts/serve.sh
```

Browser: http://127.0.0.1:8080/ . Der Server bindet standardmäßig nur an Loopback; kein Produktionsserver. Für entfernten Zugriff SSH-Portweiterleitung verwenden.

## Architektur

- Engine: CircuitJS1, festgeschrieben in `upstream.lock`; Quellcode wird in ein ignoriertes Arbeitsverzeichnis geladen.
- Eigenes UI: `web/index.html`, mit Start/Stopp, Import/Export und Momentanwerten über die öffentliche JS-Schnittstelle.
- Messwerte: vorzeichenbehaftete SI-Einheiten; virtuelle zeitgewichtete RMS-, Mittelwert-, Leistungs- und Kurvenmessung für ausgewählte Zweipole.
- Tests: `node --test tests/*.test.mjs`, zusätzlich Upstream-Unit-Tests und Produktionsbuild in CI.
- Import: CircuitJS-Textformat, nicht das offizielle VoltSim-Format.

## Lizenz

GPL-2.0-or-later; siehe COPYING. CircuitJS1 von Paul Falstad, Iain Sharp und weiteren Mitwirkenden; sämtliche Upstream-Lizenzhinweise bleiben erhalten. Bei Weitergabe des Builds ist der entsprechende Quellcode einschließlich Build-Skripten bereitzustellen. Der Build übernimmt die Upstream-Lizenz in das Ausgabe-Verzeichnis.

## Status

Entwicklerversion 0.2.45-dev, keine veröffentlichte Version. Stand `main` ef0fc08 ([CI-Lauf 52555704103](https://github.com/mason82-dotcom/CircuitSim/actions/runs/52555704103)): Web-Build, 74 Browser-Abnahmegruppen (inzwischen 76) in vier Teilläufen, Beispielkatalog, Android-Debug-APK mit Signatur- und Lint-Prüfung sowie Emulatortests auf API 36 und 37 bestanden. Halbleitermodelle werden in eigenen Workflows gegen ngspice verglichen.

Offen: Abnahme auf einem echten Android-Gerät (Touch, Dateidialog des Herstellers, Drehung), Audio und Sensoren. Touch-Viewport-Tests im Browser ersetzen keinen Gerätetest. Keine Freigabe für sicherheitskritische elektrische Auslegung. Einzelheiten: `docs/acceptance.md` und `docs/android-acceptance.md`.

## Handy-Ansicht

Bis 850 px Breite oder 500 px Höhe gilt die kompakte Ansicht: Kopfleiste in einer Zeile (ein Start/Stopp-Knopf, Status, „Menü“ mit Export, Import, Messwerte-CSV und Referenzschaltungen), der Editor füllt den Bildschirm, unten liegt eine Reiterleiste mit Messen, Bauteile, Beispiele, Projekte und Labor. Ein Reiter klappt seinen Bereich als Panel über dem Editor auf; erneutes Antippen, „Schließen“ oder Escape klappt es zu. Nach dem Laden eines Beispiels oder Projekts und beim Platzieren eines Bauteils schließt das Panel von selbst. „Labor“ fasst Modellwerkbank und Originaldaten-Archiv zusammen. Im Querformat steht das Panel rechts. Fehler- und Dateimeldungen erscheinen unter der Kopfleiste. Die breite Ansicht ist unverändert. Am echten Gerät nicht geprüft.

## Referenzschaltungen

DC-Spannungsteiler, RC-Ladevorgang und 50-Hz-Sinus sind im Menü direkt ladbar. Die Browser-Testpipeline prüft Messwerte, Export, Import und responsives Layout; Ergebnisse werden als JSON-Artefakt gespeichert. Für lokale Browser-Tests: `cd .engine/ts && npx playwright install chromium`, danach am Repo-Root bei laufendem Server `node tests/browser.mjs`.

## Messgeräte und Projekte

Messfenster 1–1000 ms Simulationszeit, maximal 200000 Abtastwerte, lineare Interpolation am Fensterende. Effektivwerte enthalten den Gleichanteil; Leistung folgt den Vorzeichen der Engine. Frequenz/Periodendauer aus hysteretischen Nulldurchgängen (mindestens zwei vollständige Perioden); FFT mit Hann-Fenster, DC-Abzug, max. 2048 interpolierten Samples. Peak-Amplitude ist eine Schätzung, kein kalibriertes Messgerät. Lokale Projekte (maximal 30) liegen im Browserprofil; Speicherquota kann vorher erreicht sein. Exportdateien als unabhängige Backups verwenden. Offline-Cache: nach vollständiger Erstinstallation über HTTPS oder localhost kann der Browser die statische Anwendung und Beispiele ohne Netzwerk erneut öffnen. Die UI zeigt die Cache-Bereitschaft; Browser können Cache und lokale Projekte bei Speicherbereinigung löschen. Offline-Cache, Originaldaten-Archiv, VSP-Import und die Prüfsumme eigener SPICE-Bibliotheken brauchen einen sicheren Kontext (HTTPS oder localhost); über eine reine HTTP-Adresse im lokalen Netz stehen sie nicht zur Verfügung. Offline-Kaltstart wird in CI geprüft.

## Android (Entwicklerversion)

Die Android-App enthält die gebaute Engine als lokale WebView-Assets und benötigt keine INTERNET-Berechtigung. Eigenständiges Paket `io.github.mason82dotcom.circuitsim`, minSdk 26, targetSdk 37, Version siehe `android/app/build.gradle`. JDK 17, Gradle 9.6.0, Android SDK 37.0 und Build-Tools 37.0.0. SDK-Installation unter Linux: `bash scripts/android-sdk.sh platform` (verifizierte Google Command-line Tools, Android CLI). Lokaler Build:
```sh
bash scripts/build.sh
cd android
./gradlew :app:assembleDebug :app:assembleDebugAndroidTest   # Gradle-Version und Prüfsumme stehen in gradle/wrapper/gradle-wrapper.properties
```
APK: `android/app/build/outputs/apk/debug/app-debug.apk`. CI baut und prüft Debug-Signatur; Emulator-Tests auf API 36 und 37, optional API 38 via workflow_dispatch. kein veröffentlichter Release-Key. Dateiimport und Export im Zusatzpanel über Android Storage Access Framework mit asynchronem ContentResolver-Zugriff, 2 MiB Importlimit, striktem UTF-8 und 32 MiB Exportlimit. Instrumentation prüft echte Provider-Dateiinhalte mit simuliertem Picker-Ergebnis; der OEM-Dateidialog bleibt separat zu testen. Upstream-interne Download-/Audio-Funktionen noch nicht auf Android validiert. Der Instrumentationstest wird in CI ausgeführt und kann auf einem angeschlossenen Gerät mit `gradle :app:connectedDebugAndroidTest` ausgeführt.

Release-APK: Der Schlüssel liegt außerhalb des Repositorys und kommt nur über die Umgebung (`CIRCUITSIM_KEYSTORE`, `CIRCUITSIM_KEYSTORE_PASSWORD`, optional `CIRCUITSIM_KEY_ALIAS`, `CIRCUITSIM_KEY_PASSWORD`). `gradle :app:assembleRelease` erzeugt `android/app/build/outputs/apk/release/app-release.apk`; ohne Schlüssel bricht der Build ab. `-PcircuitsimTestBuildType=release` mit `:app:assembleReleaseAndroidTest` baut die Instrumentierungstests gegen die Release-Variante (der Dokument-Test braucht den Debug-Provider und läuft dort nicht). Die CI baut weiterhin nur die Debug-Variante. Updates über eine installierte App gehen nur mit demselben Schlüssel.

Lokale Projekte sind nicht für Cloud-Backup oder Geräteübertragung vorgesehen. Unabhängige Projektdateien exportieren.

Automatische Sicherung: Die bearbeitete Schaltung wird alle 5 s sowie beim Verlassen der Seite im lokalen Speicher abgelegt (max. 2 MiB). Nach Neuladen, Absturz oder App-Neustart bietet eine Leiste „Wiederherstellen“ oder „Verwerfen“ an; es wird nichts ungefragt ersetzt. Eine unveränderte Startschaltung wird nicht angeboten. Kann die Sicherung nicht geschrieben werden (Speicher voll oder gesperrt), erscheint ein Hinweis. Die Sicherung ersetzt weder Projekte noch Exportdateien; Messdaten und Simulationszustand gehören nicht dazu. Android: Wechsel von Dunkelmodus, Schriftgröße, Anzeigegröße oder Sprache starten die Ansicht nicht mehr neu.

Projektbackup: versioniertes JSON mit allen Projekten und den Galerie-Favoriten, max. 32 MiB, Merge ohne Überschreiben; Namenskonflikte werden vor dem Schreiben abgelehnt. Ältere Backups ohne Favoriten bleiben lesbar. Android verwendet dieselbe native Dateischnittstelle.

Vierkanal-Oszilloskop: synchrone Spannungsdifferenzen an 1–4 Zweipolen, 1–1000 ms, Einzelaufnahme oder Dauerlauf mit Sofortstart oder CH1-Flankentrigger (steigend/fallend, einstellbarer Pegel), Vortrigger 0–90 % des Fensters, lineare Interpolation an Fensteranfang, Trigger und Fensterende, gemeinsamer Maßstab und CSV (Zeit ab Trigger). Zwei Messcursor A/B mit Zeit, Δt, 1/Δt sowie Wert und Differenz je Kanal. Dauerlauf nimmt Bild um Bild auf und endet bei „Stopp“, Schaltungsänderung oder ausbleibendem Trigger; keine Mittelung, kein Rollmodus, keine automatische Knotenspannungsmessung. Einzelmessgerät und Mehrkanaloszilloskop dürfen nicht gleichzeitig aufnehmen. Unit- und Browserabnahme vorbereitet.

Sweep & Bode-Diagramm: Parameter-Sweep über Widerstand, Kapazität, Induktivität, Quellenwerte (Spannung, Strom, Frequenz, Gleichanteil) oder Potentiometerstellung, 2–201 Punkte linear oder logarithmisch, je Punkt Mittelwert, Effektivwert, Minimum, Maximum und Spitze-Spitze von Spannung oder Strom an einer Messstelle. Bode-Diagramm: Frequenz einer Sinusquelle wird durchgestimmt, Betrag in dB und Phase der Messstelle bezogen auf die Quellenspannung, −3-dB-Frequenzen interpoliert. Beides rechnet im Zeitbereich (je Punkt ein neuer Lauf, 200 Schritte je Periode, Einschwingprüfung über aufeinanderfolgende Fenster), keine Kleinsignalanalyse; bei nichtlinearen Schaltungen zählt die Grundschwingung. Die Schaltung wird danach wiederhergestellt. CSV-Export.

Gemerkte Einstellungen: Fenster, Trigger, Pegel, Vortrigger und Messcursor des Oszilloskops sowie Art, Bereich, Punkte, Teilung, Messgröße, Zeiten und Kurve des Sweeps bleiben im lokalen Speicher des Geräts erhalten. Kanäle, Parameter und Messstelle gehören zur Schaltung und werden nicht gemerkt; ein gemerkter Sweep-Bereich gilt nur wieder für dieselbe Art von Parameter. Nicht Teil des Projektbackups.

## Vollständiger Beispielkatalog

Alle 373 Schaltplandateien der gepinnten CircuitJS1-Version (367 Menüeinträge, 366 unterschiedliche gelistete Dateien, sieben technische/nicht gelistete) plus drei eigene Referenzschaltungen. Der Build inventarisiert Kategorien, Aliase, Format, Datensatztypen, Dateigröße und SHA-256, vergleicht jede Datei mit dem Upstream und integriert den Katalog in den Offline-Cache und die APK. Separater CI-Job prüft jede Datei auf Import und erneuten Export; dies ersetzt keine vollständige elektrische Validierung oder interaktive Tests. VoltSim-Funktionsanalogien sind eigenständige GPL-Schaltungen aus CircuitJS1, nicht die proprietären Originaldateien. Siehe docs/voltsim-examples.md.

Offline-Galerie: Karten mit lokal erzeugten vereinfachten Layoutvorschauen, Suche, Kategorie-/Herkunftsfilter, Favoriten im lokalen Speicher und direkter Schaltungsimport. 376 gebündelte Schaltungen; kein VoltSim-Serverzugriff. Listenansicht bleibt verfügbar. Favoriten werden im Projektbackup mitgesichert.

Galerievorschau mit vereinfachten Standardsymbolen für R/C/L/D/Spannungsquelle/Masse und originalen XML-Leitungsverläufen; komplexe Bauteile weiterhin generisch. Keine exakte Netzlistenvisualisierung.

Technische Galerieinformationen: deutsche Kategorie für alle Beispiele, 15 individuell verfasste Erläuterungen mit theoretischen Sollwerten, sonst Kategoriehinweise; Datensatzinventar statt ungeprüfter Bauteilzählung. Numerische CI-Prüfung der Upstream-Schaltungen Ohmsches Gesetz, Spannungsteiler und Wheatstone-Brücke ergänzt.

Originaldaten-Archiv: eigene/freigegebene Exportdateien lokal und bytegenau speichern, SHA-256, Quellangabe, Containererkennung und binärer Re-Export. Keine Originaldaten der VoltSim-Online-Galerie vorinstalliert; unbekannte Formate nicht simulierbar. Archiv separat sichern.

Originalarchiv: KiCad-Schaltplananalyse (Symbole, Werte, Positionen, Leitungen, Knoten und Labels). VoltSim 1.0.6 unterstützt laut Hersteller KiCad-Export. Keine automatische Schaltungskonvertierung; Hierarchie, Pins und Netzzuordnung nicht rekonstruiert. Tests mit selbst erstellten Fixtures.

VSP-Schema 1 / Serialisierung 1 erkannt; lokaler Decoder mit ausdrücklich bereitgestelltem autorisiertem Schlüssel (kein integrierter Anwendungsschlüssel). Begrenzter Konverter für idealisierte unverzweigte R/L/C-Wechselstromkreise aus entschlüsseltem JSON. Originale bleiben im Archiv; keine automatische Übernahme nicht unterstützter Modelle oder Scope-Konfiguration.

VSP-Geometrieanalyse: geroutete Leitungen einschließlich Zwischenpunkten, Bauteil-/Modellinventar, geometrische Gruppen und Scope-UUIDs. Mehrpolige Bauteile werden als unaufgelöst gekennzeichnet; keine stillschweigende Netzlistenrekonstruktion oder PWM-Motor-Konvertierung.

Experimenteller VSP-OPV-Regler-Adapter: strikte 7-Knoten-Topologie, beobachtete Orientierung und Parameterprüfung. Pin-/Rail-Zuordnung abgeleitet, BJT-Standardmodell und OPV-GBW angenommen. Export nur als Prüfkandidat; keine pauschale Kompatibilitätsfreigabe.

Experimenteller VSP-PWM-Adapter für eine explizite 11-Knoten-Topologie mit NE555, MOSFET, Potentiometer und Motor. Neu angeordnete Netzlabels statt Original-Layout; Pin- und Motorannahmen ausgewiesen. Keine Freilaufdiode ergänzt. Elektrische Originalabnahme offen.

Einheitlicher experimenteller VSP-Import mit Topologieerkennung, direktem Öffnen im pausierten Editor und Konvertierungsbericht (SHA-256, UUID-Ziele, ursprüngliche Scope-Codes). Keine automatische Messgrößenzuordnung oder allgemeine VSP-Kompatibilität.

Experimenteller Passivnetz-Adapter für explizit geerdete R/L/C-Netze mit einer idealen DC-/Sinusquelle und Verzweigungen. Geroutete Leitungen, Knotengruppen und Portzuordnungen im Bericht; mehrdeutige Kreuzungen und offene/getrennte Zweige werden abgelehnt. Keine universelle VSP-Kompatibilität.

Scope-Eigenschaftscodes 0 = Spannung (V), 3 = Strom (A) anhand der bereitgestellten VoltSim-APK 0.3.20.2 nachgewiesen. Konvertierungsbericht zeigt Messgrößen und Einheiten; automatische Aufnahme noch nicht konfiguriert.

Vierkanal-Scope: U/I-Auswahl, getrennte V-/A-Skalen, CSV mit Einheiten, automatische VSP-Kanalzuordnung nach Prüfung der geladenen Engine-Datensätze. Aufnahme wird nicht automatisch gestartet. Unbekannte Zuordnungen bleiben offen.

Synchrone AC-Auswertung am selben Zweipol: P/S/PF im Messfenster, Grundschwingung f, φ, |Z|, R/X, P₁/Q₁/S₁ aus zeitgewichteter Sinusanpassung. Qualitätsgrenzen für Frequenz, Abtastung und Residuum; keine Blindleistungsbehauptung bei nichtstationären/verzerrten Signalen.

Relativer Phasenvergleich für beliebige synchron erfasste Kanäle mit wählbarer Referenz und Qualitätsprüfung (auch reine Stromaufnahmen). Keine Leistungsberechnung über unterschiedliche Messstellen.

Erweitertes VSP-Modellinventar für 26 zusätzliche Datensatztypen, einschließlich JFET/DIAC/Triode, Optokoppler, LED-Matrix, Logikgatter und Netznamen. Netznamen werden als separate Kandidatengruppen dokumentiert, nicht automatisch elektrisch verbunden. Kein Kompatibilitätsversprechen für nicht konvertierte Bauteile.

Experimenteller Relaxationsnetz-Konverter für DIAC- und Funkenstrecken-Originalfamilien. Strenge 6-Knoten-Prüfung, übernommene Schwellenschalter-/LED-Parameter, Modellannahmen und Messgerät-Ersatz dokumentiert. Nur Simulation.

Experimenteller JFET-Vergleichsadapter mit sieben Knoten, expliziter Gate-Source-Verbindung, belastetem Spannungsteiler und zwei Strommesszweigen. Modellannahme Kn=beta und Messgeräte-Idealisierung dokumentiert.

Experimentelle Trioden-/Optokoppler-Adapter: strikte sieben Knotengruppen, getrenntes Ausgangsnetz, dokumentierte Standardkennlinien, Pot-Endlagen und Lampenparameter. Keine physikalische Isolationsfreigabe.

Experimentelle 555-Frequenzmess- und FM-Detektor-Adapter; Frequenzanzeige nach Scope-Aufnahme, HF-Zeitschritt begrenzt, statisch belegte Trimmer-Teilkapazitäten (fixierter Ersatz, invertierte Grenzen unverändert).

Experimenteller LED-Bar-Konverter: sechs Einzel-LEDs mit separaten Widerständen und Zenerzweigen, übernommene Farbe/Helligkeit und dokumentiertes Ersatzmodell.

Experimenteller Matrixadapter mit exakter Namensnetzauflösung, 8x8 LEDArray, gekoppeltem DPDT und neun Logikgattern. Modellannahmen und Originalnamen im Bericht.

Diskreter Regler-Kandidat mit expliziter BJT-Pinzuordnung, benannten in/gnd/out-Netzen und optionaler konservativer Kreuzungsprüfung. Keine garantierte 5-V-Regelung.

Lokaler elektrischer Regler-Prüfstand: `docs/regulator-validation.md` (statische Versorgung/Last, CSV, Messintegrität, Zeitschrittvergleich, keine Originalgleichheitsbehauptung).
