import {test} from 'node:test';
import assert from 'node:assert/strict';
import {UJT,ujtInterbase,ujtJunctionVoltage,ujtCutoffCurrent} from '../web/native-ujt-reference.mjs';
test('cutoff interbase resistance and stand-off ratio',()=>{
 const p=ujtInterbase();
 assert.ok(Math.abs(p.rbb-(38.15+1/.00028+2518))<1e-10);
 assert.ok(p.eta>.58&&p.eta<.60);
 assert.ok(Math.abs(ujtCutoffCurrent(10,200)-10/(p.rbb+200))<1e-14);
});
test('positive injection reduces base resistance and diode drop follows exponential law',()=>{
 assert.ok(Math.abs(ujtInterbase(.001).rb1-203.9874792703151)<1e-10);
 assert.ok(ujtInterbase(.005).rb1<ujtInterbase(.001).rb1);
 const v=ujtJunctionVoltage(.001);
 assert.ok(Math.abs(UJT.Is*Math.expm1(v/(UJT.n*UJT.vt))-.001)<1e-14);
 assert.throws(()=>ujtInterbase(-1));
});
