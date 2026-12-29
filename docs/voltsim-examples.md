# Example libraries: source and coverage

Pinned CircuitJS1 602b43ac2c3b17ca7afcd6a2649ead84bec6054f: 373 text files under ts/public/circuits, 367 menu entries, 366 unique listed files, no missing menu references. Seven unlisted files: analogrecip.txt, avr8js-analog.txt, avr8js-logic.txt, avr8js-strobe.txt, jsinterface.txt, motorprotect.txt, relays.txt. Regression fixtures in auto-tests/gen and auto-tests/src are not a user example library. Three original CircuitSim reference circuits bring the catalog to 376 entries.

## VoltSim reference

User-supplied XAPK 0.3.20.2 (base plus splits), SHA256 80fa0ab895e8295c3dc65dd8341ba75da8b41ab5ab99998f58b9722b17dc3711: no separate example circuit files/database found in assets; static DEX strings indicate Example/ExampleGroup tables, ExamplesRemoteMetadata and refreshExamples. This suggests an online-updated catalog; not a verified complete inventory. Official gallery https://www.voltsimulator.com/gallery/ renders a dynamic list. Terms of use dated 2026-10-22 https://www.voltsimulator.com/about/terms.html sections 4 and 7 restrict redistribution and automated collection. Do not copy their original example assets or scrape private/paid data. Publicly documented concepts (https://www.voltsimulator.com/ and https://www.voltsimulator.com/circuits/555-timer-astable/) are mapped to GPL upstream analogues:

| Concept | CircuitJS1 file | Limitation |
|---|---|---|
| Digital counter with display | deccounter.txt | Independent decimal counter topology |
| Bandpass filter | bandpass.txt | Independent RLC values/topology |
| 555 pulse width modulation | 555pulsemod.txt | Signal PWM example, not exact motor-load circuit |
| Sample and hold | samplenhold.txt | Independent transistor/opamp implementation |
| 555 astable oscillator | 555square.txt | Independent square-wave generator; component values may differ |

No VoltSim original example was republished; five documented concepts covered, full VoltSim online catalog count and file format unknown. For authorized user-owned exports, inspect the exact files first; a format converter is not implemented. Catalog static inventory checks and import smoke tests do not establish numerical equivalence, complete hardware behavior, or physical safety.

## Build artifact verification

Independent comparison of CI 52301563069 web artifact 18053705580 and source artifact 18052577170: all 373 upstream examples are already shipped, byte-for-byte identical, under circuitjs/circuits/ (Vite copyPublicAssets). 335 legacy-text files, 38 XML files, 371611 total source bytes, maximum 16179 bytes (alu74181.txt). First catalog build 52302875958 incorrectly assumed dist/circuits/; corrected path in manifest generator, local fetch allowlist and tests. Full catalog UI and import audit still require new CI execution.

## Official gallery reference — 2026-12-28

Public page https://www.voltsimulator.com/gallery/ exposes Examples and Community tabs, search, filters, a paginated load-more action and app opening. The retrieved HTML only contains the loading state and JavaScript requirement, not an enumerated set of circuits or downloadable project files. Total VoltSim gallery count remains unknown. Sections 4 and 7.3 of https://www.voltsimulator.com/about/terms.html distinguish built-in examples from community projects and restrict automated collection; community workspace rights are not a general redistribution license for another public repository. No gallery scraping or protected circuit extraction is used.

Add explicitly labeled links to the official gallery and the public NE555 guide in the local library. On Android only a direct main-frame gesture from HOME can open either exact URL in an external browser; the WebView remains local-only, and the app still has no INTERNET permission. No remote dependency for simulation.

CI 52303394053 (1613a21): build and separate catalog-audit job PASS; all 376 bundled CircuitSim/CircuitJS1 circuits produced IMPORT_PASS, including re-export. This verifies import smoke coverage, not electrical correctness for all examples. Android runtime still tracked separately.

