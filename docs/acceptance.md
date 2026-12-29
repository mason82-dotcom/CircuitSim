# Abnahmekriterien

Initialer Build: PASS ([Run 52291178885](https://github.com/mason82-dotcom/CircuitSim/actions/runs/52291178885)). Keine Messfreigabe ohne erfolgreichen Browser-Integrationstest.

| Referenz | Erwartung | Status |
|---|---|---|
| 10 V, 1 kΩ + 1 kΩ | 5 V je Widerstand ±5 mV, 5 mA ±5 µA | offen |
| 5 V, 1 kΩ, 100 µF, Uc(0)=0 | Uc(100 ms) ≈ 3,1606 V, ±40 mV (tatsächlicher Abtastzeitpunkt) | offen |
| 50 Hz, 10 V Spitze, sinusförmig | RMS ≈ 7,071 V ±80 mV, zeitgewichtete Integration über zwei Perioden | offen |
| Brückengleichrichter | Polarität und Wellenform gemäß Modell | offen |
| Digitalgatter | vollständige Wahrheitstabellen | offen |
| Import/Export | identische Topologie und Parameter | offen |
| Android | Touch, Drehung, Dateizugriff | offen |
| Offline | keine externen Requests im Kernbetrieb | offen |

P3: CI-Build und Artefakte. P4: reale Engine-Integration, Referenzschaltungen, Toleranzen und Regressionen. P5: Touch-UI. P6–P8: Bauteile, Messgeräte, lokale Projekte. P9: Android-APK. P10: Desktop/Docker. P11: dokumentierte Freigabe.

Automatische Browser-Abnahme: `node tests/browser.mjs` gegen den lokalen Build nach `npx playwright install chromium` im Engine-Verzeichnis `ts`. Die Toleranzen sind projektspezifische Testgrenzen, keine Herstellerangaben. Mobile Chromium-Viewport-Prüfung ersetzt keinen physischen Android-Test. RMS wird nun auch im Zusatzpanel angeboten; die neue UI-Funktion muss den erweiterten CI-Test bestehen.

Run [52291804001](https://github.com/mason82-dotcom/CircuitSim/actions/runs/52291804001): DC 5 V / 5 mA, RC 3.1605568084 V, AC 7.0715097939 V, Import/Export und mobile Darstellung bestanden; 3/3 ausgewählte Upstream-Regressionen bestanden. Neue Instrumenten- und Projekttests: ausstehend.

Offline-Test: vollständiger Service-Worker-Cache, neue Browserseite bei abgeschaltetem Netzwerk, DC-Beispiel und 5-V-Simulation. Resultat des neuen Tests ausstehend; Erstinstallation benötigt einen lokalen oder erreichbaren HTTPS-Webserver.
