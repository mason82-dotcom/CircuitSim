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

P0/P1 Repositoryanalyse und Engine-Auswahl abgeschlossen; P2/P3 Integrationsbasis und CI vorbereitet. Der initiale CI-Build war erfolgreich. Browser-Integration und elektrische Referenzmessungen werden mit Playwright gegen den Produktionsbuild geprüft. Touch-Viewport-Tests ersetzen keinen Android-Gerätetest; APK-Abnahme bleibt offen. Keine Freigabe für sicherheitskritische elektrische Auslegung.

## Referenzschaltungen

DC-Spannungsteiler, RC-Ladevorgang und 50-Hz-Sinus sind im Menü direkt ladbar. Die Browser-Testpipeline prüft Messwerte, Export, Import und responsives Layout; Ergebnisse werden als JSON-Artefakt gespeichert. Für lokale Browser-Tests: `cd .engine/ts && npx playwright install chromium`, danach am Repo-Root bei laufendem Server `node tests/browser.mjs`.

## Messgeräte und Projekte

Messfenster 1–1000 ms Simulationszeit, maximal 200000 Abtastwerte, lineare Interpolation am Fensterende. Effektivwerte enthalten den Gleichanteil; Leistung folgt den Vorzeichen der Engine. Kein automatischer Frequenz- oder Periodendetektor. Lokale Projekte (maximal 30) liegen im Browserprofil; Speicherquota kann vorher erreicht sein. Exportdateien als unabhängige Backups verwenden. Offline-Cache: nach vollständiger Erstinstallation über HTTPS oder localhost kann der Browser die statische Anwendung und Beispiele ohne Netzwerk erneut öffnen. Die UI zeigt die Cache-Bereitschaft; Browser können Cache und lokale Projekte bei Speicherbereinigung löschen. Noch kein nativer Android-Build. Offline-Kaltstart wird in CI geprüft.
