import {test} from 'node:test';import assert from 'node:assert/strict';
import {convertProject} from '../web/vsp-convert.mjs';
import {convertMatrix} from '../web/vsp-matrix.mjs';
import {resolveNamedNets} from '../web/vsp-named-nets.mjs';
import {matrixFixture} from './fixtures/vsp-matrix-synthetic.mjs';
test('exact-name graph merges disconnected vertices without merging different names',()=>{
 const e=[{name:'Resistor'},{name:'Resistor'},{name:'NamedNode',x:0,y:0,nameText:'A'},{name:'NamedNode',x:100,y:0,nameText:'A'},{name:'NamedNode',x:0,y:50,nameText:'a'},{name:'NamedNode',x:100,y:50,nameText:'a'}];
 const p=[[[0,0],[0,50]],[[100,0],[100,50]],[],[],[],[]],g=resolveNamedNets(e,p);
 assert.equal(g.nets.length,2);assert.equal(g.geometryNetCount,4);assert.deepEqual(g.pinNets[0],g.pinNets[1]);
 assert.throws(()=>resolveNamedNets([...e,{name:'NamedNode',x:0,y:0,nameText:'other'}],[...p,[]]),/Unterschiedliche/);
 assert.throws(()=>resolveNamedNets([...e,{name:'NamedNode',x:40,y:40,nameText:'A'}],[...p,[]]),/Freier/);
});
test('matrix keeps linked DPDT, digital gate records and 16 pin connections',()=>{
 const x=convertProject(JSON.stringify(matrixFixture()));
 assert.equal(x.adapter,'led-matrix');assert.equal(x.netCount,21);assert.equal(x.elementCount,21);
 assert.equal(x.modelDetails.namedGroups.length,11);
 assert.equal(x.modelDetails.matrix.rowNets.length,8);assert.equal(x.modelDetails.matrix.columnNets.length,8);
 assert.match(x.circuit,/\n405 1120 64 1152 64 0 8 8/);
 assert.match(x.circuit,/\n429 96 352 160 352 0 0 false 2/);
});
test('matrix rejects incompatible geometry, conflicting labels and duplicate drivers',()=>{
 for(const edit of [a=>a.find(e=>e.name==='LEDMatrix').rows=7,a=>a.push({name:'NamedNode',x:25,y:50,nameText:'bad'}),a=>a.find(e=>e.name==='Clock').maxVoltage=3]){
 const f=matrixFixture(),p=JSON.parse(f.content);edit(p.elements);f.content=JSON.stringify(p);assert.throws(()=>convertMatrix(JSON.stringify(f)));
 }
});
