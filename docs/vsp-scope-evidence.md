# VSP scope serialization evidence

Observed on the user-supplied VoltSim Android package, versionName 0.3.20.2, versionCode 92. Read-only inspection; no application code or key included.

- XAPK SHA-256: 80fa0ab895e8295c3dc65dd8341ba75da8b41ab5ab99998f58b9722b17dc3711
- Base APK SHA-256: ac983b3ba017e71685951aeb1098150d37d663ffe8d8f2d0d0126559235ace55
- classes3.dex SHA-256: b1534118b286ad465e5fdad7c3ace40766c73376e2b58b79964c64ab697643d9

The serializer for OscilloscopeProperty calls a property serializer that reads an integer and resolves it via the enum's explicit ID getter, not ordinal. The inspected enum initializer (obfuscated type Lta9;) constructs VOLTAGE with ordinal 1 / ID 0, and CURRENT with ordinal 2 / ID 3. Its constructor stores the explicit ID, and the serializer writes that getter. Thus only these two IDs are enabled here. Other IDs are not asserted: the enum includes a duplicate explicit ID in the inspected build.

Three decoded user samples were reopened locally: 3 assignments with code 3 (L1/R2/C1) and 3 with code 0 (R6/V1/PR1), total six. The converter keeps raw IDs and source UUIDs and reports voltage V or current A for these codes. This does not establish signed polarity conventions, exact transfer functions, behavior in other VoltSim versions, or automatic scope acquisition. No user file, proprietary bytecode, or key is copied into the repository.
