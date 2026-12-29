import {test} from 'node:test';
import assert from 'node:assert/strict';
import {powerModels} from '../web/power-mosfet.mjs';
import {switchingSteps,recoverySteps,switchingModel,sourceDynamics,depletionC,depletionQ,diodeQ,makePowerSwitchingBench,makePowerRecoveryBench,makePowerDynamicsDemo,makePowerCoupledRecoveryBench,switchingReferenceDeck,recoveryReferenceDeck,excitationEdgeS,rampFraction} from '../web/power-mosfet-dynamics.mjs';
import {traceAt,integrateTrace,waveformRms,switchingMetrics,recoveryMetrics} from '../web/power-mosfet-dynamics-analysis.mjs';

test('all five coupled candidates preserve original channel, diode and parasitic topology',()=>{
 for(const {part} of powerModels())for(const dt of switchingSteps){
  const b=makePowerSwitchingBench(part,dt);
  assert.equal((b.circuit.match(/<r /g)||[]).length,7);
  assert.equal((b.circuit.match(/<c /g)||[]).length,3);
  assert.equal((b.circuit.match(/<d /g)||[]).length,1);
  assert.match(b.circuit,/bd="0"/);
  assert.match(b.circuit,/csCv=/);
  assert.match(b.circuit,/nm="POWER_GATE"/);
  assert.ok(b.laws.D1.points.length<=256);
  assert.ok(b.omissions.some(x=>x.includes('Miller')));
  const deck=switchingReferenceDeck(b);
  assert.match(deck,/M1 md gi si si DUT/);
  assert.match(deck,/Rbody 0 a /);
  assert.match(deck,/Dbody a d BODY/);
  assert.match(deck,/TT=0\)/);
 }
 assert.throws(()=>makePowerSwitchingBench('unknown'));
 assert.throws(()=>makePowerSwitchingBench('IRFZ44N',1));
});
test('depletion continuation and charge derivative are continuous across forward cutoff',()=>{
 for(const {part} of powerModels()){
  const m=switchingModel(part),c=m.charge,k=-c.FC*c.VJ;
  assert.equal(depletionQ(c,0),0);
  assert.equal(depletionC(c,0),c.CJO);
  for(const x of [-.9,-.5,-.1,0,1,5,9,...(k>-.99?[k]:[])]){
   const h=1e-6,fd=(depletionQ(c,x+h)-depletionQ(c,x-h))/(2*h);
   assert.ok(Math.abs(fd-depletionC(c,x))<depletionC(c,x)*1e-5,part+' '+x);
  }
  for(const v of [-.9,-.5,0,1,5,9]){
   const exact=depletionQ(c,v),err=Math.abs(m.laws.D1.charge(v)-exact);
   assert.ok(err<=Math.max(1e-15,Math.abs(exact)*.005),part+' '+v);
  }
 }
});
test('source transit time is retained with a separate zero-TT control and bounded charge table',()=>{
 let nonzero=0;
 for(const {part} of powerModels()){
  const c=sourceDynamics(part).charge;
  if(c.TT>0)nonzero++;
  for(const dt of recoverySteps)for(const profile of ['source','zero-tt']){
   const b=makePowerRecoveryBench(part,profile,dt);
   assert.equal(b.tt,profile==='source'?c.TT:0);
   assert.ok(b.law.points.length<=256);
   assert.match(b.circuit,/nm="REC_DRIVE"/);
   assert.equal((b.circuit.match(/<r /g)||[]).length,2);
   const deck=recoveryReferenceDeck(b);
   assert.ok(deck.includes('TT='+b.tt+')'));
   assert.equal(diodeQ(c,0,b.tt),0);
   for(let i=1;i<=200;i++){
    const x=i===200?b.law.maxV:b.law.minV+(b.law.maxV-b.law.minV)*i/200;
    const q=diodeQ(c,x,b.tt);
    assert.ok(Math.abs(b.law.charge(x)-q)<=Math.max(1e-15,Math.abs(q)*.01),part+' '+profile+' '+x);
   }
  }
  if(c.TT>0)assert.ok(diodeQ(c,-.4,c.TT)<diodeQ(c,-.4,0));
 }
 assert.equal(nonzero,3);
});
test('trace interpolation, integration and comparison have independent positive controls',()=>{
 const rows=Array.from({length:11},(_,i)=>({t:i/10,v:2*i/10}));
 assert.equal(traceAt(rows,.25,['v']).v,.5);
 assert.ok(Math.abs(integrateTrace(rows,0,1,['v'],r=>r.v)-1)<1e-12);
 assert.deepEqual(waveformRms(rows,rows,['v'],0,1,.1),{v:0});
 assert.throws(()=>traceAt(rows,1.1,['v']));
});

