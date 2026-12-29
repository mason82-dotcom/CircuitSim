import {test} from 'node:test';
import assert from 'node:assert/strict';
import {interpolateOCV,batteryStep} from '../web/native-battery-reference.mjs';
test('OCV interpolation, endpoints and invalid tables',()=>{
 const t=[[0,3],[.5,3.6],[1,4.2]];
 assert.equal(interpolateOCV(t,.5),3.6);
 assert.ok(Math.abs(interpolateOCV(t,.25)-3.3)<1e-12);
 assert.ok(Math.abs(interpolateOCV(t,.75)-3.9)<1e-12);
 assert.equal(interpolateOCV(t,1.1),4.2);
 assert.throws(()=>interpolateOCV([[0,3],[0,4]],.5));
});
test('signed coulomb counting, upper limit and trapezoidal RC recurrence',()=>{
 const params={dt:.01,capacityAh:.001,r1:2,c1:.01};
 const d=batteryStep({soc:.5,polarization:0,current:.1},{...params,current:.1});
 assert.ok(Math.abs(d.soc-(.5-.001/3.6))<1e-12);
 assert.ok(Math.abs(d.polarization-.08)<1e-12);
 const c=batteryStep({soc:.5,polarization:0,current:-.1},{...params,current:-.1});
 assert.ok(Math.abs(c.soc-(.5+.001/3.6))<1e-12);
 assert.ok(Math.abs(c.polarization+.08)<1e-12);
 assert.equal(batteryStep({soc:1,polarization:0,current:-.1},{...params,current:-.1}).soc,1);
 assert.throws(()=>batteryStep({soc:.5,polarization:0,current:0},{...params,dt:0,current:0}));
});
