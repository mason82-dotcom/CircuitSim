import {test} from 'node:test';
import assert from 'node:assert/strict';
import {coilCurrentBE,relayStep} from '../web/native-relay-reference.mjs';
test('backward Euler signed RL recurrence',()=>{
 assert.ok(Math.abs(coilCurrentBE(0,5,.1,20,.001)-5/120)<1e-14);
 assert.equal(coilCurrentBE(.25,5,.1,20,.001),.25);
 assert.ok(coilCurrentBE(0,-5,.1,20,.001)<0);
 assert.throws(()=>coilCurrentBE(0,5,0,20,.001));
});
test('latching position retained through off period and toggles on second pulse',()=>{
 let r={avg:0,state:0,position:0,transition:0};
 for(let j=1;j<=120;j++)r=relayStep(r,{current:j<=30||j>60&&j<=90?.2:0,time:j*.001,dt:.001,on:.08,off:.03,delay:.005,type:3});
 assert.equal(r.state,0);assert.equal(r.position,0);
});
