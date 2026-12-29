import {test} from 'node:test';
import assert from 'node:assert/strict';
import {powerModels} from '../web/power-mosfet.mjs';
import {millerSource,makeMillerBench,millerReferenceDeck,millerCharge,makeCoupledMillerBench,coupledMillerReferenceDeck,millerPowerTerms,makePowerMillerDemo} from '../web/power-mosfet-miller.mjs';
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

test('Miller ideal-source power is not counted as physical loss',()=>{
 // Static artificial mirror: n10=-5 V, both diode clamps at -0.5 V.
 // 4.5 A in each 1 ohm resistor; the mirror supplies 45 W.
 const z={di:0,gi:5,ground:0,n4:0,n5:-.5,n6:-.5,n10:-5,n11:-.5,
  i1:0,i2:0,res:[0,0,0,0,0,0,0,4.5,4.5],cap:[0,0,0,0,0],sr:[.1,.1,0,0,0],auxDiode:[0,4.5,4.5]};
 const p=millerPowerTerms(z,1,1);
 // IEEE-754 signed zero is still exactly zero physical power.
 // Do not change any nonzero numerical or electrical tolerance.
 assert.ok(p.portW===0);assert.equal(p.mirrorW,-45);assert.ok(p.senseW===0);
 assert.equal(p.resistorW,40.5);assert.equal(p.diodeW,4.5);assert.equal(p.esrW,0);
 assert.equal(p.mirrorW+p.resistorW+p.diodeW+p.esrW,0);
 const q=millerPowerTerms({...z,di:5,gi:0,n10:5,i1:-.002,i2:-.001},1,1);
 assert.equal(q.portW,-.015);
});

test('coupled Miller editor demo preserves all five charge tables and uses two native pulse rails',()=>{
 for(const {part} of powerModels())for(const mode of ['miller-source','miller-zero-tt']){
  const b=makePowerMillerDemo(part,mode);
  assert.equal(b.tt,mode==='miller-source'?b.charge.TT:0);
  assert.equal(b.periodic,true);assert.equal(b.miller,true);
  assert.equal((b.circuit.match(/<R [^>]*wf="5"/g)||[]).length,2);
  assert.equal((b.circuit.match(/<c [^>]*csCv="/g)||[]).length,5);
  assert.equal((b.circuit.match(/<CCCS /g)||[]).length,2);
  assert.doesNotMatch(b.circuit,/<ExtVoltage/);
 }
 assert.throws(()=>makePowerMillerDemo('IRFZ44N','invalid'));
});
