# Abnahmekriterien

Initialer Build: PASS ([Run 52291178885](https://github.com/mason82-dotcom/CircuitSim/actions/runs/52291178885)). Keine Messfreigabe ohne erfolgreichen Browser-Integrationstest.

| Referenz | Erwartung | Status |
|---|---|---|
| 10 V, 1 kΩ + 1 kΩ | 5 V je Widerstand ±5 mV, 5 mA ±5 µA | bestanden: 5 V / 5 mA (`tests/browser.mjs`) |
| 5 V, 1 kΩ, 100 µF, Uc(0)=0 | Uc(100 ms) ≈ 3,1606 V, ±40 mV (tatsächlicher Abtastzeitpunkt) | bestanden: 3,16056 V |
| 50 Hz, 10 V Spitze, sinusförmig | RMS ≈ 7,071 V ±80 mV, zeitgewichtete Integration über zwei Perioden | bestanden: 7,07151 V |
| Brückengleichrichter | Polarität und Wellenform gemäß Modell | teilweise: nur Upstream-Regression `fullrect-sc.txt`, keine eigene Polaritätsprüfung |
| Digitalgatter | vollständige Wahrheitstabellen | bestanden: 7 Gattertypen, 26 Zustände (`tests/native-logic-electrical.mjs`) |
| Import/Export | identische Topologie und Parameter | bestanden: Referenzschaltungen, 376 Beispiele im Katalog-Audit |
| Android | Touch, Drehung, Dateizugriff | teilweise: Emulator API 36/37 bestanden, Gerät offen (`docs/android-acceptance.md`) |
| Offline | keine externen Requests im Kernbetrieb | bestanden: Kaltstart ohne Netz, keine externen Anfragen |

Stand der Tabelle: `main` ef0fc08, [CI-Lauf 52555704103](https://github.com/mason82-dotcom/CircuitSim/actions/runs/52555704103) (alle zehn Jobs bestanden). Die folgenden Abschnitte sind das Verlaufsprotokoll und bleiben unverändert.

P3: CI-Build und Artefakte. P4: reale Engine-Integration, Referenzschaltungen, Toleranzen und Regressionen. P5: Touch-UI. P6–P8: Bauteile, Messgeräte, lokale Projekte. P9: Android-APK. P10: Desktop/Docker. P11: dokumentierte Freigabe.

Automatische Browser-Abnahme: `node tests/browser.mjs` gegen den lokalen Build nach `npx playwright install chromium` im Engine-Verzeichnis `ts`. Die Toleranzen sind projektspezifische Testgrenzen, keine Herstellerangaben. Mobile Chromium-Viewport-Prüfung ersetzt keinen physischen Android-Test. RMS wird nun auch im Zusatzpanel angeboten; die neue UI-Funktion muss den erweiterten CI-Test bestehen.

Run [52291804001](https://github.com/mason82-dotcom/CircuitSim/actions/runs/52291804001): DC 5 V / 5 mA, RC 3.1605568084 V, AC 7.0715097939 V, Import/Export und mobile Darstellung bestanden; 3/3 ausgewählte Upstream-Regressionen bestanden. Neue Instrumenten- und Projekttests: ausstehend.

Offline-Test: vollständiger Service-Worker-Cache, neue Browserseite bei abgeschaltetem Netzwerk, DC-Beispiel und 5-V-Simulation. Resultat des neuen Tests ausstehend; Erstinstallation benötigt einen lokalen oder erreichbaren HTTPS-Webserver.

## Automatische Sicherung und Backup (0.2.31-dev)

Automatische Sicherung der bearbeiteten Schaltung in zwei Speicherplätzen (laufende Sitzung, Angebot der vorigen Sitzung), eigene Engine-Brücke `csRecoverySnapshot` (vollständige Schaltung auch während der Bearbeitung einer Teilschaltung). Vier Unit-Tests; `tests/recovery-browser.mjs` prüft mit der echten Engine im 412-px-Viewport: unveränderte Startschaltung wird nicht angeboten, Editoränderung wird gespeichert, Wiederherstellen nach Neuladen, Sichern beim Schließen direkt nach einem Import, Verwerfen, Meldung bei vollem Speicher. Lokal 6/6 bestanden; Teil des Teillaufs core (75 Browser-Gruppen).

Projektbackup: Gesamtgrenze 32 MiB statt 2 MiB (zwei Projekte mit je 1,2 MB ließen sich vorher nicht exportieren), Favoriten der Galerie enthalten, ältere Backups ohne Favoriten lesbar. Drei neue Unit-Tests. Android liest Backups über einen eigenen Vorgang bis 32 MiB; Schaltungsimport bleibt bei 2 MiB.

Android: `configChanges` um `uiMode`, `fontScale`, `density`, `locale`, `layoutDirection`, `keyboard` und `navigation` erweitert. Nicht auf Emulator oder Gerät geprüft; CI-Ergebnis abwarten.

## Gemerkte Einstellungen (0.2.37-dev)

`web/settings.mjs` liest und schreibt die Einstellungen von Oszilloskop (`circuitsim.scope.v1`) und Sweep (`circuitsim.sweep.v1`) im lokalen Speicher. Jeder Wert wird beim Lesen gegen Typ und Grenzen geprüft; was nicht passt, fällt einzeln auf den Standard zurück. Drei Unit-Tests in `tests/settings.test.mjs`.

`tests/tool-settings-browser.mjs` prüft mit der echten Engine: alle sieben Oszilloskop- und neun Sweep-Felder nach Neuladen wieder da; gemerkter Bereich bleibt für dieselbe Art von Parameter (Widerstand) und wird für eine andere (Kapazität) neu vorgeschlagen; Bode-Bereich übersteht den Neustart auch, wenn die Startschaltung keine Sinusquelle hat; beschädigte und unzulässige Einträge führen zu Standardwerten ohne Fehlermeldung.

Nicht geprüft: Android-App, voller oder gesperrter Speicher im Browser (dann wird stillschweigend nichts gemerkt).

## Nachprüfung Code und Bedienung (0.2.36-dev)

Code-Prüfung der Änderungen seit 0e69c72 und Bedien-Audit der neuen Bereiche (375 und 1280 px). Behoben:

- „Abbrechen“ während des Ladens einer Sweep-Variante wurde übergangen, der Lauf lief bis zum Ende weiter.
- Das Oszilloskop fragte beim Einrichten nach dem Sweep, bevor es ihn gab; das blieb nur folgenlos, weil der Rechenkern zu dem Zeitpunkt noch lädt.
- Schaltflächen der neuen Bereiche beginnen mit dem Vorgang („Sweep starten“, „Sweep abbrechen“, „CSV exportieren“, „Dauerlauf starten“, „Aufnahme stoppen“).
- „Sweep starten“ bleibt anklickbar und nennt den Grund, wenn nichts läuft (Bereich, fehlendes Bauteil, laufende andere Messung).
- Bereichsfelder werden beim Verlassen geprüft; der Hinweis verschwindet, sobald das Feld wieder angefasst wird. Meldungen nennen den nächsten Schritt.
- Die Messgröße im Sweep hat eine sichtbare Beschriftung; die Kurvenbeschriftung liegt über dem Diagramm statt auf der Kurve.

Offen aus dem Audit: Ältere Schaltflächen außerhalb der neuen Bereiche („Kanäle CSV“, „Messwerte CSV“, „Einzelaufnahme“) sind unverändert.

## Sweep und Bode-Diagramm (0.2.34-dev)

`web/sweep.mjs` ändert einen Wert direkt im exportierten Schaltungs-XML, `web/sweep-ui.mjs` lädt jede Variante in den Rechenkern, wartet das Einschwingen ab und wertet aus. Während des Laufs steht der Geschwindigkeitsregler der Variante auf Maximum; beim Bode-Diagramm beträgt der Zeitschritt 1/200 der Periode. Ein Bode-Punkt gilt als eingeschwungen, wenn zwei aufeinanderfolgende Fenster von je zwei Perioden in Betrag (0,2 %) und Phase (0,1°) übereinstimmen und die Abweichung von der Sinusform unter 0,5 % liegt oder sich nicht mehr ändert; nach 200 Perioden wird der Punkt als nicht eingeschwungen markiert. Neun Unit-Tests in `tests/sweep.test.mjs`.

`tests/sweep-browser.mjs` prüft mit der echten Engine:

- Bode-Diagramm eines RC-Tiefpasses (1 kΩ, 1 µF, 10 Hz bis 10 kHz, 13 Punkte) gegen die geschlossene Lösung: Betragsfehler unter 0,2 %, Phasenfehler unter 0,3° (gemessen 0,008 % und 0,11°), −3-dB-Frequenz innerhalb 5 % von 159,2 Hz (bei 13 Punkten interpoliert 154,7 Hz, bei 41 Punkten 159,3 Hz).
- Widerstands-Sweep eines Spannungsteilers (10 V, 1 kΩ, 1 bis 9 kΩ): Spannung auf 1 µV, Strom auf 1 nA genau.
- Die Ausgangsschaltung ist nach Ende und nach Abbruch zeichengleich wiederhergestellt; fertige Punkte bleiben stehen.
- Lädt der Nutzer währenddessen eine andere Schaltung, endet der Sweep und überschreibt sie nicht.
- Einzelmessung und Oszilloskop sind während des Laufs gesperrt; ungültiger Bereich wird gemeldet.
- Handy 375 × 812 px: alle Bedienelemente mindestens 44 px, kein Seitenüberlauf.

Nicht geprüft: nichtlineare und große Schaltungen, Laufzeiten bei sehr niedrigen Frequenzen, Bearbeiten der Schaltung während eines Laufs (wird nur an geänderter Bauteilliste erkannt; geänderte Werte gehen beim nächsten Punkt verloren), Android-App.

## Oszilloskop: Dauerlauf, Vortrigger, Messcursor (0.2.33-dev)

`web/scope.mjs`: Der Trigger wird erst scharf, wenn die Vorgeschichte gefüllt ist (wie am echten Gerät); die Wartezeit auf den Trigger zählt ab diesem Zeitpunkt. Das Fenster beginnt `Vortrigger × Fensterdauer` vor der Flanke, sein Anfang wird linear interpoliert. `sampleAt` und `cursorReadout` liefern interpolierte Werte, Differenzen B − A und 1/|Δt|. Sechs neue Unit-Tests in `tests/scope.test.mjs`.

`tests/scope-tools-browser.mjs` prüft mit der echten Engine an der Referenzschaltung `ac-rms` (50 Hz, 10 V, 1 kΩ), Fenster 40 ms, steigende Flanke bei 0 V, Vortrigger 25 %:

- CSV von −10 ms bis +30 ms, Abtastwert bei t = 0 mit 0 V, Scheitelwerte −10 V bei −5 ms und +10 V bei +5 ms (Toleranz 0,02 V).
- Cursor per Schieber: A −5 ms, B +5 ms, Δt 10 ms, 1/Δt 100 Hz, Werte −10 V und +10 V.
- Cursor per Tippen und Ziehen im Bild: der nähere Cursor folgt; eine Periode zwischen den Cursorn ergibt 50 Hz (Toleranz 1,5 Hz wegen der Pixelauflösung).
- Dauerlauf: mindestens drei Bilder, Anzeige während des Laufs, „Aufnahme stoppen“ friert das letzte Bild ein; Laden einer anderen Schaltung beendet den Lauf.
- Handy 375 × 812 px: neue Bedienelemente mindestens 44 px, kein Seitenüberlauf.

Nicht geprüft: Dauerlauf über längere Zeit, Bedienung der Cursor mit dem Finger am echten Gerät, Android-App.

## Handy-Ansicht (0.2.32-dev)

Kompakte Ansicht bis 850 px Breite oder 500 px Höhe (`web/mobile-ui.mjs`): einzeilige Kopfleiste mit Menü, Reiterleiste, Bereiche als Panel über dem Editor. `tests/mobile-ui-browser.mjs` prüft mit der echten Engine und Touch-Kontext bei 375 × 812 und 412 × 915 px: kein Seitenüberlauf, Kopfleiste 56 px (vorher 289 bis 314 px bei 412 px Breite), Editorhöhe 703 bzw. 806 px, alle sichtbaren Bedienelemente der Leisten mindestens 44 px, fünf Reiter mit ihren Bereichen, Menü, RMS-Messung im Panel (7,07107 V), Projekt speichern und laden, Beispiel laden, Bauteil platzieren, Meldungen außerhalb des Panels, Querformat 812 × 375 px, breite Ansicht bei 1280 px unverändert. Teil des Teillaufs core (76 Browser-Gruppen).

Nachtrag 0.2.39-dev (30.12.2026), Befund vom echten OnePlus 13R: Die Werkzeugleiste des Editors zeigte nur 9 von 24 Knöpfen, der Griff der Seitenleiste lag auf dem letzten sichtbaren Knopf, und zwei angedockte Oszilloskope bekamen je rund 60 px, sodass „Max=638.933 mV“ abgeschnitten war. `scripts/patch-mobile-layout.py` ändert dafür den Rechenkern: Die Leiste lässt sich seitlich wischen (das Ziehen eines Bauteils nach unten auf die Zeichenfläche bleibt), der Griff sitzt unter der Leiste, der Hilfetext am Leistenende entfällt bis 600 px Breite, und auf Zeichenflächen unter 600 px bekommt die Infospalte 30 % statt 240 px. `tests/mobile-engine-browser.mjs` prüft bei 450 × 900 px mit Touch: Griff unter der Leiste, Wischen bis zum letzten Knopf und zurück ohne neues Bauteil und ohne offenen Varianten-Aufklapper, Bauteil per Ziehen platzieren, zwei Oszilloskope je 147 px breit mit 126 px für den Infotext, Aufteilung bei 1280 px unverändert. Die Beschriftungen liegen weiterhin über den Kurven (Verhalten des Rechenkerns). Im Emulator (OnePlus 13R, Android 17) mit Release-APK per Touch-Wischen in beide Richtungen geprüft; nicht am Gerät geprüft.

Nachtrag 0.2.40-dev (30.12.2026): Die Beschriftungen angedockter Oszilloskope (Maximum, Minimum, Name, weitere Kennwerte) stehen jetzt in einem eigenen Band über der Kurve statt auf ihr (`scripts/patch-scope-labels.py`, alle Bildschirmbreiten). Das Band ist so hoch wie die Zeilen des letzten Bildes (15 px je Zeile), höchstens 45 % des Oszilloskops; weitere Zeilen entfallen dann. In die Schaltung eingebettete Oszilloskope, die XY-Darstellung und der Bildexport bleiben unverändert. `tests/mobile-engine-browser.mjs` prüft bei 450 × 900 px am Bild: zwei Zeilen, Band 33 px, Kurvenfläche 111 px, kein Kurvenpixel im Band, Schrift im Band. Folge: Die Kurvenfläche ist um das Band niedriger. Nicht am Gerät geprüft.

Nachtrag 0.2.41-dev (30.12.2026): Zeigen oder Tippen auf das Band wählt das Oszilloskop aus wie ein Tipp auf die Kurvenfläche (Bauteil hervorgehoben, Kontextmenü); Zeitcursor und Kurvenauswahl bleiben auf die Kurvenfläche beschränkt. `tests/mobile-engine-browser.mjs` prüft die Auswahl mit dem Zeiger an fünf Stellen: Schaltung und Infospalte keine, Band und Kurvenfläche des zweiten Oszilloskops das zweite, Band des ersten das erste. Nicht per Touch am Gerät geprüft.

Nachtrag 0.2.42-dev (30.12.2026), Befund aus dem Emulator: Bei drei Oszilloskopen nebeneinander (je 95 px) waren die Beschriftungen im Band rechts abgeschnitten. Eine Zeile, die breiter ist als das Oszilloskop, wird jetzt kleiner gesetzt (bis 10 px statt 12 px); reicht das nicht, wird sie an Leerzeichen umbrochen, und ein einzelnes zu langes Wort endet mit „…“. `tests/mobile-engine-browser.mjs` prüft bei 450 px Breite am Bild mit drei (95 px, je zwei Zeilen) und vier Oszilloskopen (68 px, lange Beschriftungen dreizeilig): keine Schrift an der rechten Kante und keine zwischen den Oszilloskopen. Maßstabszeile und Legende mehrerer Kurven werden nicht angepasst. Nicht am Gerät geprüft.

Nachtrag 0.2.43-dev (30.12.2026): Nebeneinanderliegende Oszilloskope (gleiche Zeile, gleich oft geteilte Spalten) teilen sich das höchste Beschriftungsband, damit ihre Kurvenflächen gleich hoch sind; kürzere Beschriftungen stehen oben im Band. `tests/mobile-engine-browser.mjs` prüft bei vier Oszilloskopen mit zwei und drei Zeilen: Band überall 48 px, Kurvenfläche überall 96 px. Nicht am Gerät geprüft.

Nachtrag 0.2.44-dev (30.12.2026): Auch unterschiedlich oft gestapelte Spalten werden angeglichen: Die oberste Zeile teilt sich über alle Spalten ein Band, sodass ihre Kurvenflächen auf gleicher Höhe beginnen. Das Band richtet sich nach der längsten Beschriftung, höchstens aber nach dem, was das niedrigste Oszilloskop der Zeile zulässt (45 % seiner Höhe); in höheren Oszilloskopen entfallen dann weitere Zeilen. Weitere Zeilen werden wie bisher nur zwischen gleich oft geteilten Spalten angeglichen. Außerdem bleibt beim Einpassen der Schrift ein Rand von 4 px zur rechten Kante, weil einzelne Zeichen sie sonst berührten. `tests/mobile-engine-browser.mjs` prüft bei 450 × 1400 px mit vier Spalten, deren zweite zwei Oszilloskope stapelt: oberste Zeile mit zwei bis vier gewünschten Zeilen, Band überall 48 px, gleiche Oberkante, alle Spalten enden unten bündig. Die Kurvenflächen einer hohen und einer gestapelten Spalte bleiben verschieden hoch. Nicht am Gerät geprüft.

Nachtrag 0.2.45-dev (31.12.2026): Android-Hülle nach Prüfung auf ANR-Risiken und Intent-Sicherheit. Die Dateibrücke wertet Anfragen der Seite (Export bis 32 MiB) und verpackt Antworten (Backup-Import bis 32 MiB) jetzt auf dem Dokument-Thread statt auf dem Hauptthread; Grenzen, Prüfungen und Meldungen sind unverändert. Eine fehlende Seitenadresse beendet die App nicht mehr. Gradle kommt aus dem eingecheckten Wrapper (9.9.4 mit Prüfsumme), CI und lokaler Build verwenden damit dieselbe Version. Intent-Prüfung ohne Befund. Die Dauer auf dem Hauptthread wurde vorher nicht gemessen; geprüft ist das unveränderte Verhalten über die Instrumentierungstests.

`tests/browser.mjs` prüft ab der Messgeräte-Abnahme wieder bei 1280 px statt bei 412 px, weil die Bereiche in der Handy-Ansicht in Reitern liegen. Die Handy-Abdeckung dieser Folgeprüfungen (Oszilloskop, Katalog, VSP-Import) entfällt damit; Messung, Projekte, Galerie und Bauteile deckt der neue Test ab. Android: nur über die CI-Emulatortests, kein Gerätetest.

CI-Lauf 52602539093 (d9bea46): 75 von 76 Browser-Gruppen bestanden, `tests/mobile-ui-browser.mjs` schlug bei der Messung fehl („Schaltung verändert; Messung verworfen“). Ursache war kein Fehler der Handy-Ansicht: Die Messstellenlisten von Messgerät und Oszilloskop wurden nur alle 500 ms abgeglichen und zeigten direkt nach dem Laden noch die Bauteile der vorherigen Schaltung. Eine sofort gestartete Messung bezog sich damit auf ein nicht mehr vorhandenes Bauteil und wurde zu Recht verworfen. Die Listen werden jetzt unmittelbar nach jedem Laden abgeglichen; der Test prüft die Liste direkt nach dem Laden und misst ohne Wartezeit. Lokal fünf Läufe in Folge 11/11. Zusätzlich schließt ein Tipp in den Editor das Menü.
