import {test} from 'node:test';
import assert from 'node:assert/strict';
import {convertProject,conversionReport} from '../web/vsp-convert.mjs';
import {discreteFixture} from './fixtures/vsp-discrete-synthetic.mjs';
import {inspectCandidate,makeRegulatorCase,sweepPlan,summarizeTrace,compareRefinement} from '../scripts/regulator-validation.mjs';
const x=convertProject(JSON.stringify(discreteFixture())),report=conversionReport(x,'synthetic');
test('copy-only voltage/load and half-step cases preserve all original records',()=>{
 const original=x.circuit,plan=sweepPlan(original,report);
 assert.equal(plan.length,13);
 const t=makeRegulatorCase(original,report,{inputV:16,loadOhm:100,stepFactor:.5});
 assert.equal(t.maxStep,1.25e-6);assert.equal(t.loadIndex,report.targetRecordCount);assert.equal(t.expected.length,report.targetRecordCount+3);
 assert.match(t.circuit,/\nR .* 0 0 40 16 0 0 0.5\n/);
 assert.equal(t.circuit.split('\n').filter(l=>l.startsWith('t ')).join('\n'),original.split('\n').filter(l=>l.startsWith('t ')).join('\n'));
 assert.equal(x.circuit,original);
 assert.throws(()=>makeRegulatorCase(original,report,{inputV:16,loadOhm:0}));
 assert.throws(()=>inspectCandidate(original,{...report,modelDetails:{...report.modelDetails,outputNode:report.modelDetails.inputNode}}));
});
test('measurement integrity separate from five-volt target and convergence',()=>{
 const t={inputV:16,loadOhm:1000,maxStep:.01};
 const trace=v=>Array.from({length:11},(_,i)=>[i*.005,16,v,0,v/1000]);
 const ok=summarizeTrace(trace(5),t,{windowS:.05}),bad=summarizeTrace(trace(7),t,{windowS:.05});
 assert.equal(ok.measurementStatus,'PASS');assert.equal(ok.targetStatus,'PASS');assert.equal(bad.measurementStatus,'PASS');assert.equal(bad.targetStatus,'FAIL');
 assert.equal(compareRefinement(ok,bad).status,'FAIL');assert.equal(compareRefinement(ok,ok).status,'PASS');
 const wrong=trace(5);wrong[2][4]=0;assert.equal(summarizeTrace(wrong,t,{windowS:.05}).measurementStatus,'FAIL');
 assert.equal(summarizeTrace(trace(5).slice(0,3),t,{windowS:.05}).targetStatus,'NOT_EVALUATED');
 assert.throws(()=>summarizeTrace([[0,16,5,0,.005],[0,16,5,0,.005]],t));
});
test('weighted measurement and step coverage reject underresolved traces',()=>{
 const t={inputV:16,loadOhm:null,maxStep:.005};
 const samples=[[0,16,4.9,0,null],[.004,16,5,0,null],[.01,16,5.1,0,null]];
 const x=summarizeTrace(samples,t,{windowS:.01});
 assert.ok(Math.abs(x.meanV-5.01)<1e-12);assert.equal(x.checks.step,false);
 assert.equal(x.targetStatus,'NOT_EVALUATED');
});
