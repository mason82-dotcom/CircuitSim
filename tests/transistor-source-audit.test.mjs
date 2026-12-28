import {test} from 'node:test';
import assert from 'node:assert/strict';
import {auditModelBytes} from '../scripts/audit-transistor-model.mjs';
test('audit records exact original-byte SHA and never certifies source or model',()=>{
 const raw=Buffer.from('.MODEL TEST NPN (BF=100 RB=12)\r\n'),a=auditModelBytes(raw,{manufacturer:'Example',part:'TEST',source:'https://example.com/model'});
 assert.equal(a.status,'CONVERSION_CANDIDATE');assert.match(a.sha256,/^[a-f0-9]{64}$/);assert.equal(a.size,raw.length);assert.equal(a.family,'npn');assert.equal(a.electricalVerified,false);assert.equal(a.redistributionVerified,false);assert.equal(a.provenanceVerified,false);assert.notEqual(a.sha256,auditModelBytes(Buffer.from(raw.toString().trim())).sha256);
});
test('subcircuits, multi-card libraries, unsupported parameters and binary data fail closed',()=>{
 for(const s of ['.subckt test a b c\n.ends','.model a NPN (BF=10)\n.model b PNP (BF=10)','.model x NPN (RBM=1)'])assert.equal(auditModelBytes(Buffer.from(s)).status,'REJECTED');
 assert.equal(auditModelBytes(Uint8Array.from([255,0])).status,'REJECTED');
 assert.throws(()=>auditModelBytes(Buffer.alloc(256001)));
});

test('supported flat macro audit remains an unverified candidate',()=>{
 const raw=Buffer.from('.SUBCKT TEST C B E\nQ1 C B E MOD\n.MODEL MOD NPN (BF=100)\n.ENDS TEST');
 const a=auditModelBytes(raw);assert.equal(a.status,'SUBCKT_CANDIDATE');assert.deepEqual(a.externalPins,['c','b','e']);assert.equal(a.pinMappingVerified,false);assert.equal(a.electricalVerified,false);
});
