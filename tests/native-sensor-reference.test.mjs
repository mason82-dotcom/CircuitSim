import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ntcResistance,ldrResistance} from '../web/native-sensor-reference.mjs';
test('NTC reference reproduces calibration points and decreases with temperature',()=>{
 assert.equal(ntcResistance(25),10000);assert.equal(ntcResistance(50),3605);
 assert.ok(ntcResistance(-40)>ntcResistance(0));assert.ok(ntcResistance(75)<3605);
 assert.throws(()=>ntcResistance(-274));assert.throws(()=>ntcResistance(25,1,2));
});
test('native LDR is linear in slider illumination, not a physical power law',()=>{
 assert.deepEqual(ldrResistance(.5),{lux:5000.1,resistance:50009});
 assert.equal(ldrResistance(0).resistance,100009);assert.equal(ldrResistance(1).resistance,9);
 assert.throws(()=>ldrResistance(1.01));
});
