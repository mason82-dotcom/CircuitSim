import {test} from 'node:test';import assert from 'node:assert/strict';
import {convertProject} from '../web/vsp-convert.mjs';
import {convertLedBar} from '../web/vsp-ledbar.mjs';
import {barFixture} from './fixtures/vsp-ledbar-synthetic.mjs';
test('six independent LED branches and five Zener models',()=>{
 const x=convertProject(JSON.stringify(barFixture()));
 assert.equal(x.adapter,'led-bar');assert.equal(x.netCount,14);assert.equal(x.elementCount,20);
 assert.equal(x.mapping.filter(m=>m.uid==='bar').length,6);
 assert.equal(x.circuit.split('\n').filter(l=>l.startsWith('162 ')).length,6);
 assert.equal(x.circuit.split('\n').filter(l=>l.startsWith('z ')).length,5);
 assert.deepEqual(x.modelDetails.ledBar.rgb,[0,0,1]);
 assert.equal(x.modelDetails.ledBar.sourceModelVerified,false);
});
test('reject altered bar, shorted branches and reversed Zener',()=>{
 for(const edit of [a=>a[0].size=5,a=>a[1].is_flipped=false,a=>a.push({name:'Wire',x:625,y:125,x2:625,y2:175,segmentPoints:'[]'}),a=>{const z=a.find(e=>e.name==='ZenerDiode');[z.x,z.x2]=[z.x2,z.x]},a=>a.find(e=>e.name==='ZenerDiode').breakdown_voltage=99]){
 const f=barFixture(),p=JSON.parse(f.content);edit(p.elements);f.content=JSON.stringify(p);assert.throws(()=>convertLedBar(JSON.stringify(f)));
 }
});
