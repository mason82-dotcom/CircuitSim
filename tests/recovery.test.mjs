import {test} from 'node:test';import assert from 'node:assert/strict';
import {beginSession,writeAutosave,discardPrevious} from '../web/recovery.mjs';
const storage=()=>{const m=new Map();return {m,getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};};
test('copy of the last session is offered until it is discarded',()=>{
 const s=storage();assert.equal(beginSession(s),null);
 assert.equal(writeAutosave(s,'A',new Date(0)),true);assert.equal(writeAutosave(s,'A'),false);
 assert.deepEqual(beginSession(s),{circuit:'A',saved:new Date(0).toISOString()});
 assert.equal(beginSession(s).circuit,'A');
 discardPrevious(s);assert.equal(beginSession(s),null);
});
test('new session does not overwrite the offered copy',()=>{
 const s=storage();writeAutosave(s,'A');beginSession(s);writeAutosave(s,'B');
 assert.equal([...s.m.values()].map(v=>JSON.parse(v).circuit).sort().join(),'A,B');
 assert.equal(beginSession(s).circuit,'B');
});
test('damaged, empty and oversized entries',()=>{
 const s=storage();s.setItem('circuitsim.autosave.v1','{broken');assert.equal(beginSession(s),null);assert.equal(s.m.size,0);
 assert.equal(writeAutosave(s,'  '),false);assert.throws(()=>writeAutosave(s,'x'.repeat(2*1024*1024+1)),/2 MiB/);
});
test('quota failure while rotating keeps the copy',()=>{
 const s=storage();writeAutosave(s,'A');const set=s.setItem;
 s.setItem=(k,v)=>{if(k.includes('previous'))throw Error('quota');set(k,v);};
 assert.throws(()=>beginSession(s),/quota/);assert.equal(JSON.parse(s.getItem('circuitsim.autosave.v1')).circuit,'A');
});