## Offline gallery (0.2.9-dev)

376 bundled examples displayed as a paginated, searchable card gallery with a list-view alternative, category/source/favorites filtering and local persistent favorites. Preview paths are generated during build from actual top-level legacy/XML element coordinates; they are simplified geometry, not faithful electrical symbols, with a 400-record cap and explicit fallback for blank circuits. No external images, requests or accounts. The five VoltSim analogues remain distinct; official external references are optional. Browser tests cover pagination, local preview, favorite persistence and load; offline cold navigation tests card preview, favorite and example import without connectivity. Original VoltSim community/built-in data and format conversion are not included.

## 0.2.10-dev preview refinement

Common resistor, capacitor, inductor, diode, voltage-source and ground symbols now generated from actual top-level coordinates; XML routed wires use their stored polyline. Other elements retain generic markers; this is a simplified thumbnail, not a fully rendered schematic. The 400-record cap and blank fallback remain. Unit tests cover routed wire geometry and common symbols. 0.2.9 browser and offline gallery acceptance PASS (52304534120).

## 0.2.11-dev technical descriptions and electrical tests

Every local example has German category metadata and a source-based description (generic category description where no authored note exists). Fifteen individually authored technical notes include theoretical values, assumptions and topology caveats; other entries are not individually electrically characterized. Record inventory is explicitly distinguished from a complete component/netlist count. Separate engine tests on the actual upstream ohms.txt, voltdivide.txt and wheatstone.txt use the pinned values and measured element voltages/currents; the balanced bridge diagonal is inferred from equal upper drops. Tests do not establish all 376 circuits electrically validated. Results are archived in catalog-electrical.json. No original VoltSim data added.

## Original-data import (0.2.12-dev)

Official gallery rechecked 2026-12-28: public page is dynamic, not a bulk file export. Terms sections 4 and 7.3 restrict automated collection and distinguish community usage from redistributing the entire catalog in another app. No genuine VoltSim export has been supplied or identified in the available files; no claim of original dataset acquisition. New separate offline archive preserves user-selected authorized exports byte-for-byte, records optional user-entered provenance (unverified), SHA-256, filename, length and heuristic container type, and prevents duplicate bytes. IndexedDB storage, no remote access or script execution, 2 MiB/file and 100 files/32 MiB total. Android native SAF path handles bounded raw binary with Base64 only for transport; browser and Android export original bytes. Unknown formats remain archival only; no format converter or simulation compatibility asserted. Original archive is separate from project backup. Tests use synthetic binary fixtures, not VoltSim originals.

## KiCad interoperability (0.2.13-dev)

Official VoltSim changelog https://www.voltsimulator.com/about/changelog.html, checked 2026-12-28: version 1.0.6 adds export as a KiCad schematic; backup/restore also documented. This is a legitimate user-driven export route; no real VoltSim export has been supplied. Implemented bounded, read-only S-expression parser according to https://dev-docs.kicad.org/en/file-formats/sexpr-schematic/; inventory of top-level symbol instances, library IDs, references/values, positions, units, wire points, junctions and labels. Library definitions are not counted as placed symbols. Hierarchy and buses are explicitly unresolved; no pin-net reconstruction or simulation conversion yet. JSON root-key and binary header diagnostics are generic. Synthetic tests only, not a validated VoltSim export. Actual original dataset count remains zero.

## Native VSP interoperability (0.2.14-dev)

