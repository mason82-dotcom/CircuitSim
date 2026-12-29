import {test} from 'node:test';
import assert from 'node:assert/strict';
import {motorMatrix,motorTorque,motorMechanicalStep,rotorEmfCoefficients,inferSpeed} from '../web/native-three-phase-reference.mjs';
const p={Ls:.03,Lr:.03,Lm:.02,J:.01,b:.05};
test('symmetric flux matrix and opposite phase sequence symmetry',()=>{
 const m=motorMatrix(p);
 assert.equal(m.length,5);assert.ok(m.every((r,i)=>r.every((x,j)=>x===m[j][i])));
 const i=[1,2,-3,.4,.7],r=[1,-3,2,.4,-.7];
 assert.ok(Math.abs(motorTorque(i,p)+motorTorque(r,p))<1e-14);
 assert.throws(()=>motorMatrix({...p,Lm:.04}));
});
test('mechanical step and speed inversion from two rotor EMFs',()=>{
 const i=[1,2,-3,.4,.7],speed=motorMechanicalStep(3,i,.001,p),coeff=rotorEmfCoefficients(i,p);
 assert.ok(Math.abs(speed-(3+.001*(motorTorque(i,p)-.15)/.01))<1e-14);
 assert.ok(Math.abs(inferSpeed(coeff,coeff.map(x=>x*speed))-speed)<1e-12);
 assert.equal(inferSpeed([0,0],[0,0]),null);
});
