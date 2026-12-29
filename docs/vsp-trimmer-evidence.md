# Trimmer capacitor serialization and static model evidence

Read-only inspection of user-supplied VoltSim 0.3.20.2, versionCode 92, XAPK SHA-256 80fa0ab895e8295c3dc65dd8341ba75da8b41ab5ab99998f58b9722b17dc3711. classes3.dex SHA-256 b1534118b286ad465e5fdad7c3ace40766c73376e2b58b79964c64ab697643d9.

Obfuscated class Ll6f; identifies its record as TrimmerCapacitor. Method y1 associates c0 with maxCapacitance, d0 with minCapacitance and b0 with turnPos. Method q2 computes e0 = Math.max(c0*b0,d0) and f0 = Math.max(c0*(1-b0),d0). Method v0 returns three posts. The two capacitive branches are inferred from the node accesses in q2/s2/w; the FM example connects the second endpoint and middle terminal to ground explicitly. The converter freezes C1 according to the observed formula on serialized fields and omits the shorted C2. It does not claim that runtime deserialization, history, initial state or pin orientation in other builds is identical. Inverted min/max values are deliberately not repaired. No proprietary bytecode or original project is included.

Pinned CircuitJS1 FMElm uses carrier, signal, maxVoltage, deviation in that order. ProbeElm has a frequency display enum but its source notes frequency is not computed; use CircuitSim synchronized capture frequency estimator instead. No assertion of original FM demodulation accuracy.
