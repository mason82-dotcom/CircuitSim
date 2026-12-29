import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loadedDivider} from '../web/native-subcircuit-reference.mjs';
test('loaded divider reference includes internal shunt and external load',()=>{
 const x=loadedDivider(5,1000,2000,2000);
 assert.equal(x.output,2.5);
 assert.equal(x.inputCurrent,.0025);
 assert.equal(x.loadCurrent,.00125);
 assert.equal(x.inputCurrent,x.loadCurrent+x.shuntCurrent);
 assert.equal(loadedDivider(-5,1000,2000,2000).output,-2.5);
 assert.throws(()=>loadedDivider(5,1000,2000,0));
});
