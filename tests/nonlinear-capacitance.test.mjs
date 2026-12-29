import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCapacitanceLaw,depletionTable,simulateChargeRC,chargeCSV,makeNativeCapacitanceBench} from '../web/nonlinear-capacitance.mjs';
const close=(a,b,tol=1e-12)=>assert.ok(Math.abs(a-b)<=tol,`${a} vs ${b}`);
test('piecewise linear differential C integrates charge and energy exactly',()=>{
 const l=createCapacitanceLaw([[0,1e-9],[2,3e-9],[4,1e-9]]);
 close(l.capacitance(1),2e-9,1e-20);close(l.charge(2),4e-9,1e-20);close(l.energy(2),14e-9/3,1e-20);close(l.charge(4),8e-9,1e-20);
 const bipolar=createCapacitanceLaw([[-2,1e-9],[2,1e-9]]);close(bipolar.charge(-2),-2e-9,1e-20);close(bipolar.energy(-2),2e-9,1e-20);
 assert.throws(()=>l.charge(5));assert.throws(()=>createCapacitanceLaw([[0,1e-9],[0,2e-9]]));
});
test('constant C reference agrees with analytic backward Euler RC solution',()=>{
 const l=createCapacitanceLaw([[0,1e-9],[5,1e-9]]),r=simulateChargeRC(l,{resistance:1000,initialV:0,driveV:5,dt:1e-7,steps:100});
 close(r.rows.at(-1).v,5*(1-Math.pow(1.1,-100)),1e-10);assert.equal(r.status,'PASS');assert.ok(r.numericalDissipationJ>=0);
 assert.equal(chargeCSV(r).split('\n').length,103);
});
test('reverse depletion charge is monotone, discharge and refinement conserve charge',()=>{
 const l=createCapacitanceLaw(depletionTable({CJO:1e-9,VJ:1,M:.5,maxV:10}));
 assert.ok(l.capacitance(10)<l.capacitance(0));
 for(const [a,b] of [[0,10],[10,0]]){const r=simulateChargeRC(l,{resistance:1000,initialV:a,driveV:b,dt:1e-8,steps:1000});assert.equal(r.status,'PASS');assert.ok(Math.abs(r.rows.at(-1).v-b)<.01);}
 assert.throws(()=>simulateChargeRC(l,{resistance:1000,initialV:0,driveV:11,dt:1e-8,steps:1}));
});

test('native XML preserves explicit differential-capacitance table and dynamic source',()=>{
 const l=createCapacitanceLaw([[0,1e-9],[10,2e-10]]),b=makeNativeCapacitanceBench(l);
 assert.match(b,/csCv="0,1e-9;10,2e-10"/);assert.match(b,/<ExtVoltage .*wf="1"/);
 assert.throws(()=>makeNativeCapacitanceBench(l,{driveV:11}));
});