First user-supplied native VSP file analyzed privately. Confirmed by successful local decoding and JSON parsing: 3-byte VSP magic, big-endian uint16 schema 1, serialization ID 1 (encrypted JSON), 16-byte IV, AES-256-CBC with PKCS padding, GZIP-compressed JSON. The app-provided key and source file are not included in this repository. Implemented independent bounded envelope parser and decryption with an explicitly supplied authorized 32-byte key; no embedded default or key extraction. Original JSON includes a stringified content object with elements, plottedValues, and optional presets/settings. Initial converter supports only disjoint single-source series loops on the observed coordinate grid with straight wires, ideal AC sinusoidal source, resistor, inductor and capacitor; rejects other types, geometry, nonzero internal resistance and ambiguous connections. Post and Text records, source labels, UIDs and plotted scope data remain in original data; output adds one reference ground per isolated loop. Model equivalence pending. Tests are synthetic, no original file or data republished. The uploaded file was decoded and converted privately; the local browser policy blocked engine execution, so numerical engine validation of that exact file remains open. CI adds synthetic decryption, conversion and engine import checks.

CI 52307873709 (0.2.13-dev): unit tests passed; browser failed because #original-section summary matched both the outer and nested analysis disclosure. Restrict tests to the direct child summary. No product behavior change.

## Second native export: PWM motor example (0.2.15-dev)

A second user-supplied VSP file independently decoded privately with the same schema, serialization, AES-CBC and GZIP structure. It contains routed wires, explicit posts, timer, MOSFET, potentiometer, diodes, DC source/rail, capacitors, motor and scope probe. The serializer can omit zero-valued coordinates. Added independent geometry analyzer preserving all routed vertices (including off-grid coordinates), grouping only shared explicit wire vertices, reporting possible interior touches without connecting them, matching scope UUIDs, and recording candidate upstream element types and observed parameters. Engine codes verified against the pinned CircuitJS source: TimerElm 165, DCMotorElm 415, MosfetElm f, PotElm 174, DiodeElm d, RailElm R, GroundElm g, ProbeElm p. These are candidates, not proven model/pin compatibility. No automatic PWM project conversion, no original data or key committed. Four synthetic tests and browser analysis export check. Full PWM conversion requires verified IC555, MOSFET and potentiometer terminal geometry, diode model and motor equivalence; no silent substitutions.

## Experimental OPV/NPN regulator adapter (0.2.16-dev)

Third user export decoded privately. The pinned upstream `opamp-regulator.txt` confirms the reference topology. Added a narrow, explicit candidate adapter for a Zener reference, OPV, NPN series transistor, one triangular rail, ground and five resistors. Requires observed orientation/flags/height, strict seven-node connection pattern, non-crossing routed wires and 25-unit coordinate grid. The upper OPV input is treated as noninverting, NPN left/right as collector/emitter, TriangleSource as single-terminal rail. These are geometry/topology-based inferences, not verified VoltSim runtime pin semantics. Preserves resistance, gain, limits, beta, source and diode parameters in CircuitJS text including custom diode model record 34. Uses default BJT model and assumed 1 MHz OPV GBW; drops text/scope configuration with explicit warnings. Exports a candidate only after user confirmation; no silent generic fallback. Synthetic fixtures with different values exercise acceptance/rejection and actual-engine import. No real user original or key committed. Actual numerical comparison and PWM multi-pin mapping remain open.

## Experimental PWM motor adapter (0.2.17-dev)

Strict topology matcher for the second native export pattern: 11 electrical nets after merging explicit global grounds, diode-steered timing potentiometer, NE555 reset and threshold, source resistor and two supplies. Observed pin positions are inferred from geometry and topology, not verified VoltSim runtime. Original routed wires are validated, then a new schematic uses CircuitJS LabeledNodeElm (207) with explicit named nets; no forced pixel alignment or silent rerouting. Target TimerElm flag 6, PotElm flag 5, MosfetElm legacy flag 16 (no bulk/body diode), DCMotorElm 415. Motor Kb=K and zero load torque are explicit assumptions; no flyback diode inserted, gearRatio preserved (upstream drawing uses it). Pot slider quantization and orientation need validation; scope/text omitted. Synthetic independent tests cover strict topology and rejection; browser test requires timer output swing and motor import. Actual original numerical equivalence not established. No original data or key committed.

## Unified VSP candidate import (0.2.18-dev)

