import {test} from 'node:test';import assert from 'node:assert/strict';
import {scanCircuit,sweepTargets,withValues,sweepValues,stats,transfer,settled,unwrap,corners,sweepCSV,bodeCSV} from '../web/sweep.mjs';
const near=(a,b,e=1e-9)=>assert.ok(Math.abs(a-b)<=e,a+' != '+b);
const xml=`<cir f="1" ts="0.000005" ic="10.2" cb="50" pb="50" vr="5" mts="5e-11">
  <v x="96 240 96 80" f="0" wf="1" fr="50" maxv="10"/>
  <r x="96 80 240 80" f="0" r="1000"/>
  <c x="240 80 240 240" f="0" c="0.0001" iv="0" sr="0" vd="0"/>
  <x x="1 2 3 4" f="0"><m r="7"/><r r="5"/></x>
  <g x="96 240 96 272" f="0"/>
  <o en="0" r="99"/>
</cir>
`,types=['VoltageElm','ResistorElm','CapacitorElm','CustomCompositeElm','GroundElm'];
test('scan finds root and direct children only',()=>{
 const s=scanCircuit(xml);assert.equal(s.root.attrs.ts.value,'0.000005');
 assert.deepEqual(s.elements.map(e=>e.tag),['v','r','c','x','g','o']);
 const a=s.elements[1].attrs.r;assert.equal(xml.slice(a.start,a.end),'1000');
 assert.throws(()=>scanCircuit('<a/>'));assert.throws(()=>scanCircuit('<cir><r>'));assert.throws(()=>scanCircuit(null));
});
test('targets follow element order and existing attributes',()=>{
 const t=sweepTargets(scanCircuit(xml),types);
 assert.deepEqual(t.map(x=>x.element+x.attr),['0maxv','0fr','1r','2c']);
 assert.equal(t[1].value,50);assert.equal(t[2].unit,'Ω');
 // A DC source has no frequency attribute, more engine elements than XML children is a mismatch.
 assert.deepEqual(sweepTargets(scanCircuit('<cir ts="1"><v wf="0" maxv="5"/></cir>'),['VoltageElm']).map(x=>x.attr),['maxv']);
 assert.deepEqual(sweepTargets(scanCircuit('<cir ts="1"><r r="5"/></cir>'),['ResistorElm','ResistorElm']),[]);
});
test('values are replaced in place, several at once',()=>{
 const s=scanCircuit(xml),out=withValues(xml,s,[{element:1,attr:'r',value:2200},{element:'root',attr:'ts',value:1e-6},{element:0,attr:'fr',value:1234.5}]);
 const n=scanCircuit(out);
 assert.equal(n.elements[1].attrs.r.value,'2200');assert.equal(n.root.attrs.ts.value,'0.000001');assert.equal(n.elements[0].attrs.fr.value,'1234.5');
 assert.equal(n.elements[3].attrs.x.value,'1 2 3 4');
 assert.equal(out.replace('2200','1000').replace('0.000001','0.000005').replace('1234.5','50'),xml);
 assert.throws(()=>withValues(xml,s,[{element:1,attr:'zz',value:1}]),/nicht vorhanden/);
 assert.throws(()=>withValues(xml,s,[{element:1,attr:'r',value:NaN}]));
});
test('linear and logarithmic steps hit both ends exactly',()=>{
 assert.deepEqual(sweepValues({from:0,to:10,points:5}),[0,2.5,5,7.5,10]);
 const l=sweepValues({from:10,to:100000,points:5,scale:'log'});assert.equal(l[0],10);assert.equal(l[4],100000);near(l[2],1000,1e-9);
 assert.deepEqual(sweepValues({from:5,to:1,points:3}),[5,3,1]);
 for(const bad of [{from:1,to:1,points:3},{from:0,to:1,points:3,scale:'log'},{from:0,to:1,points:1},{from:0,to:1,points:202},{from:0,to:1,points:2.5}])assert.throws(()=>sweepValues(bad));
});
const sine=(hz,n,periods,f)=>Array.from({length:n+1},(_,i)=>{const t=3+i*periods/hz/n;return {t,v:f(2*Math.PI*hz*t)};});
test('statistics are time weighted',()=>{
 const s=stats([{t:0,v:[0]},{t:1,v:[2]},{t:3,v:[2]}]);near(s.mean,5/3);near(s.rms,Math.sqrt((4/3+8)/3));assert.equal(s.min,0);assert.equal(s.pp,2);
 const a=stats(sine(50,2000,2,w=>[1+3*Math.sin(w)]));near(a.mean,1,1e-6);near(a.rms,Math.sqrt(1+4.5),1e-5);near(a.pp,6,1e-4);
 assert.throws(()=>stats([{t:0,v:[1]}]));assert.throws(()=>stats([{t:0,v:[1]},{t:0,v:[1]}]));
});
test('transfer recovers gain and phase of a first-order low pass, also with offset',()=>{
 for(const ratio of [.1,1,10,100]){
  const mag=1/Math.hypot(1,ratio),ph=-Math.atan(ratio);
  const r=transfer(sine(1000,400,2,w=>[2*Math.sin(w+.7),5+2*mag*Math.sin(w+.7+ph)]),1000);
  near(r.gain,mag,1e-9);near(r.phaseDeg,ph*180/Math.PI,1e-7);near(r.db,20*Math.log10(mag),1e-7);
 }
 assert.equal(transfer(sine(1000,400,2,()=>[0,1]),1000),null);
 assert.throws(()=>transfer([],1));
});
test('settling compares consecutive windows',()=>{
 const a={gain:1,phaseDeg:-45};
 assert.equal(settled(a,{gain:1.001,phaseDeg:-45.05}),true);assert.equal(settled(a,{gain:1.01,phaseDeg:-45}),false);
 assert.equal(settled(a,{gain:1,phaseDeg:-45.15}),false);assert.equal(settled({gain:1,phaseDeg:179.97},{gain:1,phaseDeg:-179.97}),true);
 assert.equal(settled(null,a),false);
 // A shrinking residual is a transient still decaying; a constant one is distortion.
 assert.equal(settled({...a,outputResidual:.05},{...a,outputResidual:.04}),false);assert.equal(settled({...a,outputResidual:.05},{...a,outputResidual:.049}),true);assert.equal(settled({...a,outputResidual:.009},{...a,outputResidual:.004}),true);assert.equal(settled({gain:0,phaseDeg:0},{gain:1e-15,phaseDeg:90}),true);
});
test('phase unwrap and -3 dB corners',()=>{
 assert.deepEqual(unwrap([-170,170,150,-175]),[-170,-190,-210,-175]);assert.deepEqual(unwrap([-80,-170,170,100]),[-80,-170,-190,-260]);
 const lp=[10,100,1000,10000].map(hz=>({hz,db:-10*Math.log10(1+(hz/500)**2)})),c=corners(lp);
 assert.equal(c.lower,null);assert.equal(c.peak.hz,10);assert.ok(c.upper>100&&c.upper<1000);
 const fine=sweepValues({from:10,to:10000,points:61,scale:'log'}).map(hz=>({hz,db:-10*Math.log10(1+(hz/500)**2)}));near(corners(fine).upper,500,3);
 const bp=fine.map(p=>({hz:p.hz,db:-10*Math.log10(1+(p.hz/300-300/p.hz)**2)})),b=corners(bp);
 assert.ok(b.lower<300&&b.upper>300);near(Math.sqrt(b.lower*b.upper),300,6);
 assert.deepEqual(corners([{hz:1,db:-Infinity}]),{peak:null,lower:null,upper:null});
});
test('CSV',()=>{
 assert.equal(sweepCSV([{x:1,mean:2,rms:3,min:0,max:4,pp:4}],{parameter:'r',unit:'V'}),'value_r,mean_V,rms_V,min_V,max_V,peak_to_peak_V\r\n1,2,3,0,4,4\r\n');
 assert.equal(bodeCSV([{hz:10,gain:.5,db:-6,phaseDeg:-60,settled:true},{hz:20,gain:.1,db:-20,phaseDeg:-80,settled:false}]),'frequency_hz,gain,gain_db,phase_deg,settled\r\n10,0.5,-6,-60,1\r\n20,0.1,-20,-80,0\r\n');
});
