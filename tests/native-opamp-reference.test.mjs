import {test} from 'node:test';
import assert from 'node:assert/strict';
import {linearDrive} from '../web/native-opamp-reference.mjs';
test('native op-amp asymmetric supply limits set a nonzero midpoint',()=>{
 for(const high of [8,12,16]){
  assert.equal(linearDrive({gain:1000,high,low:0,plus:2.5,minus:2.5}),high/2);
  assert.ok(Math.abs(linearDrive({gain:1000,high,low:0,plus:2.5,minus:2.499})-high/2-1)<1e-10);
 }
});
test('symmetric limits have zero midpoint and saturated regions are rejected',()=>{
 assert.equal(linearDrive({gain:1000,high:15,low:-15,plus:0,minus:0}),0);
 assert.throws(()=>linearDrive({gain:1000,high:8,low:0,plus:1,minus:0}));
 assert.throws(()=>linearDrive({gain:0,high:8,low:0,plus:0,minus:0}));
});
