import {test} from 'node:test';import assert from 'node:assert/strict';
import {analyzeDecoded,wireVertices} from '../web/vsp-analysis.mjs';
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
