import {test} from 'node:test';
import assert from 'node:assert/strict';
import {families,defaults,normalizeModel,nativeDefinition,makeTransistorBench} from '../web/transistor-models.mjs';
test('all ten generic transistor configurations generate native self-contained XML',()=>{
 for(const f of families){
  const b=makeTransistorBench(f.id);
  assert.match(b.circuit,/^<cir /);assert.ok(b.circuit.includes(b.definition));assert.ok(b.circuit.includes('mo="cs_'+f.id+'"'));
  assert.equal((b.circuit.match(/ mo="/g)||[]).length,f.pair?2:1);
  assert.equal(Math.sign(b.supplyV),f.polarity);
 }
});
test('BJT model serializes all supported parameters, with inverse Early/rolloff conventions',()=>{
 const d=nativeDefinition('pnp',{BF:200,VAF:100,IKF:.1,CJE:1e-12,TF:1e-9});
 assert.match(d.definition,/vaf="0.01"/);assert.match(d.definition,/ikf="10"/);assert.match(d.definition,/cje="1e-12"/);assert.match(d.definition,/tf="1e-9"/);
 assert.match(makeTransistorBench('pnp',{BF:200}).circuit,/pn="-1" be="200"/);
});
test('MOS body terminal and JFET polarity-normalized threshold are explicit',()=>{
 const d=makeTransistorBench('pmos',{CGD:1e-12},{bodyDiode:true,bodyTerminal:true});
 assert.match(d.definition,/cgs="1e-12"/);assert.match(d.definition,/bt="1"/);
 assert.equal(makeTransistorBench('pjfet',{}, {},'off').driveV,5);
 assert.equal(defaults('nmosd').VT,-2);
});
test('invalid, nonfinite and unknown models fail closed',()=>{
 for(const p of [{BF:NaN},{BF:0},{unknown:1},{VAF:1e-100}])assert.throws(()=>normalizeModel('npn',p));
 assert.throws(()=>normalizeModel('nmos',{VT:-1}));
 assert.throws(()=>normalizeModel('njfet',{VT:1}));
 assert.throws(()=>normalizeModel('njfet',{}, {bodyDiode:true}));
 assert.throws(()=>normalizeModel('nmos',{}, {bodyDiode:false,bodyTerminal:true}));
});

test('series resistance is explicit topology and zero adds no device',()=>{
 const plain=makeTransistorBench('npn');
 assert.equal(plain.seriesResistorCount,0);
 const b=makeTransistorBench('npn',{RB:10,RC:2,RE:.5});
 assert.equal(b.seriesResistorCount,3);
 assert.equal((b.circuit.match(/<r /g)||[]).length,5);
 assert.match(b.circuit,/r="0.5"/);assert.match(b.circuit,/te="INT_96_2"/);
 assert.equal(makeTransistorBench('pdarl',{RB:10}).seriesResistorCount,2);
 assert.equal(makeTransistorBench('pmos',{RD:1,RS:2}).seriesResistorCount,2);
 assert.throws(()=>makeTransistorBench('npn',{RB:-1}));
});

test('physical FET capacitances map to native fixed pin indices for both polarities',()=>{
 for(const id of ['nmos','pmos','njfet','pjfet']){
  const b=makeTransistorBench(id,{CGS:1e-9,CGD:2e-9,CDS:3e-9});const p=id.startsWith('p');
  assert.ok(b.definition.includes('cgs="'+(p?2e-9:1e-9)+'"'));assert.ok(b.definition.includes('cgd="'+(p?1e-9:2e-9)+'"'));
  assert.match(b.circuit,/<c .* c="3e-9"/);
 }
});
