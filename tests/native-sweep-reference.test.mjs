import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sweepReference} from '../web/native-sweep-reference.mjs';
const p={min:100,max:200,amplitude:2,duration:.00425,dt:.001};
test('linear ramp restarts without resetting phase',()=>{
 const a=sweepReference({...p,logarithmic:false,bidirectional:false},12);
 assert.equal(a[0].frequency,100);assert.equal(a[5].frequency,100);
 assert.ok(Math.abs(a[5].phase-2*Math.PI*.001*(500+10*100/4.25))<1e-12);
 assert.ok(Math.abs(a[5].voltage-2*Math.sin(a[5].phase))<1e-14);
});
test('logarithmic bidirectional sweep reverses rather than restarting',()=>{
 const a=sweepReference({...p,logarithmic:true,bidirectional:true},12);
 assert.equal(a[5].direction,-1);assert.ok(a[5].frequency>200);
 assert.equal(a[10].frequency,100);assert.equal(a[10].direction,1);
 assert.ok(Math.abs(a[3].frequency/a[2].frequency-2**(1/4.25))<1e-12);
 assert.throws(()=>sweepReference({...p,min:0},4));
});
