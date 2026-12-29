import {test} from 'node:test';
import assert from 'node:assert/strict';
import {protectionHeatStep,constantTripTime} from '../web/native-protection-reference.mjs';
test('independent I squared t accumulation and cooling',()=>{
 assert.ok(Math.abs(protectionHeatStep(0,.5,.001,.003)-.000249)<1e-14);
 assert.equal(protectionHeatStep(.0001,0,1,.003),0);
 assert.equal(constantTripTime(0,.003),Infinity);
 assert.ok(Math.abs(constantTripTime(.5,.003)-.003/.249)<1e-14);
 assert.equal(protectionHeatStep(0,-.5,.001,.003),protectionHeatStep(0,.5,.001,.003));
 assert.throws(()=>protectionHeatStep(0,1,0,.003));
});
