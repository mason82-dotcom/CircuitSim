import {test} from 'node:test';import assert from 'node:assert/strict';
import {analyzeDecoded,wireVertices,vspNativeMappings,auditVspNativeMappings} from '../web/vsp-analysis.mjs';
const project=elements=>JSON.stringify({name:'Synthetic geometry fixture',content:JSON.stringify({elements,plottedValues:[{channelId:0,elementId:'probe-id',property:0}]})});
test('routed wires preserve off-grid vertices and explicit connections',()=>{
 const elements=[{name:'Wire',x:0,y:0,x2:100,y2:100,segmentPoints:'[{"x":0,"y":98},{"x":100,"y":98}]'},
 {name:'Wire',x:100,y:100,x2:200,y2:100,segmentPoints:'[]'},
 {name:'Resistor',x:200,y:100,x2:200,y2:200,resistance:200},
 {name:'Ground',x:200,y:200,x2:200,y2:225}];
 const a=analyzeDecoded(project(elements));assert.equal(a.segmentCount,4);assert.equal(a.routedWires,1);assert.equal(a.candidateNets.length,2);
 assert.deepEqual(a.wires[0].vertices[1],{x:0,y:98});
 assert.equal(a.records[2].parameters.resistance,200);
});
test('multi-pin model candidates and omitted zero fields remain unresolved',()=>{
 const a=analyzeDecoded(project([{name:'IC555',y:250,x2:100,y2:250},{name:'MosfetN',x:250,y:350,x2:300,y2:350,thresholdVoltage:1.5},{name:'Pot',x:0,y:0,x2:100,y2:0,max_resistance:20000},{name:'Probe',uid:'probe-id',x:0,y:0,x2:0,y2:25}]));
 assert.equal(a.unresolved.length,4);assert.equal(a.unresolved[0].anchor.x,0);assert.equal(a.records[0].code,'165');assert.equal(a.scope[0].matchedRecord,3);
});
test('interior touch flagged rather than merged',()=>{
 const a=analyzeDecoded(project([{name:'Wire',x:0,y:0,x2:100,y2:0},{name:'Wire',x:50,y:0,x2:50,y2:100}]));
 assert.equal(a.candidateNets.length,2);assert.equal(a.ambiguousTouches,1);
});
test('invalid route rejected',()=>{for(const r of ['{}','[{"x":1.5,"y":0}]','[{"x":50,"y":50}]'])assert.throws(()=>wireVertices({name:'Wire',x:0,y:0,x2:100,y2:0,segmentPoints:r}));});

test('named node candidates preserve exact name, anchors and distinct geometry',()=>{
 const a=analyzeDecoded(project([
  {name:'NamedNode',x:0,y:0,x2:0,y2:25,nameText:'A'},
  {name:'NamedNode',x:100,y:0,x2:100,y2:25,nameText:'A'},
  {name:'NamedNode',x:200,y:0,x2:200,y2:25,nameText:'a'},
  {name:'NamedNode',x:300,y:0,x2:300,y2:25,nameText:''}
 ]));
 assert.equal(a.candidateNets.length,4);assert.equal(a.namedGroups.length,2);
 assert.equal(a.namedGroups[0].instances.length,2);assert.equal(a.namedGroups[0].geometryGroupCount,2);
 assert.deepEqual(a.invalidNamedNodes,[3]);assert.equal(a.records[0].code,'207');
});
test('new model candidates retain parameters without claiming pin compatibility',()=>{
 const a=analyzeDecoded(project([
  {name:'Diac',x:0,y:0,x2:100,y2:0,breakdown:30,hold_current:.001},
  {name:'NJFet',x:0,y:100,x2:100,y2:100,thresholdVoltage:-2,Kn:.004},
  {name:'LEDMatrix',x:0,y:200,x2:100,y2:200,rows:8,cols:8},
  {name:'TrimmerCapacitor',x:0,y:300,x2:100,y2:300,maxCapacitance:1e-8},
  {name:'NandGate',x:0,y:400,x2:100,y2:400,num_input:2,voltage:5}
 ]));
 assert.equal(a.records[0].code,'203');assert.equal(a.records[0].parameters.breakdown,30);
 assert.equal(a.records[1].code,'j');assert.equal(a.records[2].parameters.rows,8);
 assert.equal(a.records[3].engine,null);assert.equal(a.records[4].code,'151');
 assert.equal(a.unresolved.length,4);assert.ok(a.records.every(r=>r.status!=='unknown'));
});

test('native target selection preserves polarity and uncertainty without changing legacy conversion',()=>{
 const rows=vspNativeMappings(),by=new Map(rows.map(r=>[r.source,r]));
 assert.equal(new Set(rows.map(r=>r.source)).size,rows.length);
 assert.equal(by.get('NTransistor').nativeClass,'NTransistorElm');assert.equal(by.get('PTransistor').nativeClass,'PTransistorElm');assert.equal(by.get('NJFet').nativeClass,'NJfetElm');
 assert.equal(by.get('MosfetN').legacyCode,'f');assert.equal(by.get('LEDMatrix').kind,'functional-candidate');assert.equal(by.get('TrimmerCapacitor').kind,'unresolved');assert.equal(by.get('Post').kind,'metadata');
 const catalog={registered:['NTransistorElm','PTransistorElm'],components:[{id:'NTransistorElm',classId:'NTransistorElm'}]},a=auditVspNativeMappings(catalog);
 assert.equal(a.registeredCandidates,2);assert.equal(a.electricalEquivalenceVerified,0);assert.ok(a.missing.includes('Resistor'));
 assert.equal(a.rows.find(r=>r.source==='PTransistor').placementMode,null);
});