Dispatch by topology markers, strict adapter rejection without fallback, common report with source SHA-256 and source UID-to-target record mapping. One explicit-confirmation action opens a converted candidate in the paused editor. Scope references retain original channel and property IDs; only target record or verified PWM output label identified, not measurement type or automatic acquisition configuration. Three supplied decoded originals re-inspected privately: six assignments (three property 3 in RLC, two property 0 in regulator, one property 0 in PWM). No property enum semantics assumed. Unknown or duplicate IDs remain unresolved or rejected. No original data or key committed. Direct import and report tested with synthetic fixtures.

## Grounded passive network adapter (0.2.19-dev)

Generalizes the limited series-loop case to grounded orthogonal networks with R/L/C, one ideal DC/sine source (or DC rail), explicit wire vertices and branches. Separate dispatch by ground/DC/rail markers, no fallback after rejection. Unions explicit wire endpoints and global ground, rejects ambiguous interiors/crossings/overlap, shorts, open branches and isolated groups. Rebuilds the target as labeled nets; report preserves source vertices and component port associations. No general semiconductor, multiple-source or multi-pin support. Scope enum semantics remain unresolved. Independent synthetic branched 12 V / 1k / 2k || 2k fixture checks 6 V across each resistor, 6 mA / 3 mA / 3 mA and Kirchhoff current balance in real engine. Synthetic only, no original data or key committed.

## Scope serialization ID evidence

Read-only DEX inspection of the supplied VoltSim 0.3.20.2 XAPK established explicit ID 0 = voltage (V) and ID 3 = current (A), not enum ordinals. All six assignments in the three supplied exports use these IDs. Report now identifies the quantity and unit; other IDs remain unverified, target polarity and actual channel acquisition are not proven. See docs/vsp-scope-evidence.md.

## Mixed voltage/current scope import (0.2.20-dev)

Four synchronized channels can measure voltage or current on two-terminal elements; labeled nodes and rails support voltage only. Mixed units render in separate stacked scales sharing time; CSV identifies units. VSP direct import configures recognized scope quantities only after verifying full target record count/order/type and labeled node names against engine proxies. Duplicate/unknown/unsupported assignments reported; channel IDs sorted and compacted into four slots, no capture automatically started. Existing scope settings reset on VSP import; no persistence of channel config in project backups. Synthetic mixed voltage/current fixture tests 6 V and 3 mA, signed target polarity not claimed equivalent to VoltSim. Actual user original engine comparison still open.

## Synchronized AC analysis (0.2.21-dev)

Fix 0.2.20 browser acceptance: open the scope disclosure after successful VSP channel assignment (test timed out on hidden input; both channel assertions had passed). Same-element U/I pairs now calculate time-weighted total P, S and PF plus fundamental phasors via time-weighted sinusoidal least squares with DC offset. Z=U1/I1, phase U−I, R/X, P1/Q1/S1. Requires stable matching frequencies (0.5%), at least three rising crossings, max step <= period/32, RMS fit residual <=5%; rejected estimates are labeled rather than displayed as exact. Total P/S includes DC and harmonics within capture; Q1 is fundamental only. No power calculation across unrelated probes or sign conversion from VoltSim. Synthetic irregular-step R/RL/RC +/-60 degrees and DC/distorted/undersampled cases; browser mixed DC and real 50 Hz resistor reference. No original electrical equivalence asserted.

Relative phase comparison: after synchronized capture, select any channel as reference. Independent per-channel frequency and fit-quality gates; positive angle means the selected channel leads the reference. Can compare current-only channels (as in the first original export), but does not infer impedance or power across unrelated elements. Unit fixture uses three currents with -60/0/+60 degrees relative to the resistive branch. Actual VoltSim polarity/runtime equivalence remains unverified.

## Expanded VSP model inventory (0.2.22-dev)

