// SPDX-License-Identifier: GPL-2.0-or-later
import {Capture,summarize,traceCSV} from './instruments.mjs';
import {readProjects,saveProject,deleteProject,exportProjects,restoreBackup as restoreStored,MAX_BACKUP} from './projects.mjs';
import {frequency,spectrum} from './spectrum.mjs';
import {setupScope} from './scope-ui.mjs';
import {setupSweep} from './sweep-ui.mjs';
export function setupTools({getSim,report,download,replaceCircuit,requestBackup,loadVariant}){
 const $=id=>document.getElementById(id);
 let current=null, last=null, lastSim=null, choices=[], captureTimer=null;
 const fmt=v=>Number.isFinite(v)?v.toPrecision(6):'—';
 // Single capture, oscilloscope and sweep share the engine's time-step hook: one at a time.
 // The scope asks during its own setup, before the sweep exists.
 let sweep=null;
 const scope=setupScope({getSim,canStart:()=>!current&&!sweep?.isActive(),report,download});
 sweep=setupSweep({getSim,canStart:()=>!current&&!scope.isActive(),loadVariant,report,download,changed:()=>{refresh();scope.refresh();}});
 function stop(reason,keep=false){
   if(!current)return;
   const c=current;current=null;clearTimeout(captureTimer);
   if(c.sim.ontimestep===c.step)c.sim.ontimestep=c.oldStep;
   if(c.sim.onanalyze===c.analyze)c.sim.onanalyze=c.oldAnalyze;
   $('capture-status').textContent=reason;
   if(keep&&c.data.complete){last=c.data.samples;render(last);}
   $('capture-start').disabled=!getSim();$('capture-stop').disabled=true;
 }
 function render(a){
   const s=summarize(a);if(!s)return;
   for(const k of ['meanV','meanI','rmsV','rmsI','power','minV','maxV','ppV','maxStep'])$('m-'+k).textContent=fmt(s[k]);
   $('trace-csv').disabled=false;
   const f=frequency(a),sp=spectrum(a);
   $('m-frequency').textContent=fmt(f?.hz);$('m-period').textContent=fmt(f?.period*1000);$('m-fft').textContent=fmt(sp?.peak?.hz);
   const sc=$('spectrum'),sx=sc.getContext('2d');sx.clearRect(0,0,sc.width,sc.height);
   if(sp?.peak){const peak=sp.peak.peakV;const limit=Math.min(sp.maxHz,Math.max(10*sp.resolution,5*sp.peak.hz));sx.fillStyle='#73a9f7';for(const b of sp.bins){if(b.hz>limit)break;const x=b.hz/limit*(sc.width-1),h=b.peakV/peak*(sc.height-12);sx.fillRect(x,sc.height-h,Math.max(1,sc.width*sp.resolution/limit*.7),h);} $('spectrum-meta').textContent='FFT 0–'+fmt(limit)+' Hz · Δf '+fmt(sp.resolution)+' Hz · Peak '+fmt(peak)+' V (geschätzt)';}
   else $('spectrum-meta').textContent='Kein auswertbares AC-Spektrum';
   const canvas=$('trace'),ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height;ctx.clearRect(0,0,w,h);
   const lo=Math.min(s.minV,0),hi=Math.max(s.maxV,0),range=hi-lo||1;
   const y=v=>h-12-(h-24)*(v-lo)/range;
   ctx.strokeStyle='#52687a';ctx.beginPath();ctx.moveTo(0,y(0));ctx.lineTo(w,y(0));ctx.stroke();
   // Min/max envelope preserves narrow peaks when many samples map to one pixel.
   const buckets=Array.from({length:w},()=>null);
   for(const p of a){const x=Math.min(w-1,Math.floor((p.t-a[0].t)/s.time*(w-1)));const b=buckets[x];if(b){b[0]=Math.min(b[0],p.v);b[1]=Math.max(b[1],p.v);}else buckets[x]=[p.v,p.v];}
   ctx.strokeStyle='#4ce0c4';ctx.beginPath();let prev=null;
   buckets.forEach((b,x)=>{if(!b)return;const mid=(b[0]+b[1])/2;if(prev){ctx.moveTo(prev[0],y(prev[1]));ctx.lineTo(x,y(mid));}ctx.moveTo(x,y(b[0]));ctx.lineTo(x,y(b[1]));prev=[x,mid];});ctx.stroke();
   $('trace-meta').textContent=fmt(s.time*1000)+' ms · '+a.length+' Messpunkte · '+fmt(lo)+' bis '+fmt(hi)+' V';
 }
 function refresh(){
   const sim=getSim();$('project-save').disabled=!sim;$('project-load').disabled=!sim||!$('project-list').value;$('project-delete').disabled=!$('project-list').value;if(current&&sim!==current.sim)stop('Engine gewechselt');
   if(current)return;
   $('capture-start').disabled=!sim;
   if(!sim)return;
   try{
     const list=sim.getElements(),next=list.map((e,i)=>({e,i})).filter(x=>x.e.getPostCount()===2);
     if(sim!==lastSim||next.length!==choices.length||next.some((v,i)=>v.e!==choices[i]?.e||v.i!==choices[i]?.i)){
       const prior=choices[Number($('probe').value)]?.e;choices=next;lastSim=sim;
       $('probe').replaceChildren(...choices.map((x,i)=>new Option((x.i+1)+' · '+(x.e.getDisplayName?.()||x.e.getType()),String(i))));
       const idx=choices.findIndex(x=>x.e===prior);if(idx>=0)$('probe').value=String(idx);
     }
     $('capture-start').disabled=!choices.length||scope.isActive()||sweep.isActive();
   }catch(e){report(e);}
 }
 $('capture-start').onclick=()=>{
   try{
     const sim=getSim(),probe=choices[Number($('probe').value)];
     if(!sim||!probe||current||scope.isActive()||sweep.isActive())return;
     const data=new Capture(Number($('capture-ms').value)/1000);
     const c={sim,data,oldStep:sim.ontimestep,oldAnalyze:sim.onanalyze};
     c.analyze=(s)=>{if(typeof c.oldAnalyze==='function')c.oldAnalyze(s);if(data.samples.length||sim.getElements()[probe.i]!==probe.e)stop('Schaltung verändert; Messung verworfen');};
     c.step=(s)=>{
       if(typeof c.oldStep==='function')c.oldStep(s);
       if(current!==c)return;
       try{if(data.add(sim.getTime(),probe.e.getVoltageDiff(),probe.e.getCurrent()))stop('Messung abgeschlossen',true);}catch(e){stop(e.message);}
     };
     current=c;last=null;$('trace-csv').disabled=true;
     for(const k of ['meanV','meanI','rmsV','rmsI','power','minV','maxV','ppV','maxStep','frequency','period','fft'])$('m-'+k).textContent='—';
     $('spectrum').getContext('2d').clearRect(0,0,$('spectrum').width,$('spectrum').height);$('spectrum-meta').textContent='';
     $('trace').getContext('2d').clearRect(0,0,$('trace').width,$('trace').height);$('trace-meta').textContent='';
     sim.ontimestep=c.step;sim.onanalyze=c.analyze;
     $('capture-start').disabled=true;$('capture-stop').disabled=false;$('capture-status').textContent='Messung läuft …';
     captureTimer=setTimeout(()=>stop('Zeitlimit erreicht; Messung verworfen'),60000);
     sim.setSimRunning(true);
   }catch(e){stop('Messung fehlgeschlagen');report(e);}
 };
 $('capture-stop').onclick=()=>stop('Messung abgebrochen');
 $('trace-csv').onclick=()=>{if(last)download('messkurve.csv',traceCSV(last),'text/csv');};
 function projects(){
   try{const a=readProjects(localStorage);$('project-list').replaceChildren(new Option('Projekt auswählen',''),...a.map(p=>new Option(p.name,p.name)));}
   catch(e){report(e);}
 }
 $('project-save').onclick=()=>{try{const sim=getSim();if(!sim)throw Error('Simulationskern noch nicht bereit');const name=$('project-name').value.trim();const exists=readProjects(localStorage).some(p=>p.name===name);if(exists&&!confirm('Projekt überschreiben?'))return;saveProject(localStorage,name,sim.exportCircuit(),exists);projects();$('project-list').value=name;$('project-status').textContent='Gespeichert';}catch(e){report(e);}};
 $('project-load').onclick=async()=>{try{const p=readProjects(localStorage).find(p=>p.name===$('project-list').value);if(!getSim())throw Error('Simulationskern noch nicht bereit');if(p&&confirm('Aktuelle Schaltung ersetzen?')){stop('Projektwechsel');await replaceCircuit(p.circuit);$('project-name').value=p.name;$('project-status').textContent='Geladen';}}catch(e){report(e);}};
 $('project-delete').onclick=()=>{try{const name=$('project-list').value;if(name&&confirm('Projekt dauerhaft löschen?')){deleteProject(localStorage,name);projects();$('project-status').textContent='Gelöscht';}}catch(e){report(e);}};
 function restoreBackup(text){const n=restoreStored(localStorage,text);projects();refresh();if(n.favorites)window.dispatchEvent(new Event('circuitsim:favorites'));$('project-status').textContent=n.projects+' Projekte'+(n.favorites?' und '+n.favorites+' Favoriten':'')+' importiert';}
 $('backup-save').onclick=()=>{try{download('circuitsim-projekte.json',exportProjects(localStorage),'text/plain');}catch(e){report(e);}};
 $('backup-load').onclick=requestBackup;
 $('backup-file').onchange=async()=>{const f=$('backup-file').files[0];$('backup-file').value='';if(!f)return;try{if(f.size>MAX_BACKUP)throw Error('Backup größer als 32 MiB');restoreBackup(await f.text());}catch(e){report(e);}};
 $('project-list').onchange=refresh;projects();setInterval(refresh,500);refresh();
 return {restoreBackup,refreshProbes:()=>{refresh();scope.refresh();sweep.refresh();},configureScope:scope.configure,isSweeping:()=>sweep.isActive(),stopCapture:()=>{stop('Schaltung gewechselt; Messung abgebrochen');scope.stop();sweep.circuitReplaced();}};
}
