# P3/P4: gekoppelte Leistungs-MOSFET-Transienten und Dioden-Kommutierung

Basis: 30a92a5; Qucs-Quellrevision 690d2ad9a859c50d79ea9d56ad52b4e370ea9c54. Bestehende geprüfte statische Parameter werden unverändert verwendet. Separater Testzweig, Haupt-PR bleibt bis zur Gesamtprüfung unverändert.

## P3: reduzierte gekoppelte Transienten

- IRFZ24N, IRFZ34N, IRFZ44N, IRFZ46N, IRF730.
- Explizite RD, RS, RG, RDS und Dioden-Serienresistenz. Die separate Diode hat keinen versteckten RS; Sperrschichtkapazität und Diode teilen den internen Diodenknoten.
- Quellbasierte GS-/GD-Überlappung als Ladungselemente, 0,1 Ohm explizite GS/GD-Seriendämpfung in beiden Vergleichsnetzen.
- Body-Diode: CJO, VJ, M, FC mit kontinuierlicher SPICE-artiger Vorwärtsfortsetzung der Sperrschichtladung. Kein Durchbruch.
- GD-Kopplung erzeugt einen physikalisch wirksamen kapazitiven Rückwirkungspfad. Das komplexe Qucs-D2/D3/D4/FI1/FI2/EV16-Netz, intrinsische Kanal-Ladung und kalibriertes Miller-Plateau sind NICHT umgesetzt. Keine vollständigen Ciss/Coss/Crss- oder Hersteller-Qg-Kurven.
- 5 V Versorgung, 10 Ohm Last, 100 Ohm Treiberwiderstand, Gate 0/10 V, 5 µs Messdauer, 5/10 ns Zeitschritt, insgesamt zehn native Transientenprüfungen.

## P4: separate Body-Dioden-Kommutierung

Die Qucs-Diodenformel Q = Qdepletion + TT*Id wird bei festem nominalem 300 K in einer beschränkten Ladungskennlinie abgebildet. Koordinate x = Kathodenspannung minus Anodenspannung; Qdiff(x) = -TT*IS*expm1(-x/(N*VT)). Dadurch ergibt sich positive differentielle Diffusionskapazität TT*gd. Dieses Modell ist quasistatisch, KEIN expliziter Minderheitsträger-Speicherzustand, kein Snap-off-, Softness- oder Avalanche-Modell. TT wird unverändert aus D1 übernommen; es wird nicht mit einer unabhängig gemessenen Trägerlebensdauer gleichgesetzt.

- -1,5 V Vorwärtstreiber, +5 V Rückwärtstreiber, 10 Ohm Last, Kommutierung nach 2 µs, Ende nach 4 µs, 5/10 ns Zeitschritt.
- Alle fünf Quellmodelle bei zwei Zeitschritten; zusätzlich TT=0 für die drei Typen mit nichtnull TT, insgesamt 16 Fälle und sechs gepaarte Differenzkontrollen.
- Erfasste Rückwärtsladung ist das positive Rückwärtsstromintegral im definierten Fenster, inklusive Sperrschichtladung und Leckstrom. Kein normiertes Hersteller-Qrr. TT-Differenzkontrolle trennt den Einfluss des Transitzeitparameters im Modell.
- Das separat geprüfte TT-Modell ist noch NICHT in den gekoppelten MOSFET-Schaltversuch eingebaut.

## Unabhängige numerische Abnahme

ngspice löst dieselbe reduzierte Topologie, nutzt native analytische Diodenladung (CJO/VJ/M/FC/TT), Level-1-Kanal und explizite Überlappungskapazitäten. Temperatur 26,85 °C, Gear Ordnung 1, maximaler Referenzzeitschritt ein Viertel des nativen. Tatsächlich angenommene Anregungszeitpunkte aus der nativen Simulation werden für den Referenzlauf übernommen. Positivkontrolle: 5-V-Spannungsteiler ergibt 2,5 V.

26 native Fälle, sechs TT-Differenzkontrollen. Alle Referenznetze, Rohdaten, Logs, Abweichungen und fehlgeschlagene Prüfungen bleiben im Artefakt. Vorab definierte Akzeptanz: Ohm 1 µA, KCL 10 µA, Ladungsbilanz je Zweig max(0,1 aC, 1 % Ladungshub), native Ladungstabelle max(0,01 aC, 1e-6 Ladungshub); Knotenanschlüsse 0,1 µV. Schaltkurven RMS D 0,3 V, Gi 0,25 V, Kanalstrom 40 mA; Schaltzeit max(25 ns, 30 %), Gate-Ladung max(0,5 nC, 15 %), Kanal-Fensterenergie max(2 nJ, 20 %). Kommutierung: RMS D 0,25 V / A 10 mV, Rückwärtspeak max(25 mA, 10 %), Rückwärtsladung max(0,5 nC, 10 %), TT-Differenz max(0,5 nC, 15 %). Energiebilanz aus gemessener Klemmenleistung, Kanal-/Diodenleistung, parasitären Widerständen und gespeicherter kapazitiver Energie; getrennte numerische Restenergie (maximal 15 % der absoluten Klemmenenergie bzw. 1 nJ). Kein Herabsetzen der bestehenden statischen Toleranzen.

