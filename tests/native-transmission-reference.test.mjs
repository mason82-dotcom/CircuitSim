import {test} from 'node:test';
import assert from 'node:assert/strict';
import {matchedSourceStep} from '../web/native-transmission-reference.mjs';
test('matched source launches half supply, matched load has no reflection',()=>{
 const r=matchedSourceStep({voltage:6,Z0:50,load:50,delay:1e-6});
 assert.equal(r.incident,3);assert.equal(r.reflection,0);assert.equal(r.loadVoltage,3);assert.equal(r.loadCurrent,.06);assert.equal(r.returnTime,2e-6);
});
test('both reflection polarities and signed excitation',()=>{
 const low=matchedSourceStep({voltage:6,Z0:50,load:25,delay:1e-6});
 const high=matchedSourceStep({voltage:6,Z0:50,load:100,delay:1e-6});
 assert.equal(low.reflection,-1/3);assert.equal(high.reflection,1/3);assert.equal(low.loadVoltage,2);assert.equal(high.loadVoltage,4);
 assert.equal(matchedSourceStep({voltage:-6,Z0:50,load:100,delay:1e-6}).loadVoltage,-4);
 assert.throws(()=>matchedSourceStep({voltage:6,Z0:0,load:50,delay:1e-6}));
});
