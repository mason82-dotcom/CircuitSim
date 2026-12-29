import {test} from 'node:test';import assert from 'node:assert/strict';import {Capture,summarize,traceCSV} from '../web/instruments.mjs';
test('DC metrics',()=>{const r=summarize([{t:0,v:5,i:.005},{t:.04,v:5,i:.005}]);assert.equal(r.rmsV,5);assert.ok(Math.abs(r.power-.025)<1e-12);});
test('sine with variable timestep',()=>{const c=new Capture(.04);let t=0,n=0;while(!c.add(t,10*Math.sin(2*Math.PI*50*t),.01*Math.sin(2*Math.PI*50*t)))t+=(n++%2===0?.000013:.000017);const r=summarize(c.samples);assert.ok(Math.abs(r.rmsV-10/Math.sqrt(2))<.001);assert.ok(Math.abs(r.time-.04)<1e-12);});
test('interpolates exact end',()=>{const c=new Capture(.01);c.add(1,0,0);assert.equal(c.add(1.02,2,4),true);assert.ok(Math.abs(c.samples.at(-1).v-1)<1e-12);});
test('rejects invalid time and bounds',()=>{const c=new Capture(.01,2);c.add(0,1,1);assert.throws(()=>c.add(0,1,1));c.add(.001,1,1);assert.throws(()=>c.add(.002,1,1));assert.throws(()=>new Capture(0));});
test('CSV uses relative time',()=>assert.equal(traceCSV([{t:2,v:3,i:4}]),'time_s,voltage_V,current_A\r\n0,3,4\r\n'));
