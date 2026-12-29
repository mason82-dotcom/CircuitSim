// SPDX-License-Identifier: GPL-2.0-or-later
import {createRequire} from 'node:module';
import {spawnSync} from 'node:child_process';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {powerModels} from '../web/power-mosfet.mjs';
import {switchingSteps,recoverySteps,makePowerSwitchingBench,makePowerRecoveryBench,switchingReferenceDeck,recoveryReferenceDeck,diodeQ,rampFraction,makePowerCoupledRecoveryBench} from '../web/power-mosfet-dynamics.mjs';
import {makeCoupledMillerBench,coupledMillerReferenceDeck,millerCharge,millerPowerTerms} from '../web/power-mosfet-miller.mjs';
import {thermalFromMeasuredLoss,thermalFromLossTrace} from '../web/power-mosfet-thermal.mjs';
import {checkTrace,switchingMetrics,recoveryMetrics,waveformRms,traceAt,integrateTrace} from '../web/power-mosfet-dynamics-analysis.mjs';

const millerOnly=process.env.CIRCUITSIM_COUPLED_MILLER==='1';
const coupledOnly=millerOnly||process.env.CIRCUITSIM_COUPLED_DIFFUSION==='1';
const root=millerOnly?'test-results/power-mosfet-miller-coupled':coupledOnly?'test-results/power-mosfet-coupled':'test-results/power-mosfet-dynamics',base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
await mkdir(root,{recursive:true});
const rows=[],controls=[],models=powerModels(),near=(a,b,abs,rel=0)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=Math.max(abs,rel*Math.max(Math.abs(a),Math.abs(b)));
let browser,fatal=null;
const swKeys=['d','gi','di','si','g','drive','channel'],rrKeys=['d','a','drive'];
async function reference(name,deck,keys,end){
 const path=root+'/'+name+'.cir',trace=root+'/'+name+'.dat';
 await writeFile(path,deck);
 const p=spawnSync('ngspice',['-b',path],{encoding:'utf8',timeout:30000,maxBuffer:2*1024*1024});
 const log=(p.stdout??'')+'\n'+(p.stderr??'');await writeFile(root+'/'+name+'.log',log);
 if(p.status!==0||p.error||/^\s*(fatal error|error:)/im.test(log)||/timestep too small|simulation\(s\) aborted|doAnalyses:.*(?:fail|error)/i.test(log))throw Error('ngspice transient failed: '+name+'; inspect retained log');
 const lines=(await readFile(trace,'utf8')).trim().split(/\r?\n/);
 const header=lines.shift().trim().split(/\s+/);
 if(header.length!==keys.length+1||header[0].toLowerCase()!=='time')throw Error('Unexpected wrdata header '+header.join(' '));
 const data=lines.map(l=>{const x=l.trim().split(/\s+/).map(Number);if(x.length!==keys.length+1||!x.every(Number.isFinite))throw Error('Invalid wrdata row');return Object.fromEntries(['t',...keys].map((k,i)=>[k,x[i]]));});
 checkTrace(data,keys);if(end!==undefined&&data.at(-1).t<end-1e-15)throw Error('Incomplete ngspice transient: '+data.at(-1).t+' < '+end);return data;
}
async function acquire(context,b,kind){
 const page=await context.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{errors.push(d.message());d.dismiss().catch(()=>{});});
 try{
  await page.goto(base+'/');
  await page.waitForFunction(()=>typeof document.querySelector('#frame')?.contentWindow?.CircuitJS1?.csNonlinearCapacitors==='function'&&!document.querySelector('#run')?.disabled,null,{timeout:30000});
  const fixture={kind,circuit:b.circuit,gate:b.gate,tOn:b.tOn,tOff:b.tOff,tCommute:b.tCommute,end:b.end,dt:b.dt,edge:b.edge,coupled:!!b.coupled,miller:!!b.miller,forwardSupply:b.forwardSupply,supply:b.supply,forwardDrive:b.forwardDrive,reverseDrive:b.reverseDrive};
  await page.locator('#frame').evaluate(async(frame,b)=>{
   const w=frame.contentWindow,s=w.CircuitJS1,sw=b.kind==='switching';
   s.setSimRunning(false);await s.importCircuit(b.circuit,false);
   const es=s.getElements(),rs=es.filter(e=>e.getType()==='ResistorElm'),cs=es.filter(e=>e.getType()==='CapacitorElm'),ds=es.filter(e=>e.getType()==='DiodeElm'),ms=es.filter(e=>e.getType()==='MosfetElm');
   if(rs.length!==(b.miller?9:sw?7:2)||cs.length!==(b.miller?5:sw?3:1)||ds.length!==(b.miller?4:1)||ms.length!==(sw?1:0)||b.miller&&(es.filter(e=>e.getType()==='CCCSElm').length!==2||es.filter(e=>e.getType()==='VCVSElm').length!==1))throw Error('Native topology mismatch');
   const start=s.getTime(),st={rows:[],done:false,error:null,on:null,off:null,commute:null,xml:s.exportCircuit()};w.__powerDynamics=st;
   s.setExtVoltage(sw?'POWER_GATE':'REC_DRIVE',sw?0:b.forwardDrive);
   if(b.coupled)s.setExtVoltage('POWER_SUPPLY',b.forwardSupply);
   let last=-Infinity;
   s.ontimestep=()=>{try{
    if(st.done)return;const t=s.getTime()-start;if(t<=last)return;last=t;
    const v=n=>s.getNodeVoltage((sw?'SW_':'RR_')+n),q=s.csNonlinearCapacitors();
    if(q.length!==cs.length)throw Error('Missing native charge state');
    const r={t,d:v('D'),a:v('A'),drive:v('DRIVE'),ground:v('S'),res:rs.map(e=>e.getCurrent()),body:ds[0].getCurrent(),cap:cs.map(e=>e.getCurrent()),cv:q.map(x=>x.voltage),q:q.map(x=>x.charge),sr:q.map(x=>x.seriesResistance)};
    if(sw)Object.assign(r,{sup:v('SUP'),g:v('G'),gi:v('GI'),di:v('DI'),si:v('SI'),channel:ms[0].getCurrent()});
    if(b.miller){const ml=n=>s.getNodeVoltage('ML_'+n);Object.assign(r,{n4:ml('4'),n5:ml('5'),n6:ml('6'),n10:ml('10'),n11:ml('11'),auxDiode:ds.slice(1).map(e=>e.getCurrent()),i2:r.cap[3]-ds[1].getCurrent(),i1:-r.cap[4]});}
    if(!Object.values(r).flat().every(Number.isFinite)||st.rows.length>=20000)throw Error('Invalid native sample');
    st.rows.push(r);
    // Finite edge, evaluated at the next requested accepted sample.
    // The acquired source is independently verified against the ramp.
    const ramp=(at,event)=>event===null?0:Math.min(1,Math.max(0,(at-event)/b.edge));
    if(sw){if(st.on===null&&t>=b.tOn)st.on=t;if(st.off===null&&t>=b.tOff)st.off=t;
     s.setExtVoltage('POWER_GATE',b.gate*(ramp(t+b.dt,st.on)-ramp(t+b.dt,st.off)));
     if(b.coupled){if(st.commute===null&&t>=b.tCommute)st.commute=t;s.setExtVoltage('POWER_SUPPLY',b.forwardSupply+(b.supply-b.forwardSupply)*ramp(t+b.dt,st.commute));}
    }else{if(st.commute===null&&t>=b.tCommute)st.commute=t;
     s.setExtVoltage('REC_DRIVE',b.forwardDrive+(b.reverseDrive-b.forwardDrive)*ramp(t+b.dt,st.commute));}
    if(t>=b.end)st.done=true;
   }catch(e){st.error=String(e.message??e);st.done=true;}};
   s.setSimRunning(true);
  },fixture);
  await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__powerDynamics?.done,null,{timeout:90000});
  const data=await page.locator('#frame').evaluate(f=>{const w=f.contentWindow,s=w.CircuitJS1;s.setSimRunning(false);s.ontimestep=null;return w.__powerDynamics;});
  data.errors=errors;return data;
 }finally{await page.close();}
}
function audit(b,data,kind){
 const sw=kind==='switching',keys=sw?swKeys:rrKeys,a=data.rows.filter(r=>r.t>=.5e-6&&r.t<=b.end);
 checkTrace(a,keys);
 const names=b.miller?['GS','GD','D1','D2','CAP']:sw?['GS','GD','D1']:['D1'],laws=sw?names.map(k=>b.laws[k]):[b.law];
 const r=b.model.resistors,rv=sw?[b.load,b.driveOhm,r.RD,r.RS,r.RG,r.RDS,b.model.diode.RS]:[b.load,b.model.diode.RS];
 if(b.miller)rv.push(b.aux.RL,b.aux.RCAP);
 const differences=z=>b.miller?[z.sup-z.d,z.drive-z.g,z.d-z.di,z.si-z.ground,z.g-z.gi,z.d-z.ground,z.ground-z.a,z.n5-z.n10,z.n6-z.n10]:sw?[z.sup-z.d,z.drive-z.g,z.d-z.di,z.si-z.ground,z.g-z.gi,z.d-z.ground,z.ground-z.a]:[z.drive-z.d,z.ground-z.a];
 const cv=z=>b.miller?[z.gi-z.si,z.gi-z.di,z.d-z.a,z.n5-z.n4,z.n11-z.n10]:sw?[z.gi-z.si,z.gi-z.di,z.d-z.a]:[z.d-z.a];
 const analytic=(k,v)=>k==='GS'?b.charge.Cgs*v:k==='GD'?b.charge.Cgd*v:k==='D2'?millerCharge(b.aux,v):k==='CAP'?b.aux.CAP*v:diodeQ(b.charge,v,b.tt??0);
 const first=a[0],last=a.at(-1),q0=names.map((k,i)=>analytic(k,first.cv[i])),sums=names.map(()=>0),maxQ=names.map(()=>0),maxSpan=names.map(()=>0),maxNativeQ=names.map(()=>0);
 const lossIntervals=[];let maxMirror=0,maxSense=0;
 let millerPortJ=0,mirrorJ=0,senseJ=0,auxResistorJ=0,auxDiodeJ=0,auxEsrJ=0,coreCapWorkJ=0,auxCapWorkJ=0,auxAbsJ=0;
 let maxOhm=0,maxKcl=0,maxPins=0,minStep=Infinity,maxStep=0,terminalJ=0,terminalAbsJ=0,resistorJ=0,channelJ=0,diodeJ=0,esrJ=0,minDissW=0;
 for(let j=0;j<a.length;j++){
  const z=a[j],I=z.res,C=z.cap,delta=differences(z),v=cv(z);
  for(let i=0;i<rv.length;i++)maxOhm=Math.max(maxOhm,Math.abs(I[i]-delta[i]/rv[i]));
  const kcl=sw?[I[0]-I[2]-I[5]+z.body-C[2],I[1]-I[4],I[4]-C[0]-C[1],I[2]+C[1]-z.channel,z.channel+C[0]-I[3],I[6]+C[2]-z.body]:[I[0]+z.body-C[0],I[1]+C[0]-z.body];
  if(b.miller){const D=z.auxDiode;kcl[2]+=z.i1+z.i2;kcl[3]-=z.i1+z.i2;kcl.push(D[0]+D[1]-C[3]-I[7],D[2]-I[8]+z.i1);maxMirror=Math.max(maxMirror,Math.abs(z.n10-(z.di-z.gi)));maxSense=Math.max(maxSense,Math.abs(z.n4-z.ground),Math.abs(z.n11-z.n6));}
  maxKcl=Math.max(maxKcl,...kcl.map(Math.abs));
  for(let i=0;i<names.length;i++){
   maxPins=Math.max(maxPins,Math.abs(z.cv[i]-(v[i]-C[i]*z.sr[i])));
   const qa=analytic(names[i],z.cv[i]),ql=laws[i].charge(z.cv[i]);
   maxNativeQ[i]=Math.max(maxNativeQ[i],Math.abs(z.q[i]-ql));maxSpan[i]=Math.max(maxSpan[i],Math.abs(qa-q0[i]));
   if(j){sums[i]+=C[i]*(z.t-a[j-1].t);maxQ[i]=Math.max(maxQ[i],Math.abs(sums[i]-(qa-q0[i])));}
  }
  if(j){
   const dt=z.t-a[j-1].t;minStep=Math.min(minStep,dt);maxStep=Math.max(maxStep,dt);
   const pTerminal=z.d*I[0]+(sw?z.g*I[1]:0),pRes=I.reduce((s,x,i)=>s+(i>=(sw?2:1)&&(!b.miller||i<7)?x*x*rv[i]:0),0),pChannel=sw?(z.di-z.si)*z.channel:0,pDiode=(z.a-z.d)*z.body,pEsr=C.reduce((s,x,i)=>s+(!b.miller||i<3?x*x*z.sr[i]:0),0);
   terminalJ+=pTerminal*dt;terminalAbsJ+=Math.abs(pTerminal)*dt;resistorJ+=pRes*dt;channelJ+=pChannel*dt;diodeJ+=pDiode*dt;esrJ+=pEsr*dt;minDissW=Math.min(minDissW,pChannel,pDiode);
   if(b.miller){
    const p=millerPowerTerms(z,b.aux.RL,b.aux.RCAP);
    millerPortJ+=p.portW*dt;mirrorJ+=p.mirrorW*dt;senseJ+=p.senseW*dt;
    auxResistorJ+=p.resistorW*dt;auxDiodeJ+=p.diodeW*dt;auxEsrJ+=p.esrW*dt;
    auxAbsJ+=(Math.abs(p.mirrorW)+Math.abs(p.senseW))*dt;
    coreCapWorkJ+=C.slice(0,3).reduce((s,x,i)=>s+x*z.cv[i],0)*dt;
    auxCapWorkJ+=C.slice(3).reduce((s,x,i)=>s+x*z.cv[i+3],0)*dt;
    minDissW=Math.min(minDissW,p.resistorW,p.diodeW,p.esrW);
   }
   if(b.coupled)lossIntervals.push({duration:dt,power:pRes+pChannel+pDiode+pEsr});
  }
 }
 const stored=laws.map((l,i)=>l.energy(last.cv[i])-l.energy(first.cv[i]));
 const storedDeltaJ=stored.slice(0,b.miller?3:stored.length).reduce((s,x)=>s+x,0),dissipatedJ=resistorJ+channelJ+diodeJ+esrJ,numericalResidualJ=terminalJ-dissipatedJ-storedDeltaJ-millerPortJ;
 const auxStoredJ=b.miller?stored.slice(3).reduce((s,x)=>s+x,0):0,auxDissipatedJ=auxResistorJ+auxDiodeJ+auxEsrJ;
 const auxResidualJ=-mirrorJ-senseJ-auxDissipatedJ-auxStoredJ,totalResidualJ=numericalResidualJ+auxResidualJ;
 // Independent integrated dielectric work predicts the numerical
 // backward-Euler dissipation in each group. This catches accounting
 // errors even when the ideal mirror's power is much larger than the DUT.
 const corePredictedResidualJ=coreCapWorkJ-storedDeltaJ,auxPredictedResidualJ=auxCapWorkJ-auxStoredJ;
 const coreClosureJ=Math.abs(numericalResidualJ-corePredictedResidualJ),auxClosureJ=Math.abs(auxResidualJ-auxPredictedResidualJ);
 const auxiliaryEnergy={portJ:millerPortJ,mirrorJ,senseJ,resistorJ:auxResistorJ,diodeJ:auxDiodeJ,esrJ:auxEsrJ,dissipatedJ:auxDissipatedJ,storedDeltaJ:auxStoredJ,numericalResidualJ:auxResidualJ,totalResidualJ,corePredictedResidualJ,auxPredictedResidualJ,coreClosureJ,auxClosureJ,auxAbsJ,physicalThermalLossExcludesAuxiliary:true};
 const checks={noErrors:!data.error&&data.errors.length===0,models:data.xml.includes(b.diodeName)&&(!sw||data.xml.includes(b.modelName)),coverage:first.t<=.5e-6+b.dt*1.001&&last.t>=b.end-b.dt*1.001,minStep:minStep>0,maxStep:maxStep<=b.dt*1.001,ohm:maxOhm<=1e-6,kcl:maxKcl<=1e-5,pins:maxPins<=1e-7,
  source:a.every(z=>Math.abs(z.ground)<=1e-7&&(sw?near(z.sup,b.coupled?b.forwardSupply+(b.supply-b.forwardSupply)*rampFraction(z.t,data.commute,b.edge):b.supply,.001)&&near(z.drive,b.gate*(rampFraction(z.t,data.on,b.edge)-rampFraction(z.t,data.off,b.edge)),.001):near(z.drive,b.forwardDrive+(b.reverseDrive-b.forwardDrive)*rampFraction(z.t,data.commute,b.edge),.001))),
  series:a.every(z=>z.sr.every((x,i)=>near(x,sw?b.sr[i]:0,1e-12))),
  auxiliary:!b.miller||maxMirror<=1e-6&&maxSense<=1e-7&&b.aux.modelNames.every(n=>data.xml.includes(n)),
  charge:maxQ.every((x,i)=>x<=Math.max(1e-19,maxSpan[i]*.01)),nativeCharge:maxNativeQ.every((x,i)=>x<=Math.max(1e-20,maxSpan[i]*1e-6)),
  energy:minDissW>=-1e-8&&numericalResidualJ>=-Math.max(1e-11,terminalAbsJ*.01)&&numericalResidualJ<=Math.max(1e-9,terminalAbsJ*.15),
  auxiliaryEnergy:!b.miller||auxResidualJ>=-1e-11&&auxPredictedResidualJ>=-1e-11&&corePredictedResidualJ>=-1e-11&&coreClosureJ<=1e-12&&auxClosureJ<=1e-12&&Math.abs(totalResidualJ-corePredictedResidualJ-auxPredictedResidualJ)<=2e-12};
 return {checks,lossIntervals,evidence:{samples:a.length,measuredDurationS:last.t-first.t,maxMirror,maxSense,minStep,maxStep,maxOhm,maxKcl,maxPins,maxQ,maxSpan,maxNativeQ,terminalJ,terminalAbsJ,resistorJ,channelJ,diodeJ,esrJ,dissipatedJ,storedDeltaJ,numericalResidualJ,minDissW,...(b.miller?{auxiliaryEnergy}: {})}};
}
const integrateAux=(rows,a,z)=>integrateTrace(rows,a,z,['i1','i2'],r=>-r.i1-r.i2);
async function switching(context,b){
 const name=b.part+'-sw-'+(b.coupled?b.profile+'-':'')+b.dt,rec={part:b.part,kind:'switching',profile:b.profile,tt:b.tt,dt:b.dt,edge:b.edge,pass:false};
 try{
  const data=await acquire(context,b,'switching');
  await writeFile(root+'/'+name+'-native.json',JSON.stringify(data));
  if(!data.on||!data.off)throw Error('Missing switching event');
  const ref=await reference(name,(b.miller?coupledMillerReferenceDeck:switchingReferenceDeck)(b,{on:data.on,off:data.off,commute:data.commute,file:root+'/'+name+'.dat'}),b.miller?[...swKeys,'a','sup','n4','n5','n6','n10','n11','i2','i1']:b.coupled?[...swKeys,'a','sup']:swKeys,b.end);
  const a=data.rows,x=switchingMetrics(a,b,data.on,data.off),y=switchingMetrics(ref,b,data.on,data.off),rms=waveformRms(a,ref,['d','gi','channel'],data.on-.1e-6,b.end-.1e-6,b.dt);
  const auditResult=audit(b,data,'switching');
  rec.native=x;rec.reference=y;rec.rms=rms;rec.evidence=auditResult.evidence;
  rec.checks={...auditResult.checks,events:near(data.on,b.tOn,b.dt*1.001)&&near(data.off,b.tOff,b.dt*1.001),
   endpoints:x.highV>4.9&&x.lowV<.5&&x.finalV>4.9&&near(x.lowV,y.lowV,.02,.05),
   waveforms:rms.d<=.3&&rms.gi<=.25&&rms.channel<=.04,
   crossing:near(x.fallS,y.fallS,25e-9,.3)&&near(x.riseS,y.riseS,25e-9,.3),
   gateCharge:near(x.gateChargeOnC,y.gateChargeOnC,.5e-9,.15)&&near(x.gateChargeOffC,y.gateChargeOffC,.5e-9,.15),
   channelWindowEnergy:near(x.channelOnWindowJ,y.channelOnWindowJ,2e-9,.2)&&near(x.channelOffWindowJ,y.channelOffWindowJ,2e-9,.2),
   gateDuringDrainFall:near(x.gateDuringDrainFallV,y.gateDuringDrainFallV,.5,.1)};
  const before=traceAt(a,data.on-.1e-6,['t','gi','di']),after=traceAt(a,data.off-.1e-6,['t','gi','di']);
  rec.overlapChargeGDChangeC=b.charge.Cgd*((after.gi-after.di)-(before.gi-before.di));
  if(b.miller){
   const keys=['n4','n5','n6','n10','n11','i2','i1'];
   // Limit RMS grid to two disjoint windows; retain all raw samples.
   const beforeGate=waveformRms(a,ref,keys,.5e-6,b.tOn-.1e-6,b.dt);
   const duringGate=waveformRms(a,ref,keys,b.tOn-.1e-6,b.end-.1e-6,b.dt);
   const rmsAux=Object.fromEntries(keys.map(k=>[k,Math.max(beforeGate[k],duringGate[k])]));
   const q=r=>integrateAux(r,data.on,data.on+.8e-6);
   const qn=q(a),qr=q(ref);
   rec.miller={rmsAux,chargeNativeC:qn,chargeReferenceC:qr};
   rec.checks.millerWaveforms=keys.slice(0,5).every(k=>rmsAux[k]<=.3)&&rmsAux.i1<=.04&&rmsAux.i2<=.04;
   rec.checks.millerCharge=near(qn,qr,.5e-9,.15)&&Math.abs(qn)>1e-10;
  }
  if(b.coupled){
   if(!data.commute)throw Error('Missing drain commutation');
   const rb={...b,end:b.tOn-.2e-6},map=r=>({...r,drive:r.sup});
   const cn=recoveryMetrics(a.map(map),rb,data.commute),cr=recoveryMetrics(ref.map(map),rb,data.commute);
   const rm=waveformRms(a.map(map),ref.map(map),['d','a'],data.commute-.1e-6,rb.end-.1e-6,b.dt);
   rec.commutation={native:cn,reference:cr,rms:rm};
   Object.assign(rec.checks,{commutationEvent:near(data.commute,b.tCommute,b.dt*1.001),
    forward:cn.forwardA>.01&&near(cn.forwardA,cr.forwardA,.001,.02),
    blocking:Math.abs(cn.finalReverseA)<1e-5&&Math.abs(cr.finalReverseA)<1e-5,
    reversePeak:cn.peakA>.01&&near(cn.peakA,cr.peakA,.025,.1),
    terminalCharge:near(cn.terminalReverseC,cr.terminalReverseC,.5e-9,.1),
    reverseTerminalEnergy:near(cn.reverseEnergyJ,cr.reverseEnergyJ,1e-9,.15),
    commutationWaveforms:rm.d<=.25&&rm.a<=.01});
   const thermal=thermalFromMeasuredLoss(auditResult.evidence,{ambient:25,branches:[{R:2,tau:1e-3}]});
   rec.thermal={...thermal,rows:undefined};rec.checks.thermalEnergy=thermal.energyCheck;
   const traceThermal=thermalFromLossTrace(auditResult.lossIntervals,auditResult.evidence,{ambient:25,branches:[{R:2,tau:1e-3},{R:1,tau:10e-6}]});
   await writeFile(root+'/'+name+'-thermal.json',JSON.stringify({scope:traceThermal.scope,branches:[{R:2,tau:1e-3},{R:1,tau:10e-6}],...traceThermal}));
   rec.thermalTrace={...traceThermal,rows:undefined,...(b.miller?{scope:traceThermal.scope+'; physical core only, excludes artificial Miller-network loss and signed port work'}:{})};rec.checks.thermalTrace=traceThermal.energyCheck;
  }
  rec.pass=Object.values(rec.checks).every(Boolean);
 }catch(e){rec.error=String(e.message??e);}
 return rec;
}
async function recovery(context,b){
 const name=b.part+'-rr-'+b.profile+'-'+b.dt,rec={part:b.part,kind:'recovery',profile:b.profile,tt:b.tt,dt:b.dt,edge:b.edge,pass:false};
 try{
  const data=await acquire(context,b,'recovery');
  await writeFile(root+'/'+name+'-native.json',JSON.stringify(data));
  if(!data.commute)throw Error('Missing commutation event');
  const ref=await reference(name,recoveryReferenceDeck(b,{commute:data.commute,file:root+'/'+name+'.dat'}),rrKeys,b.end);
  const x=recoveryMetrics(data.rows,b,data.commute),y=recoveryMetrics(ref,b,data.commute),rms=waveformRms(data.rows,ref,['d','a'],data.commute-.1e-6,b.end-.1e-6,b.dt),auditResult=audit(b,data,'recovery');
  rec.native=x;rec.reference=y;rec.rms=rms;rec.evidence=auditResult.evidence;
  rec.checks={...auditResult.checks,event:near(data.commute,b.tCommute,b.dt*1.001),
   forward:x.forwardA>.01&&near(x.forwardA,y.forwardA,.001,.02),
   blocking:Math.abs(x.finalReverseA)<1e-5&&Math.abs(y.finalReverseA)<1e-5,
   reversePeak:x.peakA>.01&&near(x.peakA,y.peakA,.025,.1),
   terminalCharge:near(x.terminalReverseC,y.terminalReverseC,.5e-9,.1),
   positiveReverseTerminalEnergy:near(x.reverseEnergyJ,y.reverseEnergyJ,1e-9,.15),
   waveforms:rms.d<=.25&&rms.a<=.01};
  rec.pass=Object.values(rec.checks).every(Boolean);
 }catch(e){rec.error=String(e.message??e);}
 return rec;
}
let version='';
try{
 const ver=spawnSync('ngspice',['--version'],{encoding:'utf8'});if(ver.status!==0)throw Error('ngspice missing');version=(ver.stdout??'')+(ver.stderr??'');
 const control=await reference('reference-control','Independent divider\nV1 s 0 5\nR1 s d 1000\nR2 d 0 1000\n.control\nset wr_singlescale\nset wr_vecnames\ntran 1n 100n\nwrdata '+root+'/reference-control.dat v(d)\nquit\n.endc\n.end\n',['d']);
 if(control.some(r=>!near(r.d,2.5,1e-8)))throw Error('ngspice positive control failed');
 const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
 browser=await chromium.launch({headless:true});const context=await browser.newContext({serviceWorkers:'block'});
 await context.route('**/*',r=>new URL(r.request().url()).origin===origin||/^(data:|blob:|about:)/.test(r.request().url())?r.continue():r.abort());
 if(coupledOnly){
  for(const {part} of models){
   const make=millerOnly?makeCoupledMillerBench:makePowerCoupledRecoveryBench;
   const b=make(part),r=await switching(context,b);rows.push(r);console.log(JSON.stringify(r));
   if(b.tt>0){
    const z=await switching(context,make(part,'zero-tt'));rows.push(z);console.log(JSON.stringify(z));
    const nativeDeltaC=r.commutation?.native.terminalReverseC-z.commutation?.native.terminalReverseC,referenceDeltaC=r.commutation?.reference.terminalReverseC-z.commutation?.reference.terminalReverseC;
    controls.push({part,nativeDeltaC,referenceDeltaC,pass:r.pass&&z.pass&&nativeDeltaC>0&&referenceDeltaC>0&&near(nativeDeltaC,referenceDeltaC,.5e-9,.15)});
   }
  }
 }else for(const {part} of models){
  for(const dt of switchingSteps){const r=await switching(context,makePowerSwitchingBench(part,dt));rows.push(r);console.log(JSON.stringify(r));}
  for(const dt of recoverySteps){
   const b=makePowerRecoveryBench(part,'source',dt),r=await recovery(context,b);rows.push(r);console.log(JSON.stringify(r));
   if(b.tt>0){const z=await recovery(context,makePowerRecoveryBench(part,'zero-tt',dt));rows.push(z);console.log(JSON.stringify(z));
    const nativeDeltaC=r.native?.terminalReverseC-z.native?.terminalReverseC,referenceDeltaC=r.reference?.terminalReverseC-z.reference?.terminalReverseC;
    controls.push({part,dt,nativeDeltaC,referenceDeltaC,pass:r.pass&&z.pass&&nativeDeltaC>0&&referenceDeltaC>0&&near(nativeDeltaC,referenceDeltaC,.5e-9,.15)});}
  }
 }
}catch(e){fatal=String(e.message??e);console.error(e);}
finally{
 if(browser)await browser.close();
 const convergence=coupledOnly?[]:models.map(({part})=>{
  const fine=rows.find(r=>r.part===part&&r.kind==='switching'&&r.dt===switchingSteps[0]),coarse=rows.find(r=>r.part===part&&r.kind==='switching'&&r.dt===switchingSteps[1]);
  const error=r=>Math.abs(r.native.channelOnWindowJ-r.reference.channelOnWindowJ);
  if(!fine?.native||!fine?.reference||!coarse?.native||!coarse?.reference)return {part,available:false,improved:false};
  const fineErrorJ=error(fine),coarseErrorJ=error(coarse);
  return {part,available:Number.isFinite(fineErrorJ)&&Number.isFinite(coarseErrorJ),fineErrorJ,coarseErrorJ,improved:fineErrorJ<coarseErrorJ,fineResidualJ:fine.evidence?.numericalResidualJ,coarseResidualJ:coarse.evidence?.numericalResidualJ};
 });
 const target=convergence.find(r=>r.part==='IRFZ44N');
 const convergencePass=coupledOnly?null:convergence.length===5&&convergence.every(r=>r.available)&&target?.improved===true;
 const expected=coupledOnly?8:26,expectedControls=coupledOnly?3:6,passed=rows.filter(r=>r.pass).length,pass=!fatal&&rows.length===expected&&passed===expected&&controls.length===expectedControls&&controls.every(r=>r.pass)&&(coupledOnly||convergencePass);
 await writeFile(root+'/report.json',JSON.stringify({pass,scope:millerOnly?'Coupled nine-element Miller auxiliary network with channel, overlap and source-TT diode; synthetic thermal postprocessing':coupledOnly?'Coupled source-TT diode commutation and subsequent channel switching; illustrative mean-power thermal reference':'50 ns finite-edge profile: switching 0.5/1 ns, diode commutation 1/2 ns; prior abrupt and 2 ns switching profiles not fully accepted; not vendor dynamic equivalence',version,expected,observed:rows.length,passed,expectedControls,controls,convergence,convergencePass,fatal,rows},null,2));
 console.log(JSON.stringify({dynamicPass:pass,expected,observed:rows.length,passed,failed:rows.length-passed,controlPass:controls.filter(r=>r.pass).length,expectedControls,convergencePass,convergence,fatal}));
 if(!pass)process.exitCode=1;
}
