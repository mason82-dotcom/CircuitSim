import {test} from 'node:test';
import assert from 'node:assert/strict';
import {exampleBjtCharge,junctionCharge,bjtChargeLaws,makeBjtChargeBench,bjtStaticCurrents} from '../web/bjt-charge.mjs';
test('integrated depletion and diffusion charge has correct derivative and continuous forward continuation',()=>{
 const c={C0:2e-9,VJ:.75,M:.33,tau:1e-7,Is:1e-13,n:1};
 assert.equal(junctionCharge(c,0).charge,0);
 assert.equal(junctionCharge(c,-1).diffusionQ,0);
 assert.ok(junctionCharge(c,.7).diffusionQ>0);
 for(const v of [-4,-.1,.1,.375,.6,.75]){
  const h=1e-7,d=(junctionCharge(c,v+h).charge-junctionCharge(c,v-h).charge)/(2*h);
  assert.ok(Math.abs(d/junctionCharge(c,v).capacitance-1)<1e-5);
 }
});
test('bounded sampled law mirrors PNP and approximates independent integral',()=>{
 const n=bjtChargeLaws(exampleBjtCharge,1),p=bjtChargeLaws(exampleBjtCharge,-1);
 const c={C0:2e-9,VJ:.75,M:.33,tau:1e-7,Is:1e-13,n:1};
 for(const v of [-9,-3,-.4,0,.3,.6,.7,.8]){
  assert.ok(Math.abs(n.BE.charge(v)+p.BE.charge(-v))<1e-18);
  const q=junctionCharge(c,v).charge;
  assert.ok(Math.abs(n.BE.charge(v)-q)<1e-12+.01*Math.abs(q));
 }
 assert.throws(()=>bjtChargeLaws({...exampleBjtCharge,TF:1},1));
});
test('explicit native BJT charge fixture replaces rather than duplicates parasitics',()=>{
 for(const id of ['npn','pnp'])for(const reverse of [false,true]){
  const b=makeBjtChargeBench(id,exampleBjtCharge,{reverse});
  assert.equal((b.circuit.match(/csCv="/g)||[]).length,2);
  assert.ok(b.circuit.includes('cje="0"')&&b.circuit.includes('cjc="0"')&&b.circuit.includes('tf="0" tr="0"'));
  assert.ok(b.circuit.includes('mo="'+b.model+'"'));
 }
 const a=bjtStaticCurrents(.65,-3,1,exampleBjtCharge),b=bjtStaticCurrents(-.65,3,-1,exampleBjtCharge);
 assert.ok(a.ib>0&&a.ic>0);assert.equal(a.ib,-b.ib);assert.equal(a.ic,-b.ic);
});
