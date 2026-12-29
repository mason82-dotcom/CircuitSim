import {test} from 'node:test';
import assert from 'node:assert/strict';
import {powerModels} from '../web/power-mosfet.mjs';
import {millerSource,makeMillerBench,millerReferenceDeck,millerCharge,makeCoupledMillerBench,coupledMillerReferenceDeck} from '../web/power-mosfet-miller.mjs';
test('all five source networks preserve nine original elements and exact controlled-source mapping',()=>{
 for(const {part} of powerModels()){
  const m=millerSource(part),b=makeMillerBench(part);
  assert.equal(Object.keys(m.sourceElements).length,9);assert.equal(m.d2.N,50);assert.equal(m.d2.Is,1e-32);
  assert.equal((b.circuit.match(/<CCCS /g)||[]).length,2);assert.equal((b.circuit.match(/<VCVS /g)||[]).length,1);
  assert.equal((b.circuit.match(/<d /g)||[]).length,3);assert.equal((b.circuit.match(/<c /g)||[]).length,2);
  assert.match(millerReferenceDeck(b),/EV16 n10 0 di gi 1/);assert.match(millerReferenceDeck(b),/FFI2 gi di VFI2 -1/);assert.match(millerReferenceDeck(b),/VFI1 n11 n6 0/);
  for(const v of [-.9,-.5,-.1,0,1,5,9])assert.ok(Math.abs(m.law.charge(v)-millerCharge(m,v))<=Math.max(1e-15,Math.abs(millerCharge(m,v))*.005),part+' '+v);
 }
 assert.throws(()=>makeMillerBench('unknown'));assert.throws(()=>makeMillerBench('IRFZ44N',1));
});

test('coupled Miller network attaches to intrinsic gate and drain and preserves TT model',()=>{
 for(const {part} of powerModels())for(const profile of ['source','zero-tt']){
  const b=makeCoupledMillerBench(part,profile),deck=coupledMillerReferenceDeck(b);
  assert.equal((b.circuit.match(/<CCCS /g)||[]).length,2);
  assert.equal((b.circuit.match(/<VCVS /g)||[]).length,1);
  assert.equal((b.circuit.match(/<d /g)||[]).length,4);
  assert.equal((b.circuit.match(/<c /g)||[]).length,5);
  assert.equal((b.circuit.match(/<r /g)||[]).length,9);
  assert.doesNotMatch(b.circuit,/te="ML_(GI|DI|0)"/);
  assert.match(deck,/EV16 n10 0 di gi 1/);
  assert.equal((deck.match(/^Dbody /gm)||[]).length,1);
  assert.match(deck,/i\(VFI2\) i\(VFI1\)/);
  assert.equal(b.tt,profile==='source'?b.charge.TT:0);
 }
});
