import {test} from 'node:test';
import assert from 'node:assert/strict';
import {powerChargeModels,analyticCharge,makePowerChargeFixture} from '../web/power-mosfet-charge.mjs';
test('Qucs overlaps use W, depletion charge has a bounded independent analytic reference',()=>{
 const models=powerChargeModels();assert.equal(models.length,5);
 const m=models.find(x=>x.part==='IRFZ44N');
 assert.ok(Math.abs(m.Cgs-1.25255e-9)<1e-20);assert.ok(Math.abs(m.Cgd-2.2826e-11)<1e-22);
 assert.equal(m.CJO,1.39353e-9);
 for(const x of models)for(const branch of ['GS','GD','D1']){
  for(let i=1;i<=200;i++){const v=i/20,q=analyticCharge(x,branch,v);assert.ok(q>0);assert.ok(Math.abs(x.laws[branch].charge(v)-q)<=q*.005);}
  for(const direction of ['charge','discharge']){const f=makePowerChargeFixture(x.part,branch,direction);assert.ok(f.resistance>=1&&f.resistance<=1e9);assert.match(f.circuit,/csCv=/);assert.equal(f.driveV+f.initialV,10);}
 }
 assert.throws(()=>analyticCharge(m,'D1',-1));assert.throws(()=>makePowerChargeFixture('IRFZ44N','UNKNOWN'));
});
