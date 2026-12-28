import {test} from 'node:test';
import assert from 'node:assert/strict';
import {diffusionState,diffusionStep,makeDiffusionDiodeCandidate} from '../web/native-diffusion-reference.mjs';
test('diffusion charge is nonnegative, zero in reverse and opt-in',()=>{
 assert.equal(diffusionState(-1,2e-6).q,0);
 assert.equal(diffusionState(.6,0).q,0);
 assert.ok(diffusionState(.6,2e-6).q>0);
 assert.throws(()=>makeDiffusionDiodeCandidate(0));
 assert.ok(makeDiffusionDiodeCandidate(2e-6).includes('csTau="0.000002"'));
});
test('voltage commutation removes stored diffusion charge through terminal current',()=>{
 const tau=2e-6,dt=50e-9,resistance=100;
 let previousQ=0,r;
 for(let j=0;j<800;j++){r=diffusionStep({supply:5,resistance,dt,tau,previousQ});previousQ=r.charge;}
 const startQ=previousQ;assert.ok(startQ>50e-9);
 let removed=0,negative=0;
 for(let j=0;j<800;j++){
  r=diffusionStep({supply:-5,resistance,dt,tau,previousQ});
  assert.ok(Math.abs(r.terminalV+resistance*r.current+5)<1e-9);
  removed-=dt*r.diffusionCurrent;negative=Math.min(negative,r.current);previousQ=r.charge;
 }
 assert.equal(previousQ,0);assert.ok(negative<-.01);assert.ok(Math.abs(removed-startQ)<1e-15);
});
