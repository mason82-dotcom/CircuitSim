import {test} from 'node:test';import assert from 'node:assert/strict';
import {convertPassive} from '../web/vsp-passive.mjs';
import {convertProject,conversionReport} from '../web/vsp-convert.mjs';
import {passiveFixture} from './fixtures/vsp-passive-synthetic.mjs';
const edit=fn=>{const f=passiveFixture(),p=JSON.parse(f.content);fn(p.elements);f.content=JSON.stringify(p);return JSON.stringify(f);};
test('branched network, deterministic net and element mapping',()=>{
 const result=convertProject(JSON.stringify(passiveFixture()));
 assert.equal(result.adapter,'grounded-passive');assert.equal(result.netCount,3);assert.equal(result.elementCount,5);
 assert.equal(result.scope[0].status,'target-identified');assert.equal(result.scope[0].property,0);
 const mid=result.nets.find(n=>n.terminals.some(t=>t.uid==='series'&&t.port===1));
 assert.equal(mid.terminals.length,3);assert.equal(result.nets.find(n=>n.name==='VSP_GND').terminals.length,3);
 assert.match(result.circuit,/\nv .* 0 0 40 12 0 0 0.5/);
 const report=conversionReport(result,'test');assert.equal(report.nets.length,3);assert.equal(report.targetRecordCount,14);
});
test('routed wire retains non-grid explicit vertices',()=>{
 const x=convertPassive(edit(a=>{a[4].segmentPoints=JSON.stringify([{x:100,y:-33},{x:200,y:-33}]);}));
 assert.equal(x.netCount,3);assert.equal(x.wireSegments,5);assert.ok(x.nets.some(n=>n.vertices.some(p=>p[1]===-33)));
});
test('reject unsupported, shorted, open or ambiguous geometry',()=>{
 for(const f of [
 a=>a.splice(7,1),a=>a[1].resistance=0,a=>a[1].flags=1,a=>a.splice(4,1),
 a=>a.push({name:'Wire',x:50,y:0,x2:50,y2:200}),
 a=>a.push({name:'Wire',x:0,y:0,x2:100,y2:0}),
 a=>a.push({name:'MosfetN'}),a=>a.push({name:'Post',x:500,y:500,x2:500,y2:500}),
 a=>a.push({name:'Resistor',x:300,y:0,x2:300,y2:200,resistance:2000})
 ])assert.throws(()=>convertPassive(edit(f)));
});
