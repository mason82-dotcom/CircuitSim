import {test} from 'node:test';import assert from 'node:assert/strict';
import {convertPWM} from '../web/vsp-pwm.mjs';
import {pwmFixture} from './fixtures/vsp-pwm-synthetic.mjs';
test('PWM topology and explicit target model parameters',()=>{
 const x=convertPWM(JSON.stringify(pwmFixture()));
 assert.equal(x.netCount,11);assert.equal(x.experimental,true);
 assert.match(x.circuit,/\n165 96 96 128 96 6 0/);
 assert.match(x.circuit,/\n415 .* 0 0.2 3 0.1 0.1 0.01 0.03 20 0/);
 assert.match(x.circuit,/\nf .* 16 1.2 0.05/);assert.match(x.circuit,/\n174 .* 5 15000 0.6 PWM/);
 assert.ok(x.warnings.some(w=>w.includes('Kb=K')));
});
test('reject ambiguous pin/net/model changes',()=>{
 for(const edit of [a=>a[1].hasBodyDiode=true,a=>a[2].type='LOG',a=>a[11].armRes=0,a=>a.pop(),a=>a[6].x=0,a=>a.push({name:'IC555'})]){
 const f=pwmFixture(),c=JSON.parse(f.content);edit(c.elements);f.content=JSON.stringify(c);assert.throws(()=>convertPWM(JSON.stringify(f)));
 }
});
