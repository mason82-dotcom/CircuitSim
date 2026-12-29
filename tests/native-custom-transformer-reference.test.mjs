import {test} from 'node:test';
import assert from 'node:assert/strict';
import {windingMatrix,fluxLinkage,fluxResidual} from '../web/native-custom-transformer-reference.mjs';
test('signed turns and symmetric mutual inductance',()=>{
 const m=windingMatrix([1,-.5,2],4,.9);
 assert.deepEqual(m,[[4,-1.8,7.2],[-1.8,1,-3.6],[7.2,-3.6,16]]);
 assert.deepEqual(fluxLinkage(m,[1,0,0]),[4,-1.8,7.2]);
 assert.throws(()=>windingMatrix([1,0],4,.9));
 assert.throws(()=>windingMatrix([1,2],4,1));
});
test('independent discrete flux balance for both integration rules',()=>{
 const m=windingMatrix([1,2],1,.5),a={i:[0,0],v:[0,0]},b={i:[.01,0],v:[1,1]};
 assert.ok(fluxResidual(m,a,b,.01,true).every(x=>Math.abs(x)<1e-14));
 assert.ok(fluxResidual(m,a,{...b,v:[2,2]},.01,false).every(x=>Math.abs(x)<1e-14));
 assert.throws(()=>fluxResidual(m,a,b,0,true));
});