Die Kanalenergien werden in expliziten 0,8-µs-Fenstern nach den Flanken ermittelt und enthalten auch Leitverluste innerhalb des Fensters. Sie sind NICHT Datenblatt-Eon/Eoff. Die Ausgabe enthält außerdem stationäre Kanalleistung, Zyklusenergie, Gate-Ladung, GD-Ladungsänderung und Gate-Spannung während des Drain-Abfalls; letzteres ist kein nachgewiesenes Miller-Plateau. Die positive Rückwärts-Klemmenenergie der Diodenprüfung ist keine reine Verlustenergie.

## Bedienung

Handelsübliche Halbleiter → Leistungs-MOSFET-Makromodelle → Dynamischer Prüfaufbau. Periodische native Pulsquelle, Schaltbetrieb oder Body-Dioden-Kommutierung; vor dem Ersetzen der Schaltung bestätigen. JSON enthält Modell, Quelle, Tabelle und Einschränkungen. Der Editor-Demo ist nicht identisch mit der Single-shot-Abnahme; automatisierte Kennzahlen sind zunächst als CI-Report verfügbar.

Offen: tatsächliche Prüfresultate, UI-Browserabnahme, vollständiges nichtlineares Miller-Hilfsnetz, gekoppelte Diffusionsladung im Schaltmodell, elektrothermische Kopplung, Avalanche und Herstellerreferenz. Kein automatischer Merge nach main.

## First dynamic run and revised finite-edge profile

Run 52540887279 (6b54ef4): 203/203 unit tests; dynamic acceptance 1/26, paired TT controls 0/6. Original abrupt native step / 1 ps reference ramp at 5/10 ns remains FAILED. Raw artifact 18152402413 retained. All 10 native switching traces reach 5 µs without simulator errors. Eight ngspice switching traces stop near turn-on with `TRAN: Timestep too small`, `vchannel#branch`; the reference program exits successfully despite aborted analysis, which the previous coverage check caught. Two IRF730 reference traces complete; one passes and the other fails channel-window energy. All 16 diode runs pass measured forward current, blocking, terminal charge, analytic/native charge, KCL and energy balance; all fail peak and/or positive reverse-terminal energy comparison. The raw traces reveal unresolved sub-step behavior, not a validated dynamic model. The first run remains a negative result.

New, separately labeled finite-edge profile: 50 ns linear ramps in both engines, native 1/2 ns, reference maximum 0.25/0.5 ns. All 26 cases and six paired controls rerun, original voltage/charge/peak/energy thresholds unchanged. Reference parser rejects aborted analyses regardless of exit code and requires complete trace coverage. Native source samples must match the prescribed ramp within 1 mV. Periodic editor demo uses the same finite rise time, with its native centered edge convention. This changes excitation conditions, not source device parameters. A successful finite-edge run would establish only that bounded profile, never retrospective acceptance of the abrupt-edge profile or full manufacturer switching fidelity.

## 50 ns profile, energy-resolution refinement

Run 52544821005 (6ee944a): 204/204 unit tests, 25/26 dynamic cases and 6/6 paired TT controls. All ten switching traces and references completed. The sole failed check is IRFZ44N channel turn-on window energy at 2 ns. Native 8.918181606 nJ vs reference 11.379999073 nJ (21.63% deviation; criterion max(2 nJ, 20% of the larger magnitude)); at 1 ns native 10.177697302 nJ vs reference 11.379711316 nJ (10.56%). Its reported numerical energy residual decreases from 4.406580344 nJ to 2.278304822 nJ. This supports a discretization explanation, not a proof of the complete model. All 16 diode commutation checks pass at 1/2 ns. All six TT controls pass. The original 5/10 ns abrupt and the 50 ns 1/2 ns switching results remain separately documented.

Refined profile: switching 0.5/1 ns, reference max 0.125/0.25 ns; same 50 ns excitation, same topology, physical parameters and predeclared electrical tolerances. Diode commutation stays at 1/2 ns. All ten switching cases and sixteen diode cases rerun; six TT controls retained. Additional convergence gate requires complete paired switching evidence for all five parts and a strictly smaller absolute turn-on energy error at 0.5 ns than 1 ns for IRFZ44N. Report includes all five paired errors and numerical residuals. Native trace bound raised to 20000 samples for 5 us/0.5 ns (approximately 10000 samples). No relaxation of energy or any other electrical checks. The demo defaults to 0.5 ns only for the switching model. A full passed run and further regression are necessary before integration.
