import {test} from 'node:test';
import assert from 'node:assert/strict';
import {shards,validateShardReports} from '../scripts/browser-acceptance-plan.mjs';
const complete=()=>Object.fromEntries(Object.entries(shards).map(([shard,suites])=>[shard,{shard,results:suites.map(suite=>({suite,status:0,signal:null,error:null}))}]));
test('all 53 browser suites assigned exactly once',()=>{
 const suites=Object.values(shards).flat();
 assert.equal(suites.length,53);assert.equal(new Set(suites).size,53);
 assert.ok(suites.includes('tests/native-dynamic-trimmer-electrical.mjs'));
 assert.ok(suites.includes('tests/native-bjt-charge-electrical.mjs'));
 assert.ok(suites.includes('tests/native-analog-routing-electrical.mjs'));
 assert.ok(suites.includes('tests/native-amplifier-variants.mjs'));
 assert.ok(suites.includes('tests/native-signal-timing-electrical.mjs'));
 assert.ok(suites.includes('tests/native-state-resonance-electrical.mjs'));
 assert.ok(suites.includes('tests/native-startup-order-browser.mjs'));
 assert.ok(suites.includes('tests/native-connectivity-electrical.mjs'));
 assert.ok(suites.includes('tests/native-bus-electrical.mjs'));
 assert.ok(suites.includes('tests/native-bus-transceiver.mjs'));
 assert.ok(suites.includes('tests/native-io-electrical.mjs'));
 assert.ok(suites.includes('tests/native-battery-electrical.mjs'));
 assert.ok(suites.includes('tests/native-polar-gyrator-electrical.mjs'));
 assert.ok(suites.includes('tests/native-transmission-line.mjs'));
 const a=validateShardReports(complete());assert.equal(a.pass,true);assert.equal(a.passed,53);
});
test('failed suite, missing shard and duplicate cannot release',()=>{
 const a=complete();a.charge.results[0].status=124;assert.equal(validateShardReports(a).pass,false);
 const b=complete();delete b.digital;assert.equal(validateShardReports(b).pass,false);
 const c=complete();c.digital.results[1]=c.digital.results[0];assert.equal(validateShardReports(c).pass,false);
 const d=complete();d.core.results.pop();assert.equal(validateShardReports(d).pass,false);
});
