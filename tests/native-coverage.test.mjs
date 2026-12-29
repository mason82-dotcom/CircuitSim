import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildCoverage,releaseCoverageErrors} from '../scripts/native-coverage.mjs';
function reports(ids){
 const rows=ids.map(id=>({id,pass:true}));
 return {'native-catalog.json':{pass:true,coverage:{placeable:ids.length},placement:rows},'native-construction.json':{pass:true,expected:ids.length,rows}};
}
test('exact variant evidence does not transfer to unrelated native variants',()=>{
 // A synthetic unmapped ID remains a stable negative control even after
 // the real native inventory has received dedicated evidence for every variant.
 const r=reports(['CC2Elm','CC2NegElm','FixtureUnmappedElm']);
 r['native-ccii-electrical.json']={pass:true,rows:[{gain:1,y:2,pass:true},{gain:1,y:-2,pass:true},{gain:-1,y:2,pass:true},{gain:-1,y:-2,pass:true}]};
 const x=buildCoverage(r);
 assert.equal(x.structuralPass,3);assert.equal(x.counts.PASS_SCOPED,2);assert.equal(x.counts.NO_DEDICATED_EVIDENCE,1);
 assert.equal(x.rows.find(a=>a.id==='FixtureUnmappedElm').evidence.length,0);
 assert.equal(x.inventoryComplete,false);
});
test('failed or incomplete suite cannot be represented as scoped PASS',()=>{
 const r=reports(['CC2Elm','CC2NegElm','ProbeElm']);
 r['native-ccii-electrical.json']={pass:false,rows:[{gain:1,pass:true},{gain:1,pass:true},{gain:-1,pass:false}]};
 r['native-sensor-meter-electrical.json']={pass:true,rows:[{id:'ProbeElm',pass:true}]};
 const x=buildCoverage(r),by=id=>x.rows.find(a=>a.id===id);
 assert.equal(by('CC2Elm').electrical,'INCOMPLETE');assert.equal(by('CC2NegElm').electrical,'FAIL');
 assert.equal(by('ProbeElm').electrical,'PARTIAL');
 assert.ok(x.missingReports.includes('native-meter-display.json'));
});
test('missing results cannot fabricate structural or electrical coverage',()=>{
 const x=buildCoverage({});
 assert.equal(x.expected,null);assert.equal(x.inventoryComplete,false);assert.equal(x.structuralPass,0);assert.equal(x.rows.length,0);
});

test('newly mapped graphical variants require dedicated scoped evidence',()=>{
 const r=reports(['TextElm','BoxElm']);
 const before=buildCoverage(r);
 assert.equal(before.counts.NOT_RUN,2);
 assert.equal(before.counts.NO_DEDICATED_EVIDENCE,0);
 r['native-graphic-instruction.json']={pass:true,rows:[{id:'TextElm',pass:true},{id:'TextElm',pass:true}]};
 const after=buildCoverage(r);
 assert.equal(after.rows.find(x=>x.id==='TextElm').electrical,'PASS_SCOPED');
 assert.equal(after.rows.find(x=>x.id==='BoxElm').electrical,'INCOMPLETE');
});
test('release evidence requires all 150 native variants to have scoped PASS',()=>{
 const clean={expected:150,inventoryComplete:true,missingReports:[],mappedButUnobserved:[],readErrors:[],counts:{PASS_SCOPED:150,NO_DEDICATED_EVIDENCE:0}};
 assert.deepEqual(releaseCoverageErrors(clean),[]);
 for(const change of [{inventoryComplete:false},{missingReports:['test.json']},{mappedButUnobserved:['WrongElm']},{readErrors:[{file:'bad.json'}]},{expected:149},{counts:{PASS_SCOPED:149}},{counts:{PASS_SCOPED:151}},...['FAIL','PARTIAL','INCOMPLETE','NOT_RUN','NO_DEDICATED_EVIDENCE'].map(state=>({counts:{...clean.counts,[state]:1}}))])assert.notEqual(releaseCoverageErrors({...clean,...change}).length,0);
 assert.notEqual(releaseCoverageErrors(buildCoverage({})).length,0);
});
