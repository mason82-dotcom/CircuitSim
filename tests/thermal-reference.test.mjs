import {test} from 'node:test';
import assert from 'node:assert/strict';
import {simulateThermal,regulatorPoint,thermalCSV} from '../web/thermal-reference.mjs';
const near=(x,y,t=1e-10)=>assert.ok(Math.abs(x-y)<=t,`${x} != ${y}`);
test('single-pole exact step and cooling, energy balance',()=>{
 const r=simulateThermal({ambient:25,branches:[{R:10,tau:2}],profile:[{power:3,duration:2},{power:0,duration:2}]});
 near(r.rows[1].junction,25+30*(1-Math.exp(-1)));
 near(r.finalC,25+30*(1-Math.exp(-1))*Math.exp(-1));near(r.energyJ,6);assert.ok(r.maxResidualJ<1e-12);
 assert.ok(thermalCSV(r).startsWith('time_s,power_W,junction_C,input_energy_J'));
});
test('multi-pole step partition invariant and sampled overtemperature',()=>{
 const branches=[{R:2,tau:.1},{R:8,tau:5}],p={power:20,duration:10};
 const a=simulateThermal({ambient:30,branches,profile:[p],limit:100});
 const b=simulateThermal({ambient:30,branches,profile:Array.from({length:100},()=>({power:20,duration:.1})),limit:100});
 near(a.finalC,b.finalC);assert.equal(a.exceedsAtSample,true);assert.ok(b.maxResidualJ<1e-10);
 assert.throws(()=>simulateThermal({ambient:25,branches:[{R:0,tau:1}],profile:[p]}));
 assert.throws(()=>simulateThermal({ambient:25,branches,profile:[{power:-1,duration:1}]}));
});
test('regulator regulation dropout limit and off, power conserved',()=>{
 const p={target:5,dropout:2,currentLimit:.1,load:100};
 for(const [vin,load,v,mode] of [[12,100,5,'regulation'],[6,100,4,'dropout'],[12,10,1,'current-limit'],[1,100,0,'off']]){
  const r=regulatorPoint({...p,vin,load});near(r.voltage,v);assert.equal(r.mode,mode);near(r.inputPower,r.outputPower+r.loss);assert.ok(r.loss>=0);
 }
 assert.throws(()=>regulatorPoint({...p,vin:12,load:0}));
});
