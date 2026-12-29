import {test} from 'node:test';import assert from 'node:assert/strict';
import {convertRegulator} from '../web/vsp-regulator.mjs';
import {regulatorFixture} from './fixtures/vsp-regulator-synthetic.mjs';
test('regulator topology, parameter preservation and explicit assumptions',()=>{
 const x=convertRegulator(JSON.stringify(regulatorFixture()));
 assert.equal(x.netCount,7);assert.equal(x.elementCount,21);assert.equal(x.outputEstimate,10.2);
 assert.equal(x.experimental,true);assert.match(x.circuit,/\n34 vsp_zener_/);assert.match(x.circuit,/\na .* 9 15 -15 1000000 0 0 50000/);
 assert.match(x.circuit,/\nt .* 1 1 0 0 120 default/);assert.match(x.circuit,/\nR .* 0 3 100 1 18 0 0.5/);
 assert.equal(x.mapping.length,21);
});
test('reject modified pins, source models, diode models and disconnected nets',()=>{
 for(const edit of [a=>a[0].flags=0,a=>a[1].height=16,a=>a[2].internalResistance=2,a=>a[4].parameters.seriesResistance=1,a=>a.pop(),a=>a.push({name:'MOSFET'})]){
  const f=regulatorFixture(),p=JSON.parse(f.content);edit(p.elements);f.content=JSON.stringify(p);
  assert.throws(()=>convertRegulator(JSON.stringify(f)));
 }
});
