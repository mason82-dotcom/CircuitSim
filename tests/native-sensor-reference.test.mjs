import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ntcResistance,ldrResistance} from '../web/native-sensor-reference.mjs';
test('NTC reference reproduces calibration points and decreases with temperature',()=>{
 assert.equal(ntcResistance(25),10000);assert.equal(ntcResistance(50),3605);
 assert.ok(ntcResistance(-40)>ntcResistance(0));assert.ok(ntcResistance(75)<3605);
 assert.throws(()=>ntcResistance(-274));assert.throws(()=>ntcResistance(25,1,2));
});
test('native LDR is linear in slider illumination, not a physical power law',()=>{
 assert.ok(Math.abs(ldrResistance(.5).lux-4951.1)<1e-8);assert.equal(ldrResistance(.5).resistance,50499);
 assert.equal(ldrResistance(0).resistance,99999);assert.equal(ldrResistance(1).resistance,999);assert.equal(ldrResistance(.1).resistance,90099);assert.equal(ldrResistance(.9).resistance,10899);assert.deepEqual(ldrResistance(.109),ldrResistance(.1));
 assert.throws(()=>ldrResistance(1.01));
});
