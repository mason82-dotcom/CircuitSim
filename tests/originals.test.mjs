import {test} from 'node:test';import assert from 'node:assert/strict';
import {detectFormat,encodeBase64,decodeBase64,makeOriginal,checkQuota,safeFilename,MAX_ORIGINAL,MAX_TOTAL} from '../web/originals.mjs';
const utf=s=>new TextEncoder().encode(s);
test('format detection does not claim proprietary format support',()=>{
 assert.equal(detectFormat(utf('{"a":1}')),'JSON');
 assert.equal(detectFormat(utf('$ 1 0.000005 10')),'CircuitJS-Text (Verdacht)');
 assert.equal(detectFormat(utf('<cir f="1"/>')),'CircuitJS-XML (Verdacht)');
 assert.equal(detectFormat(Uint8Array.of(0x50,0x4b,3,4)),'ZIP-Container');
 assert.equal(detectFormat(Uint8Array.of(0xff,0,1)),'Binär / unbekannt');
});
test('binary round trip preserves exact bytes and sha256',async()=>{
 const b=Uint8Array.of(0,255,195,40,10,13);
 assert.deepEqual(decodeBase64(encodeBase64(b)),b);
 const a=await makeOriginal('test.bin',b,'https://www.voltsimulator.com/gallery/');
 assert.equal(a.hash.length,64);assert.deepEqual(a.data,b);assert.equal(a.size,6);
 const copy=await makeOriginal('other.bin',b);assert.equal(copy.hash,a.hash);
 assert.throws(()=>checkQuota([a],copy),/identischer/);
});
test('limits, safe names and metadata validation',async()=>{
 assert.throws(()=>decodeBase64('%%%'));assert.throws(()=>decodeBase64(''));
 await assert.rejects(makeOriginal('x',new Uint8Array(MAX_ORIGINAL+1)));
 await assert.rejects(makeOriginal('x',utf('x'),'javascript:alert(1)'));
 assert.throws(()=>checkQuota([{hash:'x',size:MAX_TOTAL}],{hash:'y',size:1}));
 assert.equal(safeFilename('../ü.json'),'__.json');
});

test('near-limit binary payload roundtrip',()=>{const b=new Uint8Array(MAX_ORIGINAL);b[0]=255;b[b.length-1]=127;assert.deepEqual(decodeBase64(encodeBase64(b)),b);});
