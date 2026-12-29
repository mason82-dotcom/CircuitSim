import {test} from 'node:test';import assert from 'node:assert/strict';
import {convertProject} from '../web/vsp-convert.mjs';
import {convertJfet} from '../web/vsp-jfet.mjs';
import {jfetFixture} from './fixtures/vsp-jfet-synthetic.mjs';
test('JFET comparison preserves 7 nodes and model parameters',()=>{
 const x=convertProject(JSON.stringify(jfetFixture()));
 assert.equal(x.adapter,'jfet-comparison');assert.equal(x.netCount,7);assert.equal(x.elementCount,10);assert.equal(x.wireSegments,9);
 assert.match(x.circuit,/\nj 320 240 384 240 0 -1.5 0.003/);
 assert.equal(x.circuit.split('\n').filter(l=>l.startsWith('370 ')).length,2);
 assert.equal(x.circuit.split('\n').filter(l=>l.startsWith('162 ')).length,2);
 assert.ok(x.warnings.some(w=>w.includes('Kn')));
 assert.ok(x.nets.find(n=>n.name==='JFET_S').vertices.some(p=>p[0]===200&&p[1]===200));
});
test('reject disconnected gate, reversed LED, unsupported JFET or meter',()=>{
 for(const edit of [a=>a.splice(15,1),a=>{const e=a[5];[e.y,e.y2]=[e.y2,e.y]},a=>a[4].thresholdVoltage=1,a=>a[3].value_type=1,a=>a[1].type='LOG',a=>a.push({name:'IC555'})]){
  const f=jfetFixture(),c=JSON.parse(f.content);edit(c.elements);f.content=JSON.stringify(c);
  assert.throws(()=>convertJfet(JSON.stringify(f)));
 }
});
