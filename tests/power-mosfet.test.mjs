import {test} from 'node:test';
import assert from 'node:assert/strict';
import {POWER_SOURCE} from '../web/power-mosfet-source.mjs';
import {powerModels,reducePowerSource,powerCases,makePowerBench,powerReferenceDeck} from '../web/power-mosfet.mjs';
test('five pinned Qucs macros preserve all source elements and enumerate omissions',()=>{
 const models=powerModels();assert.equal(models.length,5);
 for(const m of models){assert.equal(Object.keys(m.parts).length,15);assert.equal(m.omittedElements.length,9);assert.equal(m.quality,'STATIC_REDUCTION_UNVALIDATED');assert.deepEqual(m.sourcePinOrder,['G','D','S']);assert.deepEqual(m.sourceDiodeOrder,['K','A']);assert.ok(m.omittedParameters.M1.Cgso);assert.ok(m.omittedParameters.D1.Bv);}
 const m=models.find(x=>x.part==='IRFZ44N');assert.equal(m.channel.VT,3.56214);assert.ok(Math.abs(m.channel.BETA-39.3974)<1e-10);assert.equal(m.resistors.RS,.0133305);assert.equal(m.diode.IS,9.64635e-13);
 assert.throws(()=>reducePowerSource({...POWER_SOURCE[0],netlist:POWER_SOURCE[0].netlist.replace('_net7 _net9 _net8 _net8','_net7 _net8 _net9 _net8')}));
});
test('25 native power benches use explicit body diode and all four parasitic resistances',()=>{
 for(const m of powerModels())for(const c of powerCases(m)){
  const b=makePowerBench(m.part,c.id);assert.equal(b.timeStep,1.25e-6);
  assert.match(b.circuit,/bd="0"/);assert.match(b.circuit,/bv="0"/);assert.equal((b.circuit.match(/<r /g)||[]).length,6);
  assert.equal((b.circuit.match(/<d /g)||[]).length,1);assert.match(b.circuit,/mo="cs_power_diode_/);
  const deck=powerReferenceDeck(b);assert.match(deck,/Dbody 0 d BODY/);assert.match(deck,/M1 di gi si si DUT/);assert.ok(!deck.includes(' BV='));
 }
 assert.equal(makePowerBench('IRFZ44N','body-diode').supply,-1.5);
 assert.throws(()=>makePowerBench('unknown'));
});
