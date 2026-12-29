import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCapacitanceLaw} from '../web/nonlinear-capacitance.mjs';
import {powerChargeModels,analyticCharge,makePowerChargeFixture,measuredChargeVoltage} from '../web/power-mosfet-charge.mjs';
test('Qucs overlaps use W, depletion charge has a bounded independent analytic reference',()=>{
 const models=powerChargeModels();assert.equal(models.length,5);
 const m=models.find(x=>x.part==='IRFZ44N');
 assert.ok(Math.abs(m.Cgs-1.25255e-9)<1e-20);assert.ok(Math.abs(m.Cgd-2.2826e-11)<1e-22);
 assert.equal(m.CJO,1.39353e-9);
 const tiny=models.find(x=>x.part==='IRF730');
 assert.equal(tiny.Cgd,1e-15);
 assert.equal(tiny.laws.GD.capacitance(0),1e-15);
 assert.ok(Math.abs(analyticCharge(tiny,'GD',10)-1e-14)<1e-28);
 assert.ok(Math.abs(makePowerChargeFixture('IRF730','GD').resistance-5e8)<1e-5);
 // The general C(V) domain must still reject a genuinely smaller value.
 assert.throws(()=>createCapacitanceLaw([[0,9.99e-16],[10,9.99e-16]]));
 for(const x of models)for(const branch of ['GS','GD','D1']){
  for(let i=1;i<=200;i++){const v=i/20,q=analyticCharge(x,branch,v);assert.ok(q>0);assert.ok(Math.abs(x.laws[branch].charge(v)-q)<=q*.005);}
  for(const direction of ['charge','discharge']){const f=makePowerChargeFixture(x.part,branch,direction);assert.ok(f.resistance>=1&&f.resistance<=1e9);assert.match(f.circuit,/csCv=/);assert.equal(f.driveV+f.initialV,10);}
 }
 assert.throws(()=>analyticCharge(m,'D1',-1));assert.throws(()=>makePowerChargeFixture('IRFZ44N','UNKNOWN'));
});

test('measured upper endpoint accepts exactly one binary64 ULP only',()=>{
 assert.equal(measuredChargeVoltage(10+2**-49),10);
 assert.equal(measuredChargeVoltage(9.999),9.999);
 assert.equal(measuredChargeVoltage(0),0);
 for(const v of [10+2**-48,10.000001,-1e-12,NaN,Infinity])assert.throws(()=>measuredChargeVoltage(v));
 assert.throws(()=>analyticCharge(powerChargeModels()[0],'GS',10+2**-49));
});
