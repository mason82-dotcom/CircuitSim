import {test} from 'node:test';import assert from 'node:assert/strict';
import {analyzeAC} from '../web/ac-analysis.mjs';
function samples(phi,{f=80,end=.1,offsetV=0,offsetI=0,distortion=0,step=.00005}={}){
 const a=[];let t=0,k=0;
 while(t<end){a.push({t:3+t,v:[offsetV+5*Math.sin(2*Math.PI*f*t)+distortion*Math.sin(6*Math.PI*f*t),offsetI+.025*Math.sin(2*Math.PI*f*t-phi)]});t+=step*(k++%3===0?1.4:.8);}
 a.push({t:3+end,v:[offsetV+5*Math.sin(2*Math.PI*f*end)+distortion*Math.sin(6*Math.PI*f*end),offsetI+.025*Math.sin(2*Math.PI*f*end-phi)]});return a;
}
const near=(v,w,t)=>assert.ok(Math.abs(v-w)<t,v+' != '+w);
test('R, RL and RC phasors with irregular time steps and signed Q',()=>{
 for(const phase of [0,Math.PI/3,-Math.PI/3]){
  const x=analyzeAC(samples(phase),0,1),p=x.fundamental;assert.ok(p,x.reason);
  near(p.hz,80,.01);near(p.phaseDeg,phase*180/Math.PI,.05);near(p.impedance,200,.1);
  near(p.resistance,200*Math.cos(phase),.1);near(p.reactance,200*Math.sin(phase),.1);
  near(p.activePower,.0625*Math.cos(phase),.0001);near(p.reactivePower,.0625*Math.sin(phase),.0001);
  near(x.total.activePower,.0625*Math.cos(phase),.0001);near(x.total.apparentPower,.0625,.0001);
 }
});
test('DC offsets are in total power, not fundamental phasors',()=>{
 const x=analyzeAC(samples(Math.PI/3,{offsetV:2,offsetI:.01}),0,1);assert.ok(x.fundamental,x.reason);
 near(x.total.activePower,.05125,.0001);near(x.fundamental.activePower,.03125,.0001);
 near(x.fundamental.reactivePower,.0625*Math.sqrt(3)/2,.0001);
});
test('DC, undersampled, short, distorted and invalid captures',()=>{
 const dc=analyzeAC([{t:0,v:[6,.003]},{t:.01,v:[6,.003]}],0,1);
 near(dc.total.activePower,.018,1e-9);assert.equal(dc.fundamental,null);
 for(const opts of [{end:.01},{step:.001},{distortion:1}])assert.equal(analyzeAC(samples(0,opts),0,1).fundamental,null);
 assert.throws(()=>analyzeAC([{t:0,v:[1,2]},{t:0,v:[1,2]}],0,1));
 assert.throws(()=>analyzeAC(samples(0),0,0));
});