Ten additional user-provided native exports were decoded locally (403 records, 41 distinct source record types, 160 wires, 193 segments, 48 NamedNode records, two scope assignments). Added 26 candidate source types with observed parameter keys and pinned upstream class/dump-code checks where applicable. TrimmerCapacitor has no established equivalent; meter and LED array mappings are candidates only. Exact-case names are grouped separately with anchor coordinates and geometry references; same-name groups are not electrically merged automatically. Candidate registry is not a conversion allowlist, and all ten new originals are rejected by the existing narrow converters rather than approximated. No source project, original content or app key committed. 0.2.21 latest web, catalog and AC engine tests PASS; Android build blocked by Maven HTTP 429 before compilation. New independent synthetic tests exercise model inventory and named groups.

## Experimental relaxation adapter (0.2.23-dev)

Strict six-node topology for the DIAC and spark-gap original families, with linear pot used as rheostat (wiper at first terminal), one DC rail, two resistors, capacitor, LED, ideal voltage probe and explicit grounds. Original nonlinear switch parameters, LED model and brightness/color retained; target probe idealized, display settings omitted, pot orientation inferred and slider quantization possible. Original time step is not retained. Model code 203/187/162/174/p verified in pinned engine source. Synthetic fixtures check rejection and runtime oscillation/current swing. Simulation only; no physical construction or electrical equivalence claims. No original data or key committed.

CI 52331292172 unit tests PASS; real engine synthetic DIAC test measured steady state 4.2619 V and 2.235 mA instead of oscillation: the independent 1 mA holding-current fixture latched on. Corrected the synthetic holding current to 4 mA, above the steady current; no source-original model values or acceptance limits changed. Runtime retest required.

## JFET comparison adapter (0.2.24-dev)

Strict seven-node JFET/resistor comparison, with explicit gate-source connection, loaded linear supply potentiometer, two ideal ammeters and two independent LED models. Source geometry checked without implicit wire intersections; target uses labeled nets. JFET threshold retained and Kn mapped directly to legacy beta as an explicitly unverified model assumption. Gate diode is upstream default, meter precision omitted, potentiometer can be quantized. No arbitrary JFET topology or model equivalence claim. Synthetic unit and engine tests verify two finite branch currents and KCL. No originals or keys committed.

## Triode and isolated switch candidates (0.2.25-dev)

Strict seven-node triode and optocoupler topologies, explicit wire geometry, separate output return for optocoupler. Triode export contains no characteristic parameters: target default mu=93/kg1=680 assumed. Pot end positions clamped to 0.005–0.995, explicitly reported. Optocoupler uses upstream default CTR scale/LED/transistor model, lamp nominal power/voltage and thermal times preserved, initial temperature 300 K assumed. Switch position preserved, convention inferred. No common ground wire across the optocoupler; solver may add numerical floating-network reference. No real isolation safety or original electrical-equivalence claim. Independent synthetic topology/rejection tests and engine output swing / off-on test. Original data not committed.

## FM preflight (0.2.26-dev)

Native FMElm 201 accepts carrier, modulation frequency, amplitude and deviation. RF analysis reports peak instantaneous frequency and a provisional maximum timestep of 1/(32*(carrier+deviation)). Trimmer bounds and position are preserved, reversed bounds flagged, no assumed interpolation or third-pin mapping. Explicit conversion rejection until model and numerical convergence validated. Three independent synthetic tests. 0.2.25 CI 52334946380 all five jobs passed.

## FM and NE555 frequency candidates (0.2.26-dev)

Strict 7-node 555 astable/frequency meter adapter and 5-node FM detector adapter. Shared topology checks reject ambiguous geometry. Frequency meter is an ideal voltage probe, not a native frequency display (pinned ProbeElm has an uncomputed frequency field); scope legend now shows measured frequency when stable. FM source uses maximum time step 1/(64*(carrier+deviation)), bounded by 5 us. Trimmer static formula derived from supplied APK: C1=max(Cmax*p,Cmin), C2=max(Cmax*(1-p),Cmin), C2 shorted in this topology, C1 frozen. Inverted bounds retained and warned. ModelDetails report records effective values and step. See docs/vsp-trimmer-evidence.md. Independent synthetic topology, frequency and finite FM waveform tests; no original runtime equivalence or demodulation performance claim.

