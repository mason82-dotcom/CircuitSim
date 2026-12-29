# VoltSim functional reference — 0.3.20.2

Independent functional requirements based on static package inventory of a user-supplied XAPK. No proprietary executable, resources, strings tables, graphics, or decompiled implementation are committed. The file was not executed; presence of resource names is not proof of working features. No claims of compatibility with the proprietary project format.

Package: com.fallenbug.circuitsimulator; version 0.3.20.2 (92); manifest minimum SDK 23, target SDK 37; base + arm64-v8a + xxxhdpi splits; five DEX files. Kotlin/Compose/Material3, Room, DataStore and QuickJS library observed. UI resources indicate JavaScript-defined ICs, scope acquisition/trigger/time and range measurements, custom IC exchange, project backup and hardware sensors. Actual behavior and license provenance of the proprietary package were not tested.

## Functional gap analysis

| Domain | Reference features indicated | CircuitSim / pinned CircuitJS1 basis | Next acceptance |
|---|---|---|---|
| Editor | wiring, rotate, duplicate, undo/redo, multiselect, grid | upstream editor, wrapper touch layout | device touch acceptance |
| Analog | RLC, diode variants, BJT, JFET, MOSFET, SCR, TRIAC, transformers, controlled sources | many matching upstream element classes | per-model reference tests, identify missing variants |
| Digital | gates, counters, FF, ADC/DAC, multiplexers, shift registers, 40xx/74xx | upstream gate/chip classes and custom logic | catalog/model truth-table audit, no claim of complete IC family parity |
| Instruments | meter, scope, trigger, range, sample rate, frequency | wrapper RMS/trace; upstream ScopeTrigger/ScopeFFT classes | scope UX, trigger, frequency and multichannel acceptance |
| Projects | folders, pinning, backup, custom IC import/export | local project save/load/delete; upstream subcircuits | fix initialization race, backup and folder workflows |
| Sensors/audio | microphone, light, acceleration, gyro, magnetic field, proximity, battery, sound | upstream audio elements; physical sensors unverified | optional native permissions and calibration |
| Script chips | user JavaScript-based ICs | upstream custom logic/subcircuit classes; no equivalent script runtime confirmed | sandboxed design and deterministic limits |
| Distribution | native Android package | static web build / offline cache pending acceptance | independent package ID, signed release pipeline, device test |

## Priorities

P0: fix local project load regression and verify offline cold start. P1: Android wrapper and signed debug build using independent identity. P2: component catalog and oscilloscope workflow; reference models. P3: project backup, sensor inputs and custom ICs; no billing/ad services needed for core functionality. No use of third-party proprietary implementation or credentials.

## 0.2.6-dev functional increment

Single voltage channel: frequency and period via hysteretic rising crossings, FFT with Hann window and adaptive-step interpolation, spectrum display. JSON project backup/merge with strict format, size and duplicate checks; native Android document bridge reused. Six new synthetic tests and extended real-engine browser acceptance. FFT resolution depends on capture length; no trigger or multichannel acquisition yet. Android runtime and new function acceptance pending.

## 0.2.7-dev scope increment

Independent 1–4 synchronous differential voltage channels, CH1 rising/falling trigger and level, 1–1000 ms single-shot timebase, bounded samples, interpolated trigger/end, shared-scale envelope display, channel RMS/peak-to-peak and CSV. Five new synthetic tests plus real-engine 2-channel DC and rising-edge AC browser checks. No pretrigger, per-channel scale or continuous sweep yet. Android/device runtime verification pending.

CI 52301275955: 22/23 own JS tests passed; the sole failure was a falling-trigger exact equality (1.0000000000000002 V vs 1 V). CH1 at the interpolated trigger point is now explicitly assigned the requested trigger level, while other channels retain linear interpolation. Browser/Android checks were skipped by the failed unit-test gate; corrected CI pending.

## 0.2.8-dev examples increment

Full pinned CircuitJS1 catalog (373 files) plus three local examples; dynamic search/category/source filtering, five documented VoltSim functional analogues, per-file inventory and offline asset validation. Separate all-example import audit and offline UI smoke test. See docs/voltsim-examples.md. No claim of full proprietary VoltSim catalog parity.
