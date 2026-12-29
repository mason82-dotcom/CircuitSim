import {test} from 'node:test';
import assert from 'node:assert/strict';
import {packSequence,sequencePhases} from '../web/native-sequence-reference.mjs';
test('sequence packs LSB first and preserves signed bit 31 and the next word',()=>{
 const bits='1'+'0'.repeat(30)+'11'+'0'.repeat(3)+'1';
 assert.equal(bits.length,37);
 assert.deepEqual(packSequence(bits),[-2147483647,17]);
 assert.throws(()=>packSequence('10x'));
});
test('repeat, play once, held clock and asynchronous reset',()=>{
 for(const once of [false,true]){
  const p=sequencePhases('101',once);
  assert.deepEqual(p.filter(x=>x.label.startsWith('rising ')).map(x=>x.expected),once?[1,0,1,0,0,0,0,0]:[1,0,1,1,0,1,1,0]);
  assert.equal(p.find(x=>x.label==='reset high').expected,1);
  assert.equal(p.find(x=>x.label==='reset released high').expected,1);
  assert.equal(p.find(x=>x.label==='restart rising 0').expected,0);
  assert.equal(p.at(-1).expected,0);
 }
});
