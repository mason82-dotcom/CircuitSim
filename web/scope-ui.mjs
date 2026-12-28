// SPDX-License-Identifier: GPL-2.0-or-later
import {ScopeCapture,scopeCSV} from './scope.mjs';
import {summarize} from './instruments.mjs';
const colors=['#4ce0c4','#f3be58','#83acff','#ec8abd'];
export function setupScope({getSim,canStart,report,download}){
 const $=id=>document.getElementById(id);
 const selects=Array.from({length:4},(_,i)=>$('scope-ch'+(i+1)));
 let current=null,last=null,choices=[],lastSim=null,timer;
 const fmt=v=>Number.isFinite(v)?v.toPrecision(5):'—';
 function stop(reason,keep=false){
   if(!current)return;
   const c=current;current=null;clearTimeout(timer);
   if(c.sim.ontimestep===c.step)c.sim.ontimestep=c.oldStep;
   if(c.sim.onanalyze===c.analyze)c.sim.onanalyze=c.oldAnalyze;
   $('scope-status').textContent=reason;
   if(keep&&c.capture.complete){last={samples:c.capture.samples,labels:c.labels};render();}
   refresh();
 }
 function render(){
   const {samples,labels}=last,canvas=$('scope-plot'),ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
   ctx.clearRect(0,0,w,h);
   let lo=0,hi=0;for(const p of samples)for(const v of p.v){lo=Math.min(lo,v);hi=Math.max(hi,v);}
   if(hi===lo){lo=-1;hi=1;}
   const range=hi-lo,duration=samples.at(-1).t-samples[0].t,y=v=>h-12-(h-24)*(v-lo)/range;
   ctx.strokeStyle='#314151';ctx.beginPath();
   for(let n=0;n<=10;n++){ctx.moveTo(n*w/10,0);ctx.lineTo(n*w/10,h);}
   for(let n=0;n<=8;n++){ctx.moveTo(0,n*h/8);ctx.lineTo(w,n*h/8);}
   ctx.stroke();ctx.strokeStyle='#637888';ctx.beginPath();ctx.moveTo(0,y(0));ctx.lineTo(w,y(0));ctx.stroke();
   for(let c=0;c<labels.length;c++){
     const buckets=Array.from({length:w},()=>null);
     for(const p of samples){const x=Math.min(w-1,Math.floor((p.t-samples[0].t)/duration*(w-1))),v=p.v[c],b=buckets[x];if(b){b[0]=Math.min(b[0],v);b[1]=Math.max(b[1],v);}else buckets[x]=[v,v];}
     ctx.strokeStyle=colors[c];ctx.beginPath();let prev=null;
     buckets.forEach((b,x)=>{if(!b)return;const m=(b[0]+b[1])/2;if(prev){ctx.moveTo(prev[0],y(prev[1]));ctx.lineTo(x,y(m));}ctx.moveTo(x,y(b[0]));ctx.lineTo(x,y(b[1]));prev=[x,m];});ctx.stroke();
   }
   $('scope-meta').textContent=fmt(duration*1000)+' ms · '+samples.length+' Samples · '+fmt(lo)+' bis '+fmt(hi)+' V (gemeinsame Skala)';
   $('scope-legend').replaceChildren(...labels.map((label,i)=>{
     const p=document.createElement('p'),s=summarize(samples.map(x=>({t:x.t,v:x.v[i],i:0})));
     p.style.color=colors[i];p.textContent='CH'+(i+1)+' · '+label+' · RMS '+fmt(s.rmsV)+' V · Uss '+fmt(s.ppV)+' V';return p;
   }));
   $('scope-csv').disabled=false;
 }
 function refresh(){
   const sim=getSim();if(current&&current.sim!==sim){stop('Engine gewechselt');return;}
   if(current){$('scope-start').disabled=true;$('scope-stop').disabled=false;return;}
   $('scope-stop').disabled=true;
   try{
     const next=sim?sim.getElements().map((e,i)=>({e,i})).filter(x=>x.e.getPostCount()===2):[];
     if(sim!==lastSim||next.length!==choices.length||next.some((v,i)=>v.e!==choices[i]?.e||v.i!==choices[i]?.i)){
       const prior=selects.map(s=>choices[Number(s.value)]?.e);const enabled=selects.map(s=>s.value!=='');
       choices=next;lastSim=sim;
       selects.forEach((s,i)=>{s.replaceChildren(new Option('Aus',''),...choices.map((x,k)=>new Option((x.i+1)+' · '+x.e.getType(),String(k))));
         const index=enabled[i]?choices.findIndex(x=>x.e===prior[i]):-1;
         s.value=index>=0?String(index):i===0&&choices.length?'0':'';
       });
     }
     $('scope-start').disabled=!sim||!choices.length||!canStart()||!selects[0].value;
     // Index 0 is the string "0", hence truthy.
   }catch(e){$('scope-start').disabled=true;report(e);}
 }
 $('scope-start').onclick=()=>{
   try{
     const sim=getSim();if(!sim||current||!canStart())return;
     if(selects[0].value==='')throw Error('CH1 auswählen');
     const enabled=selects.map((s,i)=>({slot:i,probe:s.value===''?null:choices[Number(s.value)]})).filter(x=>x.probe);
     if(enabled.some((x,i)=>x.slot!==i))throw Error('Kanäle lückenlos ab CH1 auswählen');
     const probes=enabled.map(x=>x.probe);
     if(new Set(probes.map(p=>p.e)).size!==probes.length)throw Error('Jede Messstelle nur einmal auswählen');
     const capture=new ScopeCapture({channels:probes.length,duration:Number($('scope-ms').value)/1000,mode:$('scope-mode').value,level:Number($('scope-level').value)});
     const c={sim,capture,labels:probes.map(p=>(p.i+1)+' · '+p.e.getType()),oldStep:sim.ontimestep,oldAnalyze:sim.onanalyze};
     c.analyze=s=>{if(typeof c.oldAnalyze==='function')c.oldAnalyze(s);if(capture.previous||probes.some(p=>sim.getElements()[p.i]!==p.e))stop('Schaltung geändert; Messung verworfen');};
     c.step=s=>{if(typeof c.oldStep==='function')c.oldStep(s);if(current!==c)return;
       try{const was=capture.triggered;if(capture.add(sim.getTime(),probes.map(p=>p.e.getVoltageDiff())))stop('Oszilloskopaufnahme abgeschlossen',true);else if(!was&&capture.triggered)$('scope-status').textContent='Trigger erkannt · Aufnahme läuft';}catch(e){stop(e.message);}
     };
     current=c;last=null;$('scope-csv').disabled=true;$('scope-meta').textContent='';$('scope-legend').replaceChildren();$('scope-plot').getContext('2d').clearRect(0,0,$('scope-plot').width,$('scope-plot').height);
     $('scope-status').textContent=capture.mode==='immediate'?'Aufnahme läuft':'Warte auf Trigger CH1';
     sim.ontimestep=c.step;sim.onanalyze=c.analyze;timer=setTimeout(()=>stop('Zeitlimit erreicht'),60000);refresh();sim.setSimRunning(true);
   }catch(e){stop('Aufnahme fehlgeschlagen');report(e);}
 };
 $('scope-stop').onclick=()=>stop('Oszilloskopaufnahme abgebrochen');
 $('scope-csv').onclick=()=>{if(last)download('oszilloskop.csv',scopeCSV(last.samples,last.labels.length),'text/csv');};
 selects.forEach(s=>s.onchange=refresh);
 setInterval(refresh,500);refresh();
 return {isActive:()=>!!current,stop:()=>stop('Schaltung gewechselt; Messung abgebrochen')};
}
