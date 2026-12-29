import {test} from 'node:test';import assert from 'node:assert/strict';
import {convertProject,conversionReport} from '../web/vsp-convert.mjs';
import {fixture} from './fixtures/vsp-synthetic.mjs';
import {regulatorFixture} from './fixtures/vsp-regulator-synthetic.mjs';
import {pwmFixture} from './fixtures/vsp-pwm-synthetic.mjs';
function withScope(f,type,property){
 const c=JSON.parse(f.content);const e=c.elements.find(e=>e.name===type);
 e.uid='fixture-uid';c.plottedValues=[{channelId:0,elementId:e.uid,property},{channelId:1,elementId:'missing',property:17}];f.content=JSON.stringify(c);return JSON.stringify(f);
}
test('dispatch all supported families and preserve raw scope property',()=>{
 for(const [f,type,property,adapter] of [[fixture(),'Resistor',3,'series-rlc'],[regulatorFixture(),'Resistor',0,'opv-regulator'],[pwmFixture(),'Probe',0,'pwm-motor']]){
  const c=convertProject(withScope(f,type,property));assert.equal(c.adapter,adapter);assert.equal(c.scope[0].property,property);
  assert.equal(c.scope[0].status,'target-identified');assert.equal(c.scope[0].measurementStatus,'verified-apk-0.3.20.2');assert.equal(c.scope[0].quantity,property===0?'voltage':'current');assert.equal(c.scope[0].unit,property===0?'V':'A');assert.equal(c.scope[0].acquisitionStatus,'not-configured');assert.equal(c.scope[1].measurementStatus,'unverified-property-code');assert.equal(c.scope[1].quantity,null);assert.equal(c.scope[1].status,'unresolved');
  if(type==='Probe')assert.equal(c.scope[0].node,'PWM_OUT');
  const r=conversionReport(c,'test-hash');assert.equal(r.sourceHash,'test-hash');assert.equal(r.experimental,true);assert.ok(r.targetRecordCount>0);assert.equal(r.scope.length,2);
 }
});
test('reject mixed adapters and duplicate UUIDs',()=>{
 const f=fixture(),c=JSON.parse(f.content);c.elements[0].uid='dup';c.elements[1].uid='dup';f.content=JSON.stringify(c);assert.throws(()=>convertProject(JSON.stringify(f)),/UUID/);
 c.elements.push({name:'IC555'},{name:'Opamp'});f.content=JSON.stringify(c);assert.throws(()=>convertProject(JSON.stringify(f)),/Gemischte/);
});
