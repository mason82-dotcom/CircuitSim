import {test} from 'node:test';
import assert from 'node:assert/strict';
import {simulateRecovery,recoveryCSV} from '../web/reverse-recovery.mjs';
const close=(a,b,tol)=>assert.ok(Math.abs(a-b)<=tol,`${a} vs ${b}`);
test('ideal reverse step matches analytic storage interval and extracted charge',()=>{
 const r=simulateRecovery({forwardA:1,reverseA:2,lifetimeS:100e-9});
 close(r.storageS,100e-9*Math.log(1.5),1e-18);
 close(r.extractedC,2*r.storageS,1e-18);close(r.initialC,100e-9,1e-18);
 close(r.peakReverseA,2,1e-12);assert.equal(r.status,'PASS');
 assert.equal(r.rows.at(-1).storedC,0);assert.equal(r.rows.at(-1).currentA,0);
});
test('finite ramps preserve charge both before and after the current reaches its reverse limit',()=>{
 for(const rampS of [1e-12,20e-9,1e-6,9e-6]){
  const r=simulateRecovery({forwardA:1,reverseA:2,lifetimeS:100e-9,rampS});
  assert.equal(r.status,'PASS');assert.ok(r.zeroCrossS<r.commutationS);assert.ok(r.peakReverseA<=2+1e-12);
  assert.ok(r.rows.every(x=>x.storedC>=0));assert.ok(r.injectedC>0);
  assert.ok(Math.abs(r.residualC)<1e-14);
 }
});
test('sample count does not change exact event or charge; invalid inputs rejected',()=>{
 const p={forwardA:.5,reverseA:1,lifetimeS:1e-6,rampS:2e-6};
 const a=simulateRecovery({...p,samples:20}),b=simulateRecovery({...p,samples:500});
 assert.equal(a.storageS,b.storageS);assert.equal(a.extractedC,b.extractedC);
 assert.match(recoveryCSV(a),/^time_s,current_A,stored_charge_C,phase/);
 for(const x of [{reverseA:0},{lifetimeS:NaN},{rampS:-1},{samples:3},{rampS:1}])assert.throws(()=>simulateRecovery({...p,...x}));
});
