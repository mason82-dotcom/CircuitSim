import {test} from 'node:test';
import assert from 'node:assert/strict';
import {expectedStop} from '../web/native-stop-reference.mjs';
test('initial active ignored, short pulse rejected, equality counts, delayed stop after release',()=>{
 const samples=[3,3,3,0,3,0,2,2,2,0,0,0,0,0];
 assert.deepEqual(expectedStop(samples,{threshold:2,type:0,duration:2,count:1,delay:4}),{tick:13,trigger:9,events:1});
 assert.equal(expectedStop(samples,{threshold:2,type:0,duration:2,count:2,delay:4}),null);
});
