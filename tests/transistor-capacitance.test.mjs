import {test} from 'node:test';
import assert from 'node:assert/strict';
import {deriveFixedCapacitances,summarizeGateCharge} from '../web/transistor-capacitance.mjs';
test('datasheet capacitance identities at one bias point, no negative values',()=>{
 assert.deepEqual(deriveFixedCapacitances({Ciss:1000e-12,Coss:500e-12,Crss:0}),{CGS:1e-9,CGD:0,CDS:5e-10});
 assert.throws(()=>deriveFixedCapacitances({Ciss:1e-12,Coss:3e-12,Crss:2e-12}));
});
test('gate charge requires correct branch current and physical pin mapping',()=>{
 const p={polarity:1,driveOhm:1000,CGS:100e-9,CGD:20e-9,maxStep:1e-5};
 const rows=Array.from({length:11},(_,i)=>{const t=i*1e-5,g=i*.1,d=5-i*.2;const current=(100e-9*.1+20e-9*.3)/1e-5;return [t,g+current*1000,g,d,0,current];});
 assert.equal(summarizeGateCharge(rows,p).status,'PASS');
 assert.equal(summarizeGateCharge(rows,{...p,CGS:p.CGD,CGD:p.CGS}).status,'FAIL');
 const bad=rows.map(x=>[...x]);bad[3][5]=0;assert.equal(summarizeGateCharge(bad,p).status,'FAIL');
 const negative=rows.map(([t,...v])=>[t,...v.map(x=>-x)]);assert.equal(summarizeGateCharge(negative,{...p,polarity:-1}).status,'PASS');
});
