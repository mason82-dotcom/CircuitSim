# Android-Abnahme

Ziel: OnePlus 13R und aktuelle Android System WebView. Vorab: Debug-APK aus CI, Paketkennung prüfen, Installation nur der eigenen CircuitSim-App. Keine Übernahme proprietärer VoltSim-Daten. Debug-Signatur ist keine Release-Signatur.

| Prüfung | Erwartung | Status |
|---|---|---|
| APK-Build und Signatur | assembleDebug, apksigner verify | CI offen |
| Offline-Erststart | Flugmodus vor erstem Start, Engine bereit | Gerät offen |
| DC 10 V / 2 x 1 kΩ | 5 V und 5 mA je Widerstand | Instrumentationstest vorbereitet |
| Dateiimport | Android-Dokumentauswahl, Referenzschaltung laden | Gerät offen |
| CSV-/Schaltplanexport | Speicherdialog, Dateiinhalt korrekt, Abbruch sauber | Gerät offen |
| Projekte | Neustart, Projekt laden/löschen | Gerät offen |
| Ausrichtung | Hoch-/Querformat ohne Verlust laufender Schaltung | Gerät offen |
| Netzwerk | keine INTERNET-Berechtigung, externe Navigation blockiert | Manifest implementiert |
| Gesten | Drag, Pinch, Verdrahtung, Scrollen | Gerät offen |
| Audio/Sensoren | nur nach gezielter Implementierung und Berechtigungsprüfung | offen |

Die Android-App verwendet WebViewAssetLoader und eine originbeschränkte Nachrichtenbrücke für Text-/CSV-Export. Keine generische native JavaScript-Schnittstelle. Android System WebView muss aktuelle ECMAScript-Module unterstützen. Nicht für sicherheitskritische Auslegung freigegeben.
