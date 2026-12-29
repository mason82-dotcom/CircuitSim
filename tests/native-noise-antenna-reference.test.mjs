import {test} from 'node:test';
import assert from 'node:assert/strict';
import {noiseStatistics,antennaReference} from '../web/native-noise-antenna-reference.mjs';
test('noise statistics preserve DC offset and population variance',()=>{
 const s=noiseStatistics([-1,1,-1,1]);
 assert.equal(s.mean,0);assert.equal(s.variance,1);assert.equal(s.lagOne,-1);assert.equal(s.unique,2);
 assert.throws(()=>noiseStatistics([1,NaN,2]));
});
test('synthetic antenna starts at zero and advances FM phase at accepted time',()=>{
 const dt=2**-18,a=antennaReference(dt,2);
 assert.equal(a[0],0);
 const expected=[[3000,12],[2710,13],[2433,14]].reduce((s,[f,m])=>s+3*Math.sin(2*Math.PI*f*dt)*(1.3+Math.sin(2*Math.PI*m*dt)),0)+3*Math.sin(2*Math.PI*(2200+100*Math.sin(2*Math.PI*13*dt))*dt);
 assert.ok(Math.abs(a[1]-expected)<1e-14);
 assert.throws(()=>antennaReference(0,2));
});
