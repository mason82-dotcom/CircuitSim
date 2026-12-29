import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CircuitSimMeterWindow} from '../scripts/native-meter-window.ts';
const near=(x,y,t)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<=t,`${x} vs ${y}`);
test('DC signed mean and RMS, duplicate time, reset',()=>{
 const m=new CircuitSimMeterWindow();
 for(let i=0;i<1000;i++)m.sample(i*1e-4,-3);
 near(m.mean,-3,1e-10);near(m.rms,3,1e-10);assert.equal(m.frequency,0);
 m.sample(.0999,100);near(m.mean,-3,1e-10);
 m.reset();assert.equal(m.rms,0);m.sample(0,2);assert.equal(m.mean,2);
});
test('full-period sinus with DC offset and nonuniform accepted timesteps',()=>{
 const m=new CircuitSimMeterWindow();let t=0;
 for(let i=0;i<10000;i++){t+=i%2?7e-6:13e-6;m.sample(t,1+2*Math.sin(2*Math.PI*100*t));}
 near(m.mean,1,.005);near(m.rms,Math.sqrt(3),.005);near(m.frequency,100,.2);near(m.min,-1,.001);near(m.max,3,.001);
});
test('unipolar 25 percent pulses, zero plateau and stale-frequency clearing',()=>{
 const m=new CircuitSimMeterWindow();
 for(let i=0;i<=5000;i++)m.sample(i*1e-5,i%1000<250?4:0);
 near(m.mean,1,.01);near(m.rms,2,.01);near(m.frequency,100,.2);near(m.dutyCycle,.25,.002);
 for(let i=5001;i<=20000;i++)m.sample(i*1e-5,0);
 assert.equal(m.frequency,0);assert.equal(m.rms,0);assert.equal(m.mean,0);
});

test('slow 1 Hz pulses can acquire across long plateaus and clear after a measured-period timeout',()=>{
 const m=new CircuitSimMeterWindow();
 for(let i=0;i<=6000;i++)m.sample(i*.001,i%1000<250?4:0);
 near(m.mean,1,.005);near(m.rms,2,.005);near(m.frequency,1,.002);near(m.dutyCycle,.25,.002);
 for(let i=6001;i<=9500;i++)m.sample(i*.001,0);
 assert.equal(m.frequency,0);assert.equal(m.rms,0);assert.equal(m.mean,0);
});