test('editor demos contain a native periodic excitation rather than an inaccessible external source',()=>{
 for(const mode of ['switching','source','zero-tt']){
  const b=makePowerDynamicsDemo('IRFZ44N',mode);
  assert.match(b.circuit,/<R [^>]*wf="5"/);
  assert.doesNotMatch(b.circuit,/<ExtVoltage/);
 }
});

test('finite excitation ramp is exactly 50 ns with resolved switching and recovery grids',()=>{
 assert.equal(excitationEdgeS,50e-9);
 assert.deepEqual(switchingSteps,[0.5e-9,1e-9]);assert.deepEqual(recoverySteps,[1e-9,2e-9]);
 assert.equal(rampFraction(0,1e-6),0);assert.ok(Math.abs(rampFraction(1.025e-6,1e-6)-.5)<1e-12);assert.equal(rampFraction(2e-6,1e-6),1);
 for(const mode of ['switching','source','zero-tt'])assert.match(makePowerDynamicsDemo('IRFZ44N',mode).circuit,/riseTime="5e-8"/);
});

test('coupled switching demo uses the finer 0.5 ns step; recovery profile remains 1 ns',()=>{
 assert.equal(makePowerSwitchingBench('IRFZ44N').dt,0.5e-9);
 assert.equal(makePowerDynamicsDemo('IRFZ44N','switching').dt,0.5e-9);
 assert.equal(makePowerRecoveryBench('IRFZ44N','source').dt,1e-9);
 assert.throws(()=>makePowerSwitchingBench('IRFZ44N',2e-9));
});

test('coupled commutation keeps one physical diode and the full channel network',()=>{
 for(const {part} of powerModels())for(const profile of ['source','zero-tt']){
  const b=makePowerCoupledRecoveryBench(part,profile);
  assert.equal(b.tt,profile==='source'?b.charge.TT:0);
  assert.equal(b.end,7e-6);assert.ok(b.tCommute<b.tOn&&b.tOn<b.tOff);
  assert.match(b.circuit,/nm="POWER_SUPPLY"/);
  assert.equal((b.circuit.match(/<d /g)||[]).length,1);
  assert.equal((b.circuit.match(/<c /g)||[]).length,3);
  assert.ok(b.circuit.includes('csCv="'+b.laws.D1.points.map(p=>p.join(',')).join(';')+'"'));
  const deck=switchingReferenceDeck(b);
  assert.match(deck,/Vsup sup 0 PWL/);assert.ok(deck.includes('TT='+b.tt+')'));assert.ok(deck.includes('i(Vchannel) v(a) v(sup)'));
 }
});

test('coupled editor demo contains two native synchronized periodic rails and no external source',()=>{
 for(const mode of ['coupled-source','coupled-zero-tt']){
  const b=makePowerDynamicsDemo('IRFZ44N',mode);
  assert.equal(b.tt,mode==='coupled-source'?b.charge.TT:0);
  assert.equal((b.circuit.match(/<R [^>]*wf="5"/g)||[]).length,2);
  assert.doesNotMatch(b.circuit,/<ExtVoltage/);
  assert.equal(b.periodic,true);
 }
});
