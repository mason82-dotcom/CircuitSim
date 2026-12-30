import {test} from 'node:test';import assert from 'node:assert/strict';import {ScopeCapture,scopeCSV} from '../web/scope.mjs';
test('four channels share exact timestamps and interpolated end',()=>{const c=new ScopeCapture({channels:4,duration:.01});c.add(1,[0,1,2,3]);assert.equal(c.add(1.02,[2,3,4,5]),true);assert.equal(c.samples.length,2);c.samples.at(-1).v.forEach((v,i)=>assert.ok(Math.abs(v-(i+1))<1e-10));});
test('rising trigger interpolates all channels',()=>{const c=new ScopeCapture({channels:2,duration:.01,mode:'rising',level:0});c.add(0,[-1,10]);c.add(.02,[1,20]);assert.equal(c.complete,true);assert.ok(Math.abs(c.samples[0].t-.01)<1e-12);assert.deepEqual(c.samples[0].v,[0,15]);assert.deepEqual(c.samples.at(-1).v,[1,20]);});
test('falling trigger ignores rising edge and starts at threshold',()=>{const c=new ScopeCapture({channels:1,duration:.01,mode:'falling',level:1});c.add(0,[0]);c.add(.01,[2]);assert.equal(c.triggered,false);c.add(.03,[0]);assert.equal(c.triggered,true);assert.ok(Math.abs(c.samples[0].t-.02)<1e-12);assert.equal(c.samples[0].v[0],1);assert.ok(Math.abs(c.samples.at(-1).t-.03)<1e-12);});
test('trigger wait, invalid data and memory limit rejected',()=>{let c=new ScopeCapture({channels:1,duration:.01,mode:'rising',maxWait:.02});c.add(0,[1]);assert.throws(()=>c.add(.03,[1]),/Trigger/);c=new ScopeCapture({channels:1,duration:.1,maxSamples:2});c.add(0,[1]);assert.throws(()=>c.add(0,[1]));c.add(.01,[1]);assert.throws(()=>c.add(.02,[1]),/Abtastgrenze/);assert.throws(()=>new ScopeCapture({channels:5,duration:.01}));});
test('CSV synchronized channels and relative time',()=>assert.equal(scopeCSV([{t:1,v:[2,3]}],2),'time_s,CH1_V,CH2_V\r\n0,2,3\r\n'));

test('CSV mixed units',()=>{assert.equal(scopeCSV([{t:1,v:[2,.003]}],2,['V','A']),'time_s,CH1_V,CH2_A\r\n0,2,0.003\r\n');assert.throws(()=>scopeCSV([{t:1,v:[2]}],1,['W']));});

import {sampleAt,cursorReadout} from '../web/scope.mjs';
const near=(a,b,e=1e-12)=>assert.ok(Math.abs(a-b)<e,a+' != '+b);
test('pretrigger keeps history before the edge and interpolates the window start',()=>{
 const c=new ScopeCapture({channels:2,duration:.01,mode:'rising',level:0,pretrigger:.5});
 // 1 kHz-ish ramp sampled every 1.5 ms: CH1 = t-0.0105 (crosses 0 at 10.5 ms), CH2 = 2*CH1.
 let done=false;for(let k=0;k<=20&&!done;k++){const t=k*.0015;done=c.add(t,[t-.0105,2*(t-.0105)]);}
 assert.equal(done,true);near(c.trigger,.0105);near(c.start,.0055);
 near(c.samples[0].t,.0055);near(c.samples[0].v[0],-.005);near(c.samples[0].v[1],-.01);
 near(c.samples.at(-1).t,.0155);near(c.samples.at(-1).v[0],.005);
 assert.ok(c.samples.some(p=>p.t===c.trigger&&p.v[0]===0));
 for(let k=1;k<c.samples.length;k++)assert.ok(c.samples[k].t>c.samples[k-1].t);
});
test('trigger is armed only after the pretrigger history is filled',()=>{
 const c=new ScopeCapture({channels:1,duration:.01,mode:'rising',level:0,pretrigger:.5});
 c.add(0,[-1]);c.add(.002,[1]);assert.equal(c.triggered,false); // edge at 1 ms, history needs 5 ms
 c.add(.006,[-1]);c.add(.008,[1]);assert.equal(c.triggered,true);near(c.trigger,.007);near(c.start,.002);
 assert.equal(c.samples[0].v[0],1);
});
test('pretrigger: wait counts from arming, bad fraction rejected, immediate ignores it',()=>{
 const c=new ScopeCapture({channels:1,duration:.1,mode:'rising',pretrigger:.9,maxWait:.02});
 c.add(0,[1]);c.add(.1,[1]);assert.throws(()=>c.add(.111,[1]),/Trigger/);
 assert.throws(()=>new ScopeCapture({channels:1,duration:.01,pretrigger:.95}));
 assert.throws(()=>new ScopeCapture({channels:1,duration:.01,pretrigger:-.1}));
 const i=new ScopeCapture({channels:1,duration:.01,pretrigger:.5});i.add(1,[3]);assert.equal(i.start,1);assert.equal(i.trigger,1);
});
test('pretrigger history stays bounded on long waits',()=>{
 const c=new ScopeCapture({channels:1,duration:.001,mode:'rising',level:5,pretrigger:.5,maxWait:10});
 for(let k=0;k<50000;k++)c.add(k*1e-5,[0]);
 assert.ok(c.history.length-c.head<60,'history '+(c.history.length-c.head));assert.ok(c.history.length<3000);
});
test('cursor readout interpolates values, differences and frequency',()=>{
 const s=[{t:1,v:[0,10]},{t:1.002,v:[2,10]},{t:1.004,v:[2,6]}];
 assert.deepEqual(sampleAt(s,1),[0,10]);assert.deepEqual(sampleAt(s,1.004),[2,6]);
 near(sampleAt(s,1.001)[0],1);near(sampleAt(s,1.003)[1],8);
 assert.equal(sampleAt(s,.999),null);assert.equal(sampleAt(s,1.005),null);assert.equal(sampleAt([],1),null);
 const r=cursorReadout(s,1.001,1.003);near(r.dt,.002);near(r.hz,500,1e-6);near(r.delta[0],1);near(r.delta[1],-2);
 assert.equal(cursorReadout(s,1.001,1.001).hz,null);near(cursorReadout(s,1.003,1.001).hz,500,1e-6);
 assert.equal(cursorReadout(s,0,1.001),null);
});
test('CSV time can be relative to the trigger',()=>assert.equal(scopeCSV([{t:1,v:[2]},{t:3,v:[4]}],1,['V'],2),'time_s,CH1_V\r\n-1,2\r\n1,4\r\n'));
