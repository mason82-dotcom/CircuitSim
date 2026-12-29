import {test} from 'node:test';import assert from 'node:assert/strict';
import {convertProject} from '../web/vsp-convert.mjs';
import {convertFrequencyMeter,convertFM,trimmerParts} from '../web/vsp-signals.mjs';
import {frequencyFixture,fmFixture} from './fixtures/vsp-signals-synthetic.mjs';
const edit=(factory,fn)=>{const f=factory(),p=JSON.parse(f.content);fn(p.elements);f.content=JSON.stringify(p);return JSON.stringify(f);};
test('frequency meter topology and ideal probe replacement',()=>{
 const x=convertProject(JSON.stringify(frequencyFixture()));
 assert.equal(x.adapter,'555-frequency');assert.equal(x.netCount,7);assert.equal(x.elementCount,10);
 assert.match(x.circuit,/\n165 96 96 128 96 6 0/);
 assert.match(x.circuit,/\np .* 3 0 0 0/);assert.doesNotMatch(x.circuit,/FREQ_CTL/);
 assert.ok(x.warnings.some(w=>w.includes('Scope')));
 assert.throws(()=>convertFrequencyMeter(edit(frequencyFixture,a=>a.find(e=>e.name==='Freqmeter').type='VOLT')));
});
test('FM parameters, bounded step and observed split trimmer',()=>{
 const x=convertProject(JSON.stringify(fmFixture()));
 assert.equal(x.adapter,'fm-slope');assert.equal(x.netCount,5);assert.equal(x.elementCount,10);
 assert.match(x.circuit,/\n201 96 64 96 32 0 20000 200 8 2000/);
 assert.ok(Math.abs(x.modelDetails.trimmer.c1-20e-9)<1e-20);
 assert.ok(Math.abs(x.modelDetails.trimmer.c2-30e-9)<1e-20);
 assert.ok(x.modelDetails.maxTimeStep<=1/(64*22000));assert.equal(x.modelDetails.trimmer.c2Shorted,true);
 assert.deepEqual(trimmerParts({maxCapacitance:2e-9,minCapacitance:5e-9,turnPos:.4}),[5e-9,5e-9]);
 const y=convertFM(edit(fmFixture,a=>{const t=a.find(e=>e.name==='TrimmerCapacitor');t.minCapacitance=100e-9;}));
 assert.ok(y.warnings.some(w=>w.includes('Cmin > Cmax')));assert.equal(y.modelDetails.trimmer.c1,100e-9);
});
test('reject ungrounded wiper, disconnected timer, invalid FM source',()=>{
 assert.throws(()=>convertFM(edit(fmFixture,a=>a.splice(a.findIndex(e=>e.name==='Wire'&&e.x===300&&e.y===50),1))));
 assert.throws(()=>convertFM(edit(fmFixture,a=>a[0].deviation=30000)));
 assert.throws(()=>convertFrequencyMeter(edit(frequencyFixture,a=>a.splice(a.findIndex(e=>e.name==='Wire'&&e.x===475&&e.y===250),1))));
});
