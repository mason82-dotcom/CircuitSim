import {test} from 'node:test';
import assert from 'node:assert/strict';
import {transformerReference,fitFundamental,phasorRatio,inductorBEStep} from '../web/native-magnetic-reference.mjs';
const near=(a,b,t=1e-10)=>assert.ok(Math.abs(a-b)<t,`${a} vs ${b}`);
test('coupled transformer reference includes leakage and symmetric tap loading',()=>{
 const p={L:4,ratio:2,coupling:.99,frequency:100,load:1000};
 const h=transformerReference(p),half=transformerReference({...p,tapped:true});
 near(h.leakageH,16*(1-.99**2));assert.ok(h.amplitude<1.98&&h.phaseRad<0);
 near(half.leakageH,4*(1+.99-2*.99**2));assert.ok(half.amplitude<.99);
 assert.throws(()=>transformerReference({...p,coupling:1}));
});
test('phasor fit recovers signed complex ratio with offset and irregular sample times',()=>{
 const rows=Array.from({length:201},(_,i)=>{const t=i*.00011+i*i*1e-9,w=2*Math.PI*100*t,s=Math.sin(w),c=Math.cos(w);return [t,2*s+c+.1,1.3*(2*s+c)-.2*(2*c-s)+.4];});
 const a=fitFundamental(rows,100,1),b=fitFundamental(rows,100,2),h=phasorRatio(a,b);
 near(h.real,1.3);near(h.imag,-.2);near(b.offset,.4);assert.ok(b.maxResidual<1e-10);
 assert.throws(()=>fitFundamental(rows.map(r=>[0,r[1]]),100,1));
});
test('backward Euler inductor reaches RL discrete reference and accelerates at saturation',()=>{
 const p={current:0,voltage:5,dt:.0001,L:.1,R:10};
 let linear=0,sat=0;for(let i=0;i<100;i++){linear=inductorBEStep({...p,current:linear});sat=inductorBEStep({...p,current:sat,Isat:.1});}
 near(linear,.5*(1-Math.pow(1.01,-100)));assert.ok(sat>linear&&sat<.5);
 assert.throws(()=>inductorBEStep({...p,L:0}));
});
