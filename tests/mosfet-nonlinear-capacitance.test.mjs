import {test} from 'node:test';
import assert from 'node:assert/strict';
import {exampleMosCurves,mosCapacitanceLaws,makeNonlinearMosBench} from '../web/mosfet-nonlinear-capacitance.mjs';
test('PMOS reflects differential curves and reverses the signed integral',()=>{
 const n=mosCapacitanceLaws(exampleMosCurves,1),p=mosCapacitanceLaws(exampleMosCurves,-1);
 for(const k of ['GS','GD','DS'])for(const v of [-10,-3,0,1.5,5,10]){
  assert.ok(Math.abs(n[k].capacitance(v)-p[k].capacitance(-v))<1e-20);
  assert.ok(Math.abs(n[k].charge(v)+p[k].charge(-v))<1e-20);
 }
 assert.throws(()=>mosCapacitanceLaws({GS:[[0,1e-9],[10,1e-9]],GD:exampleMosCurves.GD,DS:exampleMosCurves.DS},1));
});
test('native bench contains three charge tables and no duplicate fixed parasitics',()=>{
 for(const id of ['nmos','pmos']){
  const b=makeNonlinearMosBench(id);
  assert.equal((b.circuit.match(/csCv="/g)||[]).length,3);
  assert.ok(b.circuit.includes('cgs="0" cgd="0"'));
  assert.ok(b.circuit.includes('mo="cs_cv_'+id+'"'));
  assert.ok(b.circuit.includes('nm="GATE_STEP"'));
  assert.equal(b.parameters.CDS,0);
  assert.equal(b.manufacturerVerified,false);
 }
});
