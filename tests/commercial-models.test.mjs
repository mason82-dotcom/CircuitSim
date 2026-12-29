import {test} from 'node:test';
import assert from 'node:assert/strict';
import {commercialModels,scanManufacturerLibrary,reduceCommercialRecord} from '../web/commercial-models.mjs';
import {QUCS_RECORDS,QUCS_REVISION} from '../web/commercial-source-data.mjs';
import {makeTransistorBench} from '../web/transistor-models.mjs';
test('named commercial parts have pinned source and explicit unsupported parameters',()=>{
 const rows=commercialModels();
 assert.equal(rows.length,12);
 assert.equal(new Set(rows.map(m=>m.part)).size,12);
 for(const m of rows){
  assert.equal(m.quality,'REDUCED_UNVALIDATED');
  assert.match(m.sourceUrl,new RegExp(QUCS_REVISION));
  assert.ok(Object.keys(m.omitted).length>0);
  assert.equal(Object.keys(m.sourceParameters).length,m.mappedSourceKeys.length+Object.keys(m.omitted).length);
  assert.ok(m.notes.join(' ').includes('Keine Hersteller-Originalmodellkarte'));
  for(const state of ['on','off']){
   const b=makeTransistorBench(m.id,m.parameters,m.options,state,null,m.name);
   assert.equal(b.name,'cs_candidate_'+m.name);
   assert.equal(b.timeStep,1.25e-6);assert.match(b.circuit,/ts="0\.00000125"/);
   assert.ok(b.circuit.includes('mo="'+b.name+'"'));
  }
 }
 const b=rows.find(m=>m.part==='2N3904');
 assert.equal(b.parameters.BF,300);assert.equal(b.parameters.IS,1.4e-14);
 assert.equal(b.parameters.RC,2.4);assert.equal(b.parameters.CJE,4.5e-12);
 const j=rows.find(m=>m.part==='BF245A');assert.equal(j.parameters.BETA,2*.00116621);
 const mos=rows.find(m=>m.part==='BSS123');assert.ok(Math.abs(mos.parameters.BETA-.00637)<1e-12);
 assert.equal(mos.parameters.CGS,0);assert.ok(Object.hasOwn(mos.omitted,'Cgso'));
 assert.throws(()=>reduceCommercialRecord({...QUCS_RECORDS[0],sourceParameters:{Type:'npn'}}));
});
test('manufacturer file supports independent cards; unsupported parameters and subcircuits remain blocked',()=>{
 const r=scanManufacturerLibrary('* comment\n.MODEL a NPN (BF=150\n+ IS=2e-14)\n.MODEL b PNP (BF=90)\n.MODEL bad NMOS (VTO=2 KP=2m LEVEL=3)\n.SUBCKT device C B E\n.MODEL inside NPN (BF=80)\n.ENDS device\n.END');
 assert.deepEqual(r.supported.map(e=>e.model.name),['a','b']);
 assert.equal(r.blocked.length,2);
 assert.ok(r.blocked.some(e=>e.reason.includes('LEVEL')));
 assert.ok(r.blocked.some(e=>e.reason.includes('SUBCKT')));
 assert.ok(!r.contextBlocked);
});
test('manufacturer dependencies and collisions fail closed',()=>{
 assert.equal(scanManufacturerLibrary('.include other.lib\n.model a NPN (BF=100)').supported.length,0);
 assert.equal(scanManufacturerLibrary('.param BF=100\n.model a NPN (BF=100)').supported.length,0);
 assert.equal(scanManufacturerLibrary('.model a NPN (BF=100)\n.model A NPN (BF=200)').supported.length,0);
 assert.throws(()=>scanManufacturerLibrary(''));
});
test('manufacturer W/L is applied explicitly',()=>{
 const r=scanManufacturerLibrary('.model t NMOS (VTO=1 KP=2m)',{aspectRatio:3});
 assert.equal(r.supported[0].model.parameters.BETA,.006);
});
