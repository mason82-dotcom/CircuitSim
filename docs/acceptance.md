# Abnahmekriterien

Keine Messfreigabe ohne nachgewiesenen erfolgreichen Build und Browser-Integration.

| Referenz | Erwartung | Status |
|---|---|---|
| 10 V, 1 kΩ + 1 kΩ | 5 V Mittelpunkt, 5 mA Betrag | offen |
| 5 V, 1 kΩ, 100 µF, Uc(0)=0 | Uc(100 ms) ≈ 3,1606 V | offen |
| 50 Hz, 10 V Spitze, sinusförmig | RMS ≈ 7,071 V über ganze Perioden | offen |
| Brückengleichrichter | Polarität und Wellenform gemäß Modell | offen |
| Digitalgatter | vollständige Wahrheitstabellen | offen |
| Import/Export | identische Topologie und Parameter | offen |
| Android | Touch, Drehung, Dateizugriff | offen |
| Offline | keine externen Requests im Kernbetrieb | offen |

P3: CI-Build und Artefakte. P4: reale Engine-Integration, Referenzschaltungen, Toleranzen und Regressionen. P5: Touch-UI. P6–P8: Bauteile, Messgeräte, lokale Projekte. P9: Android-APK. P10: Desktop/Docker. P11: dokumentierte Freigabe.
