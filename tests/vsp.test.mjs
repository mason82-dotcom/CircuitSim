import {test} from 'node:test';import assert from 'node:assert/strict';import {gzipSync} from 'node:zlib';
import {inspectVsp,decodeVsp,parseDecoded,convertDecoded} from '../web/vsp.mjs';
import {fixture} from './fixtures/vsp-synthetic.mjs';
test('observed envelope and bounded generic decoder with synthetic key',async()=>{
 const payload=new TextEncoder().encode(JSON.stringify(fixture())),iv=new Uint8Array(16),secret=new Uint8Array(32).fill(7);
 const key=await crypto.subtle.importKey('raw',secret,{name:'AES-CBC'},false,['encrypt']);
 const ciphertext=new Uint8Array(await crypto.subtle.encrypt({name:'AES-CBC',iv},key,gzipSync(payload)));
 const b=new Uint8Array(22+ciphertext.length);b.set([86,83,80,0,1,1]);b.set(iv,6);b.set(ciphertext,22);
 assert.equal(inspectVsp(b).ciphertextBytes,ciphertext.length);assert.deepEqual(await decodeVsp(b,'07'.repeat(32)),payload);
 await assert.rejects(decodeVsp(b,'08'.repeat(32)));assert.throws(()=>inspectVsp(b.slice(0,-1)));
});
test('single source loop conversion with explicit ground and warnings',()=>{
 const v=convertDecoded(JSON.stringify(fixture()));assert.equal(v.converted,4);assert.equal(v.groundCount,1);assert.equal(v.counts.Post,1);
 assert.match(v.circuit,/r 64 64 128 64 0 50/);assert.match(v.circuit,/l 128 64 128 128 0 0.1 0 0/);
 assert.equal(v.mapping.length,4);assert.ok(v.warnings.some(w=>w.includes('Post')));
});
test('reject unsupported models and topology',()=>{
 for(const change of [
  a=>a.push({name:'MOSFET'}),a=>a.pop()&&a.splice(3,1),a=>a[0].internalResistance=2,a=>a[3].segmentPoints='[[1,2]]',a=>a[1].resistance=0
 ]){
  const f=fixture(),c=JSON.parse(f.content);change(c.elements);f.content=JSON.stringify(c);assert.throws(()=>convertDecoded(JSON.stringify(f)));
 }
 assert.throws(()=>parseDecoded('{"name":"bad","content":"{}"}'));
});
