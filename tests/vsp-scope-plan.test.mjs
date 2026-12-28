import {test} from 'node:test';import assert from 'node:assert/strict';
import {scopePlan} from '../web/vsp-scope-plan.mjs';
const e=(type,posts,label)=>({getType:()=>type,getPostCount:()=>posts,...(label?{getLabelName:()=>label}:{})});
const result={circuit:'$ 1 0.000005 10 50 5 50\nr 0 0 64 0 0 1000\n207 64 0 96 0 0 PWM_OUT\n',scope:[
 {channelId:2,quantity:'current',status:'target-identified',targets:[{index:0,code:'r'}]},
 {channelId:0,quantity:'voltage',status:'target-identified',targets:[{index:0,code:'r'}]},
 {channelId:1,quantity:'voltage',status:'target-identified',node:'PWM_OUT'},
 {channelId:3,quantity:null,status:'target-identified',targets:[{index:0,code:'r'}]}
]};
test('mixed units, same element distinct quantities, explicit node and preserved channel order',()=>{
 const p=scopePlan(result,[e('ResistorElm',2),e('LabeledNodeElm',1,'PWM_OUT')]);
 assert.deepEqual(p.channels.map(x=>[x.channelId,x.index,x.quantity]),[[0,0,'voltage'],[1,1,'voltage'],[2,0,'current']]);assert.equal(p.skipped.length,1);
});
test('mismatched type, count, label or target index cannot configure silently',()=>{
 for(const a of [[e('CapacitorElm',2),e('LabeledNodeElm',1,'PWM_OUT')],[e('ResistorElm',2)],[e('ResistorElm',2),e('LabeledNodeElm',1,'OTHER')]])assert.equal(scopePlan(result,a).channels.length,0);
 const bad={...result,scope:[{channelId:0,quantity:'current',status:'target-identified',targets:[{index:1,code:'r'}]}]};
 assert.equal(scopePlan(bad,[e('ResistorElm',2),e('LabeledNodeElm',1,'PWM_OUT')]).channels.length,0);
});
