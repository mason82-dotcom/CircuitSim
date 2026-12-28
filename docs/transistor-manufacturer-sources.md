# Manufacturer model acquisition register

Verified manufacturer source pages, checked 2026-12-28. These are references, **not installed simulation models**. No parameter fits from datasheet ratings or redistribution of third-party SPICE files. Obtain model card privately, record exact part/variant, source URL, revision, SHA-256 and license; parse strictly, compare against independent SPICE and datasheet curves before inclusion. Unsupported parameters/subcircuits must not be silently removed.

| Part | Source | Status |
|---|---|---|
| BC547 | https://www.onsemi.com/pub/Collateral/BC546-D.PDF | Datasheet; variant A/B/C required |
| BC557 | https://www.onsemi.com/pdf/datasheet/bc556b-d.pdf | Datasheet; variant A/B/C required |
| 2N3904 | https://www.onsemi.com/products/discrete-power-modules/general-purpose-and-low-vcesat-transistors/2n3904 | Product reference; card not obtained |
| BD139 | https://www.st.com/en/power-transistors/bd139.html | PSpice ZIP v1.0, 2016-06-15; direct URL https://www.st.com/resource/en/spice_model/bd139_spice.zip; retrieval failed; not inspected |
| BD140 | https://www.st.com/en/power-transistors/bd140.html | PSpice ZIP listed; not inspected |
| TIP122 | https://www.st.com/en/power-transistors/tip122.html | Darlington reference; internal network not inferred |
| IRF540N | https://www.infineon.com/part/IRF540N | Power MOSFET PSpice library reference; not inspected |
| IRLZ44N | https://www.infineon.com/part/IRLZ44N | Power MOSFET reference; not inspected |
| 2N7000 | https://www.onsemi.com/products/discrete-power-modules/mosfets/small-signal-mosfets/2n7000 | Product reference; card not obtained |
| BS170 | https://www.onsemi.com/download/data-sheet/pdf/mmbf170-d.pdf | onsemi shared BS170/MMBF170 datasheet reference; exact model card unverified |
| 2N2222 | https://www.microchip.com/en-us/product/2n2222a-transistor | 2N2222A variant reference only; original 2N2222 model card unverified |

## Local preflight (no redistribution)
```sh
node scripts/audit-transistor-model.mjs /private/path/BD139.lib \
 --manufacturer STMicroelectronics --part BD139 \
 --source https://www.st.com/resource/en/spice_model/bd139_spice.zip --revision 1.0
```
The audit hashes the exact local bytes, records supplied metadata (not verified provenance), and reports whether a single model card can be converted without dropping unknown parameters. Strict three-terminal subcircuits, including bounded parameter-free hierarchy, may now return SUBCKT_CANDIDATE with pin names but no verified pin mapping. Unsupported subcircuits and standalone multi-card files are rejected. Candidate status is not electrical validation or license clearance. No vendor files downloaded successfully in this pass; no third-party model bytes committed. Keep reports/files local until redistribution permission is verified.
