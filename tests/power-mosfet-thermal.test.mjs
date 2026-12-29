import {test} from 'node:test';
import assert from 'node:assert/strict';
import {thermalFromMeasuredLoss} from '../web/power-mosfet-thermal.mjs';
test('only dissipative DUT energy feeds explicitly supplied thermal impedance',()=>{
 const e={measuredDurationS:1e-3,resistorJ:1e-3,channelJ:2e-3,diodeJ:1e-3,esrJ:0,dissipatedJ:4e-3,numericalResidualJ:10,storedDeltaJ:20};
 const options={ambient:25,branches:[{R:2,tau:1e-3}]},r=thermalFromMeasuredLoss(e,options);
 assert.equal(r.meanPowerW,4);assert.ok(Math.abs(r.energyJ-.004)<1e-15);
 assert.ok(Math.abs(r.finalC-(25+8*(1-Math.exp(-1))))<1e-10);assert.equal(r.energyCheck,true);
 assert.throws(()=>thermalFromMeasuredLoss({...e,dissipatedJ:1},options));
 assert.throws(()=>thermalFromMeasuredLoss({...e,diodeJ:-1},options));assert.throws(()=>thermalFromMeasuredLoss(e));
});
