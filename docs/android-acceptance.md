# Android-Abnahme

Ziel: OnePlus 13R und aktuelle Android System WebView. Vorab: Debug-APK aus CI, Paketkennung prüfen, Installation nur der eigenen CircuitSim-App. Keine Übernahme proprietärer VoltSim-Daten. Debug-Signatur ist keine Release-Signatur.

| Prüfung | Erwartung | Status |
|---|---|---|
| APK-Build und Signatur | assembleDebug, apksigner verify | CI bestanden ([52555704103](https://github.com/mason82-dotcom/CircuitSim/actions/runs/52555704103)) |
| Offline-Erststart | Flugmodus vor erstem Start, Engine bereit | Gerät offen |
| DC 10 V / 2 x 1 kΩ | 5 V und 5 mA je Widerstand | Emulator API 36/37 bestanden, Gerät offen |
| Dateiimport | Android-Dokumentauswahl, Referenzschaltung laden | Gerät offen |
| CSV-/Schaltplanexport | Speicherdialog, Dateiinhalt korrekt, Abbruch sauber | Gerät offen |
| Projekte | Neustart, Projekt laden/löschen | Emulator API 36/37 bestanden (Speichern, Neustart, Laden), Gerät offen |
| Automatische Sicherung | Wiederherstellen nach App-Neustart; Dunkelmodus-/Schriftgrößenwechsel ohne Neuladen | Gerät offen (0.2.31-dev, nur im Browser geprüft) |
| Ausrichtung | Hoch-/Querformat ohne Verlust laufender Schaltung | Gerät offen |
| Netzwerk | keine INTERNET-Berechtigung, externe Navigation blockiert | Manifest implementiert |
| Gesten | Drag, Pinch, Verdrahtung, Scrollen | Gerät offen |
| Audio/Sensoren | nur nach gezielter Implementierung und Berechtigungsprüfung | offen |

Die Android-App verwendet WebViewAssetLoader und eine originbeschränkte Nachrichtenbrücke für Text-/CSV-Export. Keine generische native JavaScript-Schnittstelle. Android System WebView muss aktuelle ECMAScript-Module unterstützen. Nicht für sicherheitskritische Auslegung freigegeben.

## Release-Variante und Systemleisten (0.2.35-dev, 30.12.2026)

Lokal gebaut mit Gradle 9.9.4 (CI: 9.6.0), JDK 21, SDK 37.0, Build-Tools 37.0.0. `apksigner verify`: Signaturschema v2 gültig (v1 entfällt bei minSdk 26), eigenes Release-Zertifikat. `aapt2 dump badging`: nicht debugfähig, targetSdk 37, keine INTERNET-Berechtigung. `scripts/verify-apk.py`: Assets inhaltsgleich mit `dist`.

Emulator „OnePlus 13R“ (AOSP Android 17, API 37, 1264 × 2780 px, WebView 149): Installation der Release-APK, drei Instrumentierungstests gegen die Release-Variante bestanden (`packagedEngineAndDC`, `instrumentsAndProjectPersistence`, `nativeCatalogAndModelLibraryOffline`). `nativeDocumentRoundTrip` braucht den nur im Debug-Manifest vorhandenen Provider und lief dort nicht; er bleibt Teil der CI gegen die Debug-Variante. Von Hand: Start mit Reiterleiste, Bereich „Sweep & Bode-Diagramm“, Parameter-Sweep über 21 Punkte bis „Fertig“, kein Eintrag im Absturzpuffer.

Befund dabei: Seit Android 15 zeichnet die App randlos; die Kopfleiste lag unter der Statusleiste, die Reiterleiste unter der Gestenleiste. Ursache: Die Abstände wurden als Padding auf die WebView gesetzt, die ihr eigenes Padding nicht auf den Inhalt anwendet. Jetzt trägt ein Rahmen um die WebView die Abstände für Systemleisten, Display-Aussparung und Bildschirmtastatur. Im Emulator am Bildschirmfoto geprüft.

Nachtrag 0.2.38-dev (30.12.2026), Befund vom echten OnePlus 13R mit Drei-Tasten-Navigation: Unter der Reiterleiste blieb ein leerer Streifen in Höhe der Navigationsleiste. Ursache: Der Rahmen setzte den Abstand, reichte die Insets aber unverbraucht an die WebView weiter, sodass die Seite `env(safe-area-inset-bottom)` zusätzlich anwandte. Der Rahmen verbraucht die Insets jetzt. Im Emulator mit Drei-Tasten-Navigation am Bildschirmfoto geprüft; die drei Instrumentierungstests gegen die Release-Variante bestehen.

Nachtrag 30.12.2026, zwei Mängel der Instrumentierungstests (`EngineSmokeTest`), beide nur lokal im Emulator aufgefallen, nicht in der CI:

- `packagedEngineAndDC` schlug im ersten Lauf direkt nach dem Emulatorstart mit „JS callback“ fehl. Der Emulator ist dann stark ausgelastet; das erste Laden der Seite dauerte 13,8 s statt 0,7 bis 1,8 s, und jede einzelne JavaScript-Abfrage durfte höchstens 10 s dauern, obwohl die Warteschleife 90 s erlaubt. Eine Abfrage darf jetzt so lange dauern wie die Warteschleife. Gegenprobe vor der Korrektur: nach 150 s Wartezeit bestand der Test.
- `instrumentsAndProjectPersistence` ließ sein Projekt „Android-AC-reference“ gespeichert zurück und blieb bei einer Wiederholung ohne gelöschte App-Daten an der Abfrage „Projekt überschreiben?“ hängen. Der Test entfernt sein Projekt jetzt vor dem Speichern und am Ende; andere Projekte bleiben erhalten.

Geprüft mit der Release-Variante: direkt nach dem Booten (Last 22) drei Läufe hintereinander ohne Datenlöschung, jeweils drei von vier Tests bestanden (`nativeDocumentRoundTrip` nur Debug). Das erste Laden dauerte in diesem Lauf 7,6 s, die alte Grenze wurde also nicht erneut überschritten; die Korrektur der Zeitgrenze ist damit plausibel, aber nicht am Fehlerfall selbst nachgewiesen.

Nicht geprüft: echtes Gerät, Update über eine installierte Debug-Version (anderer Schlüssel, vorher deinstallieren), Bildschirmtastatur, Querformat.

## Android 17 / 18 compatibility (2026-12-28)

Stable compile/target 37, AGP 9.5.3, Gradle 9.6.0, WebKit 1.18.0, AndroidX Test Runner 1.7.0, JUnit 1.3.0, Espresso 3.7.0, UI Automator 2.4.0. Android 18 API 38 is preview only; optional emulator test of the stable-target APK (no preview compilation). The CI installs SDK packages directly, avoiding the obsolete tools package requested by setup-android v3 in run 52294051878. Matrix API 36/37 is required; API 38 is explicitly selected on manual workflow dispatch. Missing image is a failure, not a pass. Evidence includes exact system image, SDK properties, WebView version, connectivity, instrumentation log and screenshot. No device or emulator run is marked PASS until CI actually succeeds.

Official references: https://developer.android.com/build/releases/agp-9-5-0-release-notes ; https://developer.android.com/jetpack/androidx/releases/webkit ; https://developer.android.com/jetpack/androidx/releases/test ; https://developer.android.com/jetpack/androidx/releases/test-uiautomator ; https://developer.android.com/about/versions/18/overview .

## SDK availability and extended Android acceptance

Run 52294587917: web build PASS; Android SDK installation FAIL (stable platforms;android-37 unavailable to runner sdkmanager); no APK or emulator evidence. Use official pinned Linux command-line tools build 15859902, SHA-256 4e4c464f145a7512b57d088ac6c278c03c9eea610886b35a5e0804e74eedf583 (https://developer.android.com/studio/). Archive stable/all-channel SDK listings if API 37 remains unavailable, never silently downgrade. Android emulator asserts targetSdk 37, clears application data before test run, checks bundled DC engine and actual rotation, and now tests 40-ms AC RMS U/I, native export bridge availability and named project persistence across Activity relaunch including a confirmation dialog. Actual document provider import/export remains a device acceptance item; bridge availability is not proof of working document storage. All new Android tests require successful execution before PASS.

## API 37 minor-level package correction

CI 52295346069: web PASS; Google command-line tools download SHA-256 PASS; Android SDK install FAIL because legacy exact identifier platforms;android-37 was absent. API 37 uses platforms/android-37.0; install with official Android CLI from the same verified tools archive and build-tools/37.0.0. Legacy sdkmanager may retry only the same package identifiers and channels. Platform source.properties must show API 37, and emulator selection now also accepts the exact .0 image identifier. Runtime API and targetSdk checks remain mandatory. At least two instrumentation tests must pass. No Android PASS or APK claimed until new CI evidence is available.

References: https://developer.android.com/tools/agents/android-cli/commands/sdk ; https://developer.android.com/about/versions/17/setup-sdk ; https://flutter.googlesource.com/mirrors/flutter/+/refs/heads/stable/.agents/skills/updating-android-sdk/SKILL.md .

## Native document I/O (0.2.3-dev)

The wrapper now sends import/export requests via the origin-restricted WebView message channel. The Activity opens the Storage Access Framework picker; file I/O runs on a worker thread. Only content URIs are accepted, imports are bounded to 2 MiB and decoded as strict UTF-8 (optional BOM), exports to 32 MiB; errors and cancellation are returned to the UI. No generic content/file URL access is enabled. Espresso Intents stubs the picker result with a test-owned real MediaStore Downloads URI, checks native export bytes, replaces the circuit, reimports and verifies 5 V DC, then rejects invalid UTF-8. This does not test the actual visual OEM picker. Physical device picker interaction, process death during a picker and full malformed circuit validation remain open. No Android test is PASS until executed.

CI 52295851946: web PASS; command-line archive verified, CLI bootstrap version 1.1.17205650 succeeds; job exited before SDK install after redirected package listing. The list command is now diagnostic only, uses the documented platforms/* filter, logs stdout/stderr and cannot prevent the actual stable package install. CLI metrics disabled. The exact underlying listing error was not visible in job logs. See https://developer.android.com/tools/agents/android-cli/commands/sdk_list .

## SDK installed successfully — metadata regression fixed

CI 52296616947: web PASS; Android CLI successfully installed stable SDK 37.0 and Build-Tools 37.0.0. Downloaded SDK-evidence artifact 18051435605 contains platform-source.properties with AndroidVersion.ApiLevel=37.0, Platform.Version=17, Pkg.Revision=2, AndroidVersion.ExtensionLevel=22, AndroidVersion.IsBaseSdk=true, AndroidVersion.PreviewSdkInt=0, empty codename/beta. The old final grep accepted only 37 and therefore failed after installation, not during download. Replaced with an explicit Python verifier accepting exact 37 or 37.0 metadata for the pinned android-37.0 directory, rejecting other API levels and previews, verifying jar and executable apksigner. Five metadata regression tests added. Compile/target 37 unchanged per https://developer.android.com/about/versions/17/setup-sdk. Gradle compile and emulator evidence are still pending.

## APK integrity gate

CI 52297137486: five SDK metadata regression tests PASS; web build and browser acceptance PASS; actual SDK installation and corrected validation PASS. Exact API 36 Google APIs x86_64 (revision 7) and API 37.0 Google APIs x86_64 (revision 8) are present in package evidence from run 52296616947. API 37.0 also has a 16 KiB page-size variant; runtime testing of that variant remains open. Next revision verifies APK signature, package ID, target/min SDK, absence of INTERNET and broad storage permissions, and a byte-for-byte match of all files in dist/ to APK assets/site/. Five synthetic APK verifier tests added. APK upload follows signature/content verification and precedes lint so an experimental build can be diagnosed even when lint fails; lint remains a required CI gate for emulator tests. An APK integrity check does not establish runtime correctness.

## First Gradle configuration failure

CI 52297137486: verified SDK installation PASS (stable 37.0 revision 2, Build-Tools 37.0.0). Gradle 9.6.0 setup PASS. The app project evaluation failed with `You cannot add Provider instances to the Android SourceSet API.` The assets source directory now resolves the provider to a File at configuration time; the Sync task still owns the generated output and preBuild depends on it. No change to SDK, AGP or application functionality. Compilation and instrumentation remain unverified.

## First signed Android APK and post-build fixes

CI 52297768419: compileSdk/targetSdk 37, APK and instrumentation APK compiled; APKSigner v2 debug signature verified. APK artifact 18049493947, extracted APK size 2603132 bytes, SHA-256 4367ae2ece89faaab25f84ef71afa120524e49d8ab5328fe5bf591709354066b. Independently downloaded web artifact 18049743779 and APK, compared all 565 assets byte for byte: no missing, extra or changed files. Badging shows minSdkVersion 26 and targetSdkVersion 37. The CI verifier itself failed because modern AAPT2 emits minSdkVersion rather than sdkVersion; a default GitHub shell without pipefail hid the failure behind tee (empty verification.json). Fixed matcher and added two tests; explicit bash shell enables pipefail, and report must be nonempty before artifact upload. Lint failed with GestureBackNavigation (1 error, 4 warnings). v0.2.4-dev migrates MainActivity to AndroidX ComponentActivity 1.13.0 and lifecycle-bound OnBackPressedCallback, keeping the confirmation dialog. No lint suppression. See https://developer.android.com/guide/navigation/custom-back/predictive-back-gesture . Prior v0.2.3-dev APK is experimental, not emulator-tested. New build, lint and emulator evidence pending.

## Android runtime hardening (0.2.5-dev)

Reviewed lint report artifact 18049734541 from 0.2.3-dev: GestureBackNavigation (previously fixed), RequiresFeature, MissingOnRenderProcessGone, SetJavaScriptEnabled, DataExtractionRules. This revision explicitly checks WEB_MESSAGE_LISTENER for replies, handles a terminated renderer by destroying the unusable WebView and showing a user-controlled restart/exit screen, adds Android 12+ extraction exclusions for cloud backup and device transfer, and makes the instrumentation fixture loader await actual asynchronous import completion. JavaScript remains necessary for the local simulation engine; the security warning is intentionally not suppressed. Unsaved circuit state is not recovered after renderer death; this requires manual device validation. Backup policy does not guarantee all OEM migration tools honor it. No emulator PASS claimed yet.

## First emulator installation and offline setup correction

Run 52298501228: 0.2.4-dev build, APK gate and lint PASS. Both API 36 and API 37 emulator jobs installed the application and instrumentation APK successfully, then failed before instrumentation: shell uid 2000 cannot broadcast protected android.intent.action.AIRPLANE_MODE. Replace manual settings/broadcast with cmd connectivity airplane-mode enable, disable Wi-Fi and mobile data, poll all three global settings to verify state, archive connectivity and routes, and fail closed if radio settings are not verified. The app has no INTERNET permission; radio settings alone are not proof that every possible transport is disconnected. Android runtime tests remain unverified. Run 52299004476: 0.2.5-dev build, APK gate and lint PASS; emulator jobs in progress at time of review.

## Actual network state gate

Run 52299850022 API 36: installation PASS; airplane_mode_on=1, wifi_on=0, mobile_data=1. Downloaded evidence artifact 18052557137 confirms `Active default network: none`, no entries under Current Networks, and an empty IPv4 route table. The previous gate incorrectly treated a persisted user preference as an active data connection. The revised gate requires airplane mode, Wi-Fi disabled, no active default network and no IPv4/IPv6 default routes, while recording mobile_data as diagnostic information. It still fails closed. This does not prove isolation of every possible transport. The app has no INTERNET permission. Actual instrumentation remains pending.

## First real offline instrumentation, 0.2.7-dev

CI 52301563069: web scope, 23 JS tests, 12 Python tests, Android compile/signature/asset validation/lint PASS. Both emulators passed offline setup and executed all three instrumentation tests. API36: packagedEngineAndDC and nativeDocumentRoundTrip PASS; instrumentsAndProjectPersistence failed waiting for capture completion. API37: nativeDocumentRoundTrip failed waiting for export completion; two other tests passed. Exact cause of timing failures not established. Add UI diagnostics to waitTrue, explicit solver warm-up before AC capture, terminal capture-state assertion and native button readiness/bridge check before document actions. Extend installed-app DC smoke with offline catalog count and functional-analogue filter. No change to numerical tolerances or test gates. Repeat required.

## Android 17 native provider diagnosis

0.2.8 CI 52303394053: API36 3/3 PASS, API37 2/3 (native export explicitly returned failure; no exception class recorded). Downloaded logcat does not establish the underlying provider exception. 0.2.10-dev records exception class without URI or document contents, reports export terminal errors immediately, and keeps the test-owned MediaStore fixture pending with an explicit write preflight to distinguish provider-fixture failures from app failures. This is diagnostic hardening, not proof of a fixed production export. No new storage permissions; real picker acceptance remains open.

## Latest runtime evidence

CI 52305326963 (0.2.10-dev): all 3 instrumentation tests on each API 36/37 PASS, including native document roundtrip. CI 52306153416 (0.2.11-dev): API37 PASS; API36 packagedEngineAndDC timed out despite the reported running simulation, other two tests PASS. Underlying cause not yet identified; do not claim a permanent fix or lower numeric tolerances. The subsequent original archive builds remain under acceptance.

CI 52330057843 (0.2.22-dev): build, APK verification, lint, catalog, API37 PASS; API36 nativeDocumentRoundTrip timed out after successful import with running engine (time 0.736575 s) and no UI error. Added synthetic test-fixture export text (format-independent) and bounded engine element voltage/current snapshot logging on timeout. The upstream exporter serializes XML, so no legacy-only record assertion is imposed. No acceptance tolerances relaxed; cause not established.

## Deterministic native document fixture

CI 52332123672 API36 reached successful native circuit import and numerical DC check, then MediaStore denied write access to the reused test-owned URI when replacing its payload with invalid UTF-8. Both prior run 52331976576 failures were caused by a legacy-only record assertion against XML export (removed). Default instrumentation now uses a real debug-only non-exported AndroidX FileProvider scoped to a dedicated cache directory. Espresso still stubs the picker result; ContentResolver, bridge, XML export/import, UTF-8 rejection and binary roundtrip remain real. The DC fixture must measure 5 V before export and is paused before serialization. Existing post-import numerical tolerances unchanged. Optional external provider probe remains available using `adb shell am instrument -w -e class io.github.mason82dotcom.circuitsim.EngineSmokeTest#nativeDocumentRoundTrip -e documentFixture media-store io.github.mason82dotcom.circuitsim.test/androidx.test.runner.AndroidJUnitRunner`. Default green instrumentation does not certify MediaStore, OEM picker or physical-device integration. No production main-manifest permissions changed.
