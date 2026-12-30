// SPDX-License-Identifier: GPL-2.0-or-later
// Every pre-existing browser gate is assigned exactly once.
export const shards=Object.freeze({
  "core": [
    "tests/native-startup-order-browser.mjs",
    "tests/native-catalog-browser.mjs",
    "tests/native-preview-browser.mjs",
    "tests/native-construction-browser.mjs",
    "tests/native-ccii-electrical.mjs",
    "tests/native-passive-controls-electrical.mjs",
    "tests/native-connectivity-electrical.mjs",
    "tests/native-bus-electrical.mjs",
    "tests/native-bus-transceiver.mjs",
    "tests/native-io-electrical.mjs",
    "tests/native-data-io.mjs",
    "tests/native-audio-io.mjs",
    "tests/native-switch-source-protection.mjs",
    "tests/native-switch-voltage-electrical.mjs",
    "tests/native-sweep-electrical.mjs",
    "tests/native-noise-antenna.mjs",
    "tests/native-sensor-meter-electrical.mjs",
    "tests/native-meter-display-browser.mjs",
    "tests/native-wattmeter-legacy.mjs",
    "tests/native-stop-trigger.mjs",
    "tests/native-push-and-testpoint.mjs",
    "tests/native-graphic-instruction.mjs",
    "tests/native-switch-electrical.mjs",
    "tests/browser.mjs",
    "tests/recovery-browser.mjs",
    "tests/mobile-ui-browser.mjs",
    "tests/mobile-engine-browser.mjs",
    "tests/scope-tools-browser.mjs",
    "tests/sweep-browser.mjs",
    "tests/tool-settings-browser.mjs",
    "tests/offline.mjs",
    "tests/catalog-electrical.mjs"
  ],
  "digital": [
    "tests/native-logic-electrical.mjs",
    "tests/native-sequential-electrical.mjs",
    "tests/native-digital-functions-electrical.mjs",
    "tests/native-custom-logic.mjs",
    "tests/native-ganged-multiplexer.mjs",
    "tests/native-sequence-generator.mjs",
    "tests/native-display-electrical.mjs",
    "tests/native-preset-counters.mjs",
    "tests/native-memory-electrical.mjs",
    "tests/native-mixed-signal-electrical.mjs"
  ],
  "analog": [
    "tests/native-timing-electrical.mjs",
    "tests/native-reference-ics.mjs",
    "tests/native-opamp-electrical.mjs",
    "tests/native-analog-routing-electrical.mjs",
    "tests/native-amplifier-variants.mjs",
    "tests/native-signal-timing-electrical.mjs",
    "tests/native-state-resonance-electrical.mjs",
    "tests/native-battery-electrical.mjs",
    "tests/native-polar-gyrator-electrical.mjs",
    "tests/native-transmission-line.mjs",
    "tests/native-power-electrical.mjs",
    "tests/native-opto-electrical.mjs",
    "tests/native-special-electrical.mjs",
    "tests/native-ujt-electrical.mjs",
    "tests/native-named-controlled.mjs",
    "tests/native-subcircuit-hierarchy.mjs",
    "tests/native-diode-electrical.mjs",
    "tests/native-electromechanical-electrical.mjs",
    "tests/native-lamp-electrothermal.mjs",
    "tests/native-magnetic-electrical.mjs",
    "tests/native-custom-transformer.mjs",
    "tests/native-motor-protection.mjs",
    "tests/native-relay-coil.mjs",
    "tests/native-relay-set-reset.mjs",
    "tests/native-three-phase-motor.mjs",
    "tests/native-triode-electrical.mjs",
    "tests/native-regulator-positive.mjs"
  ],
  "charge": [
    "tests/native-trimmer-electrical.mjs",
    "tests/native-dynamic-trimmer-electrical.mjs",
    "tests/native-diffusion-electrical.mjs",
    "tests/native-mos-capacitance-electrical.mjs",
    "tests/native-bjt-charge-electrical.mjs",
    "tests/transistor-electrical.mjs",
    "tests/transistor-curves-browser.mjs",
    "tests/transistor-subckt-browser.mjs",
    "tests/transistor-controlled-browser.mjs",
    "tests/transistor-charge-browser.mjs",
    "tests/nonlinear-capacitance-browser.mjs"
  ]
});
export function validateShardReports(reports){
 const errors=[],results=[];
 for(const [name,expected] of Object.entries(shards)){
  const report=reports[name];
  if(!report||report.shard!==name||!Array.isArray(report.results)){errors.push(name+': missing or malformed report');continue;}
  const rows=report.results;
  if(rows.length!==expected.length||rows.some((r,i)=>r.suite!==expected[i]))errors.push(name+': missing, duplicated or out-of-order suites');
  if(rows.some(r=>r.status!==0||r.signal!==null||r.error!==null))errors.push(name+': failed suite');
  results.push(...rows);
 }
 for(const name of Object.keys(reports))if(!Object.hasOwn(shards,name))errors.push(name+': unknown shard');
 return {pass:errors.length===0,expected:Object.values(shards).flat().length,observed:results.length,passed:results.filter(r=>r.status===0&&r.signal===null&&r.error===null).length,errors,results};
}
