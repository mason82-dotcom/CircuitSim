import {test} from 'node:test';
import assert from 'node:assert/strict';
import {convertProject,conversionReport} from '../web/vsp-convert.mjs';
import {discreteFixture} from './fixtures/vsp-discrete-synthetic.mjs';
import {makeLoadStepCase,summarizeLoadStep,compareLoadStepRefinement} from '../scripts/regulator-load-step.mjs';
const source=convertProject(JSON.stringify(discreteFixture())),report=conversionReport(source,'synthetic');
test('load step is copy-only with separately identified switch and control source',()=>{
 const original=source.circuit,t=makeLoadStepCase(original,report);
 assert.equal(t.loadIndex,report.targetRecordCount);
 assert.equal(t.expected.length,report.targetRecordCount+4);
 assert.equal(t.expected[t.loadIndex].type,'AnalogSwitchElm');
 assert.match(t.circuit,/159 96 \d+ 160 \d+ 0 100 1000 2.5/);
 assert.equal(source.circuit,original);
 assert.equal(makeLoadStepCase(original,report,{stepFactor:.5}).maxStep,t.maxStep/2);
});
const t={inputV:12,maxStep:.0001,startS:.05,onS:.06,offS:.08,endS:.1,lowOhm:1000,highOhm:100};
const trace=(v=5)=>Array.from({length:501},(_,i)=>{const s=(500+i)/10000,high=i>=100&&i<300;return [s,12,v,0,v/(high?100:1000),high?5:0];});
test('steady-state, current, switch sequence and full trace integrity are independent gates',()=>{
 const ok=summarizeLoadStep(trace(),t);assert.equal(ok.measurementStatus,'PASS');assert.equal(ok.targetStatus,'PASS');
 const bad=summarizeLoadStep(trace(10),t);assert.equal(bad.measurementStatus,'PASS');assert.equal(bad.targetStatus,'FAIL');
 const wrong=trace();wrong[200][4]=0;assert.equal(summarizeLoadStep(wrong,t).targetStatus,'NOT_EVALUATED');
 const missing=trace();missing.splice(150,4);assert.equal(summarizeLoadStep(missing,t).checks.step,false);
 const noStep=trace().map(s=>[...s.slice(0,4),s[2]/1000,0]);assert.equal(summarizeLoadStep(noStep,t).checks.timing,false);
 assert.equal(compareLoadStepRefinement(ok,ok).status,'PASS');assert.equal(compareLoadStepRefinement(ok,bad).status,'FAIL');
});
test('brief transient outside limit fails target, not measurement',()=>{
 const rows=trace();rows[101][2]=4.4;rows[101][4]=.044;
 const r=summarizeLoadStep(rows,t);assert.equal(r.measurementStatus,'PASS');assert.equal(r.target.transient,false);assert.equal(r.targetStatus,'FAIL');
});

test('current mismatch diagnostics preserve the original integrity gate',()=>{
 const rows=trace();rows[100][4]=.005;rows[300][4]=.05;
 const r=summarizeLoadStep(rows,t);assert.equal(r.checks.current,false);assert.equal(r.targetStatus,'NOT_EVALUATED');assert.equal(r.currentDiagnostics.failureCount,2);assert.equal(r.currentDiagnostics.examples[0].previousControl,0);assert.equal(r.currentDiagnostics.examples[1].previousControl,5);
});
