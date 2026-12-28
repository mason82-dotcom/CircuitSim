import {test} from 'node:test';
import assert from 'node:assert/strict';
import {nativeDiodeModels,diodeCurrent,diodeLoadLine} from '../web/native-diode-reference.mjs';
const near=(a,b,t)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=t,`${a} vs ${b}`);
test('native diode load line satisfies KVL and junction law with series resistance',()=>{
 for(const model of Object.keys(nativeDiodeModels))for(const v of [-10.6,-3,1,5]){
  const m=nativeDiodeModels[model],r=diodeLoadLine(model,v);
  near(r.terminalV+1000*r.currentA,v,1e-10);
  near(diodeCurrent(r.junctionV,m),r.currentA,1e-10);
  near(r.terminalV-r.junctionV,r.currentA*m.Rs,1e-10);
 }
});
test('native zener 5.6 V calibration and diode polarity',()=>{
 const z=diodeLoadLine('default-zener',-10.6);
 near(z.terminalV,-5.6,1e-6);near(z.currentA,-.005,1e-9);
 const r=diodeLoadLine('default',-5);near(r.currentA,-nativeDiodeModels.default.Is,1e-9);
 assert.ok(diodeLoadLine('default-led',5).terminalV>diodeLoadLine('default',5).terminalV);
 assert.throws(()=>diodeLoadLine('unknown',5));assert.throws(()=>diodeLoadLine('default',100));
});
