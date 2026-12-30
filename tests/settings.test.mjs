import {test} from 'node:test';import assert from 'node:assert/strict';
import {readSettings,writeSettings,fieldValues,applyFields} from '../web/settings.mjs';
const store=(init={})=>{const m=new Map(Object.entries(init));return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),m};};
const spec={ms:{type:'number',min:1,max:1000},n:{type:'number',min:2,max:201,integer:true},mode:{type:'enum',values:['a','b']},on:{type:'boolean'},key:{type:'string',max:8}};
test('round trip keeps valid values only',()=>{
 const s=store();
 assert.equal(writeSettings(s,'k',spec,{ms:40,n:21,mode:'b',on:true,key:'param:r',extra:1}),true);
 assert.deepEqual(readSettings(s,'k',spec),{ms:40,n:21,mode:'b',on:true,key:'param:r'});
 assert.equal(writeSettings(s,'k',spec,{ms:40,n:21,mode:'b',on:true,key:'param:r'}),false);
});
test('invalid, outdated or damaged entries fall back',()=>{
 const bad={ms:0,n:2.5,mode:'c',on:'yes',key:'much too long'};
 assert.deepEqual(readSettings(store({k:JSON.stringify(bad)}),'k',spec),{});
 assert.deepEqual(readSettings(store({k:JSON.stringify({ms:'40',n:null,mode:'a'})}),'k',spec),{mode:'a'});
 for(const raw of ['{','null','[1]','"x"','7'])assert.deepEqual(readSettings(store({k:raw}),'k',spec),{});
 assert.deepEqual(readSettings(store(),'k',spec),{});
 assert.deepEqual(readSettings({getItem(){throw Error('denied');}},'k',spec),{});
 const s=store();writeSettings(s,'k',spec,{ms:NaN,n:5,mode:'zz'});assert.deepEqual(JSON.parse(s.m.get('k')),{n:5});
 assert.equal(writeSettings({getItem:()=>null,setItem(){throw Error('quota');}},'k',spec,{n:5}),false);
});
test('form fields map by id and type',()=>{
 const el={ms:{value:'25'},n:{value:''},mode:{value:'b'},on:{checked:true}},$=id=>el[id];
 const v=fieldValues(spec,$);assert.equal(v.ms,25);assert.ok(Number.isNaN(v.n));assert.equal(v.mode,'b');assert.equal(v.on,true);assert.equal('key' in v,false);
 applyFields({ms:7,on:false,mode:'a',unknown:1},spec,$);assert.equal(el.ms.value,'7');assert.equal(el.on.checked,false);assert.equal(el.mode.value,'a');
});
