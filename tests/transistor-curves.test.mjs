import {test} from 'node:test';
import assert from 'node:assert/strict';
import {curvePlan,evaluatePoint,curveCSV} from '../web/transistor-curves.mjs';
test('transfer and output plans preserve model and normalized polarity',()=>{
 const t=curvePlan('pnp',{BF:200},{},{count:5});
 assert.equal(t.length,5);assert.equal(t[4].bench.driveV,-3);assert.equal(t[0].bench.supplyV,-5);
 assert.equal(t[2].bench.parameters.BF,200);
 const o=curvePlan('nmos',{}, {},{mode:'output',count:4,drives:[1,2,3]});assert.equal(o.length,12);assert.equal(o[11].series,2);assert.equal(o[11].bench.supplyV,5);
 assert.throws(()=>curvePlan('nmos',{}, {},{count:52}));assert.throws(()=>curvePlan('nmos',{}, {},{loadOhm:0}));
});
test('measured terminal voltage and current are not supply settings; fail closed',()=>{
 const p=curvePlan('npn',{}, {},{count:2})[1];
 const a=Array.from({length:11},(_,i)=>[.005+i*.0001,5,3,2,.7,0,.003,.00023]);
 const m=evaluatePoint(p,a);assert.equal(m.status,'PASS');assert.ok(Math.abs(m.outputA-.003)<1e-12);assert.ok(Math.abs(m.terminalV-2)<1e-12);
 const wrong=a.map(x=>[...x]);wrong[2][6]=0;assert.equal(evaluatePoint(p,wrong).status,'FAIL');
 assert.match(curveCSV([m]),/terminal_normalized_V/);
});
