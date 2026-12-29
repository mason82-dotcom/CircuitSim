import {test} from 'node:test';import assert from 'node:assert/strict';
import {scopeProperty} from '../web/vsp-scope-property.mjs';
test('observed explicit IDs differ from ordinals',()=>{
 assert.deepEqual(scopeProperty(0),{quantity:'voltage',unit:'V',measurementStatus:'verified-apk-0.3.20.2'});
 assert.deepEqual(scopeProperty(3),{quantity:'current',unit:'A',measurementStatus:'verified-apk-0.3.20.2'});
 for(const id of [1,2,4,5,6,7,8,17,null,'0','3'])assert.equal(scopeProperty(id).quantity,null);
});
