# Leistungs-MOSFET: statische Reduktion (Prüfzweig)

Qucs GPL-Quellstand 690d2ad9a859c50d79ea9d56ad52b4e370ea9c54, qucs/qucs-lib/library/MOSFETs.lib: fünf vollständige Makronetzlisten als Quellenbeleg. Die Qucs-MOSFET-Reihenfolge G/D/S/B ist anhand qucs/qucs/components/mosfet_sub.cpp, die Diodenreihenfolge K/A anhand qucs-core/src/components/devices/diode.cpp (NODE_C=0, NODE_A=1) belegt. Externe Pins G/D/S. Der Adapter akzeptiert nur exakt diese 15-elementige Topologie. Sechs Elemente werden abgebildet (MOSFET, RD, RS, RG, RDS, Body-Diode). Neun Hilfselemente des dynamischen Netzwerks und alle nicht abgebildeten Modellparameter bleiben in der Originalquelle und im Quellbericht erfasst. Kein Rückschluss auf Gleichwertigkeit des vollständigen Qucs-Makros. Keine Hersteller-Originalmodelle.

Der separate native DC-Prüfaufbau deaktiviert die interne Body-Diode und verwendet die separate Diode mit IS/N/RS. BV=0 schaltet den nicht geprüften Durchbruch aus. Keine nichtlinearen Gate-/Junction-Ladungen, keine Rückerholung oder Temperatur-/Hochspannungsfreigabe. Die Nutzeroberfläche bietet fünf festgelegte DC-Prüfpunkte; kein Verlust der Makrotopologie durch Speicherung als Einzeltransistor.

Abnahme: 25 Vergleiche gegen ngspice der gleichen statischen Reduktion (nicht der vollständigen Qucs-Quelle), 1,25 µs und Messfenster 5–6 ms. Strom, Spannung, Modellzuordnung, Ohmsches Gesetz, KCL am Drain, Body-Diodenrichtung, Quellen und zeitliche Stabilität. Grenzen vorab festgelegt: Laststrom max(20 µA, 5%), Gate max(5 µA, 10%), Spannungen max(20 mV, 5%), Ohm 1 µA, KCL 10 µA. Alle Referenznetlisten, Rohmesswerte und Fehler bleiben als CI-Artefakt erhalten. Die 5-V-1-Ohm-Last begrenzt den Vorwärtsstrom auf ungefähr 5 A; keine Maximalstromfreigabe. Die separate Branch-Abnahme verhindert Unterbrechung der laufenden Haupt-CI.

## Static acceptance

Run 52527510660, commit 9b67dc7: 196 unit tests and 25/25 independent DC points passed. No dynamic or manufacturer equivalence claim.

## Isolated source-based charge components

Qucs mosfet.cpp explicitly uses Cgso*W and Cgdo*W; diode.cpp uses pnCapacitance and pnCharge plus diffusion. The new isolated fixtures map only overlap and nominal reverse depletion (0–10 V) with a 256-point table; independent analytic integral and native charge/branch measurements. Thirty cases (five parts, three branches, charge/discharge), relative charge tolerance 0.5%, no full macro switching equivalence. IRF730 GD overlap is only 1 fF; retain this source value rather than invent a Miller charge. Actual auxiliary D2/D3/D4/FI1/FI2/EV16 network, intrinsic channel charge, diode series resistance coupling, recovery and breakdown remain outside the isolated model. Original source and limitations available in JSON; no new model is merged into the primary PR while its CI runs.

## Source-decimal boundary correction

Run 52529086974 stopped during unit testing before browser charge acceptance: IRF730 Cgdo=1e-11 F/m, W=100u m, so Cgd=1e-15 F exactly in the source. Binary suffix multiplication produces 9.999999999999999e-16 F and trips the native minimum. Normalize the overlap product to 15 significant decimal digits (source inputs at most six significant digits), with no floor/clamp. Explicit tests preserve 1 fF and reject 0.999 fF; no solver minimum or charge acceptance tolerance was changed. Independent calculation of the 256-point reverse-depletion tables over 200 evenly spaced 0.05–10 V points found a maximum relative integral error of 0.026278%, not a browser or manufacturer acceptance result.

## Measured endpoint correction

Run 52530546006: 197/197 unit tests, 25/25 DC comparisons, 26/30 isolated charge tests. Raw artifact 18148149740 shows the four failed discharge traces (IRFZ34N GS/GD, IRF730 GS/GD) each contain exactly one out-of-domain sample: the first dielectric voltage is 10.000000000000002 V, one IEEE-754 binary64 ULP above 10 V. All other samples are inside the domain. Independent replay of these raw traces gives maximum relative charge-integral residual 2.60e-14. Canonicalize only that exact adjacent upper-endpoint value for evaluating measured samples; reject the next representable value and every other out-of-range value. Raw measurements are retained and adjustments counted. The analytic function, simulator, charge tolerance (0.5%), and source parameters remain unchanged. A new complete browser run is required; the replay is not a new CI PASS.

## Accepted isolated-component profile and integration

Run 52533874920 at ab1fdb1: 198/198 unit tests, 25/25 independent static ngspice comparisons, 30/30 native isolated charge fixtures. Exact measured one-ULP normalization occurred four times. Observed maxima: {"maxLoadDifferenceA":0.0002370490969606509,"maxGateDifferenceA":2.4868995751603563e-16,"maxVoltageDifferenceV":0.0023705146746479944,"maxRelativeChargeResidual":0.00002601145637139929,"endpointAdjustments":4}. These are bounded reduced-model and isolated-component results, not a fully coupled power MOSFET switching model. The same 55 cases are now a regular PR workflow targeting main and a main push check. Full regression of the integrated PR is required. No claim of manufacturer original model, full Qucs equivalence, calibrated Miller network, reverse recovery, avalanche, switching losses or thermal coupling.