The earlier RF preflight remains available. Its general readiness flag remains false; the narrowly validated candidate can be exported only with explicit experimental warnings, not as a full adjustable FM converter. Static formula evidence is distinct from runtime pin/model verification.

## Six-channel LED bar candidate (0.2.27-dev)

Strict 14-node reconstruction of six branches, five reverse Zener diodes, six resistors and loaded supply potentiometer. Source bar expands to six discrete target LEDs, same source UUID maps to six target records; no ambiguous scope autoassignment. RGB channels from opaque signed ARGB and brightness parameter retained; internal LED characteristic absent, uses upstream default-led, source pin polarity inferred. Zener model parameters preserved; no automatic equivalence or original data published. Synthetic acceptance checks topology, rejection and monotonically ordered currents. Previous branch b4f89d7 independently built and accepted (73 JS/18 Python, all five CI jobs PASS); exact FM and frequency-meter decoded exports converted locally using its CI web artifact. FM serialized trimmer values yield 10 uF active branch and ideal LC resonance about 15.9 kHz, not near the 1 MHz carrier; no source value correction or demodulation fidelity claim.

## Named-net graph and 8x8 matrix candidate (0.2.28-dev)

Exact-case named links are opt-in, separately validated against explicit wire geometry and known candidate pins. Conflicting aliases on one geometric net, free labels/pins, interior touches and wire crossings rejected. Strict matrix-family mapping for two 0–5 V clocks, nine gates, linked DPDT, eight resistors and LEDArrayElm 405 (64 junctions). Source matrix polarity, DPDT throw ordering, source clock and gate characteristics remain inferred; target default LED characteristic and persistence. Generated safe net labels with original names preserved in report. Synthetic tests exercise alias rejection and four settled digital truth states; no original display-pattern equivalence claim. Actual LEDBar export privately converted using CI build 52348985762 web artifact (14 nets/24 segments/20 models). No originals or keys committed.

## Experimental discrete regulator adapter (0.2.29-dev)

Bounded horizontal BJT geometry, NPN collector above / PNP below, mirror flag must agree with base direction, beta preserved and upstream default model explicitly assumed. Exact in/gnd/out name assignment; no shorted passive components or BJT emitter, B-C tie permitted. Opt-in graph policy permits pure interior orthogonal crossings with no explicit vertex without joining them, and redundant same-geometry-net overlaps only if already connected. Default strict matrix graph unchanged. No general implicit T junction. Actual 7805 private graph inspection: 28 geometric groups, 25 resolved nets, 101 physical source ports, 88 segments, 18 BJTs. No claim of 5 V regulation or full model equality; independent synthetic PNP/NPN follower runtime test, not the original topology. Matrix original converted privately with CI 52350792794 web artifact, 21 nets / 21 target models / 16 wire segments. No source project or key committed.

## Local numerical validation (0.2.30-dev)

Added copy-only discrete regulator sweep, real engine measurement helper, signed load-current consistency, time-weighted window and refinement gates. Target 5 V criterion separate from measurement integrity; synthetic loaded follower expected to measure correctly but fail 5 V target. Original data not uploaded; actual 7805 target runtime requires local execution. See docs/regulator-validation.md.

0.2.30-dev follow-up: reduce only the discrete-regulator adapter's starting maximum timestep to 2.5 µs after a private headless target-engine sweep exposed a step-size-dependent oscillation at 5 µs. A complete repeated sweep at 2.5 µs and refinement confirmed the chosen private target gates. This is target-engine evidence, not a VoltSim original reference comparison. No original project, raw measurement data or key committed.
