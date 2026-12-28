import {test} from 'node:test';import assert from 'node:assert/strict';
import {convertProject} from '../web/vsp-convert.mjs';
import {convertTriode,convertOptocoupler} from '../web/vsp-isolated.mjs';
import {triodeFixture,optoFixture} from './fixtures/vsp-isolated-synthetic.mjs';
test('triode topology, default model and two scope targets',()=>{
 const x=convertProject(JSON.stringify(triodeFixture()));
 assert.equal(x.adapter,'triode-amplifier');assert.equal(x.netCount,7);assert.equal(x.elementCount,9);
 assert.match(x.circuit,/\n173 96 240 160 240 2 93 680/);
 assert.match(x.circuit,/\n207 144 272 112 272 0 TRIODE_CATH/);
 assert.equal(x.scope.length,2);assert.ok(x.scope.every(s=>s.status==='target-identified'&&s.quantity==='voltage'));
 assert.ok(x.warnings.some(w=>w.includes('mu=93')));
 const f=triodeFixture(),p=JSON.parse(f.content);p.elements.find(e=>e.name==='Pot').turn_pos=1;f.content=JSON.stringify(p);
 assert.match(convertTriode(JSON.stringify(f)).circuit,/\n174 .* 5 47000 0.995 Volume/);
});
test('opto seven separate nets, one explicit ground and switch preserved',()=>{
 for(const position of [0,1]){
  const x=convertProject(JSON.stringify(optoFixture(position)));
  assert.equal(x.adapter,'isolated-switch');assert.equal(x.netCount,7);assert.equal(x.elementCount,7);
  assert.match(x.circuit,/\n407 320 192 352 192 0\n/);
  assert.match(x.circuit,new RegExp('\\ns .* 0 '+position+' false'));
  assert.equal(x.circuit.split('\n').filter(l=>l.startsWith('g ')).length,1);
  assert.match(x.circuit,/\n181 .* 0 300 0.1 6 0.01 0.01/);
 }
});
test('reject isolation bridge, unknown model and disconnected triode grid',()=>{
 const change=(factory,edit)=>{const f=factory(),p=JSON.parse(f.content);edit(p.elements);f.content=JSON.stringify(p);return JSON.stringify(f);};
 assert.throws(()=>convertOptocoupler(change(optoFixture,e=>e.push({name:'Wire',x:275,y:275,x2:425,y2:275,segmentPoints:'[]'}))),/abweichend|getrennt/);
 assert.throws(()=>convertOptocoupler(change(optoFixture,e=>e[0].ctr=2)));
 assert.throws(()=>convertTriode(change(triodeFixture,e=>e.pop())));
 assert.throws(()=>convertTriode(change(triodeFixture,e=>e[0].mu=100)));
});
