import {test} from 'node:test';
import assert from 'node:assert/strict';
import {thermalFromMeasuredLoss,thermalFromLossTrace} from '../web/power-mosfet-thermal.mjs';
test('only dissipative DUT energy feeds explicitly supplied thermal impedance',()=>{
 const e={measuredDurationS:1e-3,resistorJ:1e-3,channelJ:2e-3,diodeJ:1e-3,esrJ:0,dissipatedJ:4e-3,numericalResidualJ:10,storedDeltaJ:20};
 const options={ambient:25,branches:[{R:2,tau:1e-3}]},r=thermalFromMeasuredLoss(e,options);
 assert.equal(r.meanPowerW,4);assert.ok(Math.abs(r.energyJ-.004)<1e-15);
 assert.ok(Math.abs(r.finalC-(25+8*(1-Math.exp(-1))))<1e-10);assert.equal(r.energyCheck,true);
 assert.throws(()=>thermalFromMeasuredLoss({...e,dissipatedJ:1},options));
 assert.throws(()=>thermalFromMeasuredLoss({...e,diodeJ:-1},options));assert.throws(()=>thermalFromMeasuredLoss(e));
});

test('sub-nanosecond accepted steps preserve loss energy and agree with independent convolution',()=>{
 const intervals=[{duration:0.5e-9,power:20},{duration:0.5e-9,power:0},{duration:0.5e-9,power:5},{duration:0.5e-9,power:0}];
 const e={measuredDurationS:2e-9,resistorJ:0,channelJ:12.5e-9,diodeJ:0,esrJ:0,dissipatedJ:12.5e-9};
 const opt={ambient:25,branches:[{R:2,tau:1e-6},{R:3,tau:1e-3}]},r=thermalFromLossTrace(intervals,e,opt);
 const expected=25+opt.branches.reduce((s,b)=>s+b.R*(-Math.expm1(-0.5e-9/b.tau))*(20*Math.exp(-1.5e-9/b.tau)+5*Math.exp(-0.5e-9/b.tau)),0);
 assert.ok(Math.abs(r.finalC-expected)<1e-12);assert.ok(r.energyCheck);assert.equal(r.rows.length,5);
 assert.ok(r.peakSampledC>r.finalC);assert.ok(Math.abs(r.energyJ-12.5e-9)<1e-21);
 assert.equal(thermalFromLossTrace(intervals,{...e,measuredDurationS:3e-9},opt).energyCheck,false);
 assert.throws(()=>thermalFromLossTrace([{duration:0.5e-9,power:-1}],e,opt));
});
