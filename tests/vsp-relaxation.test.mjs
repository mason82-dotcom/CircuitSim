import {test} from 'node:test';import assert from 'node:assert/strict';
import {convertProject} from '../web/vsp-convert.mjs';
import {convertRelaxation} from '../web/vsp-relaxation.mjs';
import {relaxationFixture} from './fixtures/vsp-relaxation-synthetic.mjs';
test('both strict relaxation topologies preserve model parameters',()=>{
 for(const diac of [true,false]){
  const x=convertProject(JSON.stringify(relaxationFixture(diac)));
  assert.equal(x.adapter,'relaxation');assert.equal(x.netCount,6);assert.equal(x.elementCount,9);
  assert.match(x.circuit,new RegExp('\\n'+(diac?'203':'187')+' .* 0 100 100000000 20 0.001'));
  assert.match(x.circuit,/\n162 .* 2 vsp_relax_led_/);assert.match(x.circuit,/\n174 .* 5 10000 0.4 Rate/);
  assert.match(x.circuit,/\np .* 3 0 0 0/);
  assert.ok(x.warnings.some(w=>w.includes('Schleifer')));
 }
});
test('reject altered wiper, unsupported LED model, missing branch and mixed devices',()=>{
 for(const edit of [a=>a[1].type='LOG',a=>a.find(e=>e.name==='LED').parameters.breakdownVoltage=4,a=>a.splice(a.findIndex(e=>e.name==='Wire'),1),a=>a.push({name:'IC555'}),a=>a.find(e=>e.name==='Diac').hold_current=0]){
  const p=relaxationFixture(),c=JSON.parse(p.content);edit(c.elements);p.content=JSON.stringify(c);assert.throws(()=>convertRelaxation(JSON.stringify(p)));
 }
});
