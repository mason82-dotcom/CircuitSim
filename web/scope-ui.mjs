// SPDX-License-Identifier: GPL-2.0-or-later
import {ScopeCapture,scopeCSV,cursorReadout} from './scope.mjs';
import {summarize} from './instruments.mjs';
import {frequency} from './spectrum.mjs';
import {scopePlan} from './vsp-scope-plan.mjs';
import {analyzeAC,relativePhases} from './ac-analysis.mjs';
import {readSettings,writeSettings,fieldValues,applyFields,browserStorage} from './settings.mjs';
// Remembered across restarts. Channels are not: they belong to the circuit.
const KEY='circuitsim.scope.v1',SPEC={'scope-ms':{type:'number',min:1,max:1000},'scope-mode':{type:'enum',values:['immediate','rising','falling']},'scope-level':{type:'number'},'scope-pre':{type:'number',min:0,max:90},
 'scope-cursor-on':{type:'boolean'},'scope-cursor-a':{type:'number',min:0,max:1000},'scope-cursor-b':{type:'number',min:0,max:1000}};
const colors=['#4ce0c4','#f3be58','#83acff','#ec8abd'];
export function setupScope({getSim,canStart,report,download,storage=browserStorage()}){
 const $=id=>document.getElementById(id);
 const selects=Array.from({length:4},(_,i)=>$('scope-ch'+(i+1)));
 const quantities=Array.from({length:4},(_,i)=>$('scope-q'+(i+1)));
 let current=null,last=null,choices=[],lastSim=null,timer,base=null,pending=false,rendered=0;
 const cursors=[.25,.75];
 const save=()=>{if(storage)writeSettings(storage,KEY,SPEC,fieldValues(SPEC,$));};
 if(storage){applyFields(readSettings(storage,KEY,SPEC),SPEC,$);['a','b'].forEach((k,i)=>cursors[i]=Number($('scope-cursor-'+k).value)/1000);}
 const fmt=v=>Number.isFinite(v)?v.toPrecision(5):'—';
 function stop(reason,keep=false){
   if(!current)return;
   const c=current;current=null;clearTimeout(timer);
   if(c.sim.ontimestep===c.step)c.sim.ontimestep=c.oldStep;
   if(c.sim.onanalyze===c.analyze)c.sim.onanalyze=c.oldAnalyze;
   $('scope-status').textContent=reason;
   if(keep&&c.capture.complete){last=frame(c);pending=true;}
   if(pending&&last)render();
   refresh();
 }
 const frame=c=>({samples:c.capture.samples,labels:c.labels,units:c.units,indices:c.indices,origin:c.capture.trigger});
 // Continuous run: show the finished frame and arm the next one with the same settings.
 function next(c){
   last=frame(c);c.frames++;c.capture=new ScopeCapture(c.config);
   clearTimeout(timer);timer=setTimeout(()=>stop('Zeitlimit erreicht'),60000);
   $('scope-status').textContent='Dauerlauf · Bild '+c.frames;
   // The simulation outruns the display; ten pictures per second are enough.
   if(performance.now()-rendered>=100)render();else pending=true;
 }
 function render(){
   const {samples,labels,units,indices,origin}=last,canvas=$('scope-plot'),ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
   pending=false;rendered=performance.now();
   ctx.clearRect(0,0,w,h);
   const groups=[...new Set(units)],duration=samples.at(-1).t-samples[0].t,ranges=[],spans=[];last.spans=spans;
   for(let g=0;g<groups.length;g++){
     const unit=groups[g],channels=units.map((u,i)=>u===unit?i:-1).filter(i=>i>=0);
     const top=g*h/groups.length,bottom=(g+1)*h/groups.length,pad=14;
     let lo=0,hi=0;for(const p of samples)for(const c of channels){lo=Math.min(lo,p.v[c]);hi=Math.max(hi,p.v[c]);}
     if(hi===lo){lo=-1;hi=1;}
     const y=v=>bottom-pad-(bottom-top-2*pad)*(v-lo)/(hi-lo);
     ranges.push(fmt(lo)+' bis '+fmt(hi)+' '+unit);channels.forEach(c=>spans[c]=hi-lo);
     ctx.strokeStyle='#314151';ctx.beginPath();
     for(let n=0;n<=10;n++){ctx.moveTo(n*w/10,top);ctx.lineTo(n*w/10,bottom);}
     for(let n=0;n<=4;n++){ctx.moveTo(0,top+n*(bottom-top)/4);ctx.lineTo(w,top+n*(bottom-top)/4);}ctx.stroke();
     ctx.strokeStyle='#637888';ctx.beginPath();ctx.moveTo(0,y(0));ctx.lineTo(w,y(0));ctx.stroke();
     ctx.fillStyle='#b9c9d7';ctx.font='12px sans-serif';ctx.fillText(unit+' · '+fmt(hi),4,top+12);
     for(const c of channels){
       const buckets=Array.from({length:w},()=>null);
       for(const p of samples){const x=Math.min(w-1,Math.floor((p.t-samples[0].t)/duration*(w-1))),v=p.v[c],b=buckets[x];if(b){b[0]=Math.min(b[0],v);b[1]=Math.max(b[1],v);}else buckets[x]=[v,v];}
       ctx.strokeStyle=colors[c];ctx.beginPath();let prev=null;
       buckets.forEach((b,x)=>{if(!b)return;const m=(b[0]+b[1])/2;if(prev){ctx.moveTo(prev[0],y(prev[1]));ctx.lineTo(x,y(m));}ctx.moveTo(x,y(b[0]));ctx.lineTo(x,y(b[1]));prev=[x,m];});ctx.stroke();
     }
   }
   base=ctx.getImageData(0,0,w,h);overlay();
   const pre=origin-samples[0].t;
   $('scope-meta').textContent=fmt(duration*1000)+' ms · '+(pre>0?'davon '+fmt(pre*1000)+' ms vor dem Trigger · ':'')+samples.length+' Messpunkte · '+ranges.join(' | ')+' (getrennt nach Einheit)';
   $('scope-legend').replaceChildren(...labels.map((label,i)=>{
     const p=document.createElement('p'),a=samples.map(x=>({t:x.t,v:x.v[i],i:0})),s=summarize(a),f=frequency(a);
     if(f)p.dataset.frequency=String(f.hz);
     p.style.color=colors[i];p.textContent='CH'+(i+1)+' · '+label+' · RMS '+fmt(s.rmsV)+' '+units[i]+' · Spitze-Spitze '+fmt(s.ppV)+' '+units[i]+(f?' · f '+fmt(f.hz)+' Hz':' · f —');return p;
   }));
   const pairs=[];
   for(let v=0;v<units.length;v++)for(let i=0;i<units.length;i++)
     if(units[v]==='V'&&units[i]==='A'&&indices[v]===indices[i])pairs.push({v,i});
   $('scope-ac').replaceChildren(...pairs.map(({v,i})=>{
     const x=analyzeAC(samples,v,i),a=x.total,f=x.fundamental,p=document.createElement('p');
     p.className='scope-ac-result';
     p.textContent='CH'+(v+1)+' / CH'+(i+1)+' · P '+fmt(a.activePower)+' W · S '+fmt(a.apparentPower)+' VA · PF '+fmt(a.powerFactor)
       +(f?' · f '+fmt(f.hz)+' Hz · φ '+fmt(f.phaseDeg)+'° · |Z| '+fmt(f.impedance)+' Ω · R '+fmt(f.resistance)+' Ω · X '+fmt(f.reactance)+' Ω · P₁ '+fmt(f.activePower)+' W · Q₁ '+fmt(f.reactivePower)+' var · S₁ '+fmt(f.apparentPower)+' VA':' · AC-Auswertung: '+x.reason);
     if(f){p.dataset.phase=String(f.phaseDeg);p.dataset.impedance=String(f.impedance);p.dataset.frequency=String(f.hz);p.dataset.reactive=String(f.reactivePower);}
     p.dataset.power=String(a.activePower);p.dataset.apparent=String(a.apparentPower);return p;
   }));
   if(!pairs.length)$('scope-ac').textContent='Für Leistungs-/Impedanzmessung U und I am selben Zweipol auswählen.';
   $('scope-phase-ref').replaceChildren(...labels.map((l,i)=>new Option('CH'+(i+1)+' · '+l,String(i))));
   $('scope-phase-ref').disabled=labels.length<2;renderPhases();
   $('scope-csv').disabled=false;
 }
 // Trigger mark and time cursors are drawn over the stored traces, so dragging stays cheap.
 function overlay(){
   const out=$('scope-cursor'),on=$('scope-cursor-on').checked,canvas=$('scope-plot');
   canvas.style.touchAction=on&&last?'none':'';
   ['a','b'].forEach((k,i)=>{$('scope-cursor-'+k).disabled=!on||!last;$('scope-cursor-'+k).value=String(Math.round(cursors[i]*1000));});
   if(!last||!base){out.replaceChildren();return;}
   const ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height,{samples,labels,units,origin,spans}=last;
   // Numerical noise far below the picture's range reads as zero.
   const val=(v,i)=>fmt(Math.abs(v)<spans[i]*1e-9?0:v);
   const t0=samples[0].t,duration=samples.at(-1).t-t0;
   ctx.putImageData(base,0,0);ctx.save();ctx.font='12px sans-serif';
   if(origin>t0){
     const x=(origin-t0)/duration*(w-1);
     ctx.strokeStyle='#b9c9d7';ctx.fillStyle='#b9c9d7';ctx.setLineDash([2,4]);ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,h);ctx.stroke();ctx.fillText('T',x+3,h-4);
   }
   if(!on){ctx.restore();out.replaceChildren();delete out.dataset.dt;return;}
   cursors.forEach((f,i)=>{
     const x=f*(w-1);ctx.strokeStyle='#fff';ctx.fillStyle='#fff';ctx.setLineDash(i?[6,4]:[]);
     ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,h);ctx.stroke();ctx.fillText('AB'[i],x>w-14?x-12:x+3,26);
   });
   ctx.restore();
   // Clamp to the capture: the last pixel must not fall outside by rounding.
   const at=f=>Math.min(samples.at(-1).t,t0+f*duration),tA=at(cursors[0]),tB=at(cursors[1]),r=cursorReadout(samples,tA,tB);
   if(!r){out.textContent='Cursor außerhalb der Aufnahme';return;}
   const head=document.createElement('p');
   head.textContent='A '+fmt((tA-origin)*1000)+' ms · B '+fmt((tB-origin)*1000)+' ms · Δt '+fmt(r.dt*1000)+' ms · 1/Δt '+(r.hz===null?'—':fmt(r.hz)+' Hz');
   out.replaceChildren(head,...labels.map((l,i)=>{
     const p=document.createElement('p');p.style.color=colors[i];
     p.textContent='CH'+(i+1)+' · A '+val(r.a[i],i)+' '+units[i]+' · B '+val(r.b[i],i)+' '+units[i]+' · Δ '+val(r.delta[i],i)+' '+units[i];return p;
   }));
   out.dataset.dt=String(r.dt);out.dataset.hz=r.hz===null?'':String(r.hz);
   out.dataset.a=JSON.stringify(r.a);out.dataset.b=JSON.stringify(r.b);out.dataset.ta=String(tA-origin);out.dataset.tb=String(tB-origin);
 }
 $('scope-cursor-on').onchange=()=>{overlay();save();};
 ['a','b'].forEach((k,i)=>{$('scope-cursor-'+k).oninput=e=>{cursors[i]=Number(e.target.value)/1000;overlay();};$('scope-cursor-'+k).onchange=save;});
 for(const id of ['scope-ms','scope-mode','scope-level','scope-pre'])$(id).addEventListener('change',save);
 {
   // Tap or drag on the picture moves the nearer cursor.
   const canvas=$('scope-plot');let drag=-1;
   const pos=e=>{const r=canvas.getBoundingClientRect();return Math.min(1,Math.max(0,(e.clientX-r.left)/r.width));};
   canvas.onpointerdown=e=>{
     if(!$('scope-cursor-on').checked||!last)return;
     const f=pos(e);drag=Math.abs(f-cursors[0])<=Math.abs(f-cursors[1])?0:1;cursors[drag]=f;
     canvas.setPointerCapture?.(e.pointerId);e.preventDefault();overlay();
   };
   canvas.onpointermove=e=>{if(drag<0)return;cursors[drag]=pos(e);overlay();};
   canvas.onpointerup=canvas.onpointercancel=()=>{if(drag>=0)save();drag=-1;};
 }
 function renderPhases(){
   const out=$('scope-phase');
   if(!last||last.labels.length<2){out.textContent='Mindestens zwei Kanäle für Phasenvergleich.';return;}
   const p=relativePhases(last.samples,Number($('scope-phase-ref').value));
   out.textContent=p.reason||('f '+fmt(p.hz)+' Hz · '+p.channels.map(c=>'CH'+(c.index+1)+': '+(c.phaseDeg===null?'— ('+c.reason+')':fmt(c.phaseDeg)+'°')).join(' · '));
   out.dataset.hz=p.hz===null?'':String(p.hz);
   out.dataset.phases=JSON.stringify(p.channels.map(c=>c.phaseDeg));
 }
 function clearPicture(){
   last=null;base=null;pending=false;$('scope-csv').disabled=true;$('scope-meta').textContent='';$('scope-legend').replaceChildren();$('scope-ac').replaceChildren();clearPhases();
   $('scope-plot').getContext('2d').clearRect(0,0,$('scope-plot').width,$('scope-plot').height);overlay();
 }
 function clearPhases(){$('scope-phase-ref').replaceChildren();$('scope-phase-ref').disabled=true;$('scope-phase').textContent='';delete $('scope-phase').dataset.hz;delete $('scope-phase').dataset.phases;}
 $('scope-phase-ref').onchange=renderPhases;
 function refresh(){
   const sim=getSim();if(current&&current.sim!==sim){stop('Engine gewechselt');return;}
   if(current){$('scope-start').disabled=$('scope-run').disabled=true;$('scope-stop').disabled=false;return;}
   $('scope-stop').disabled=true;
   try{
     const next=sim?sim.getElements().map((e,i)=>({e,i})).filter(x=>x.e.getPostCount()===2||(x.e.getPostCount()===1&&['LabeledNodeElm','RailElm'].includes(x.e.getType()))):[];
     if(sim!==lastSim||next.length!==choices.length||next.some((v,i)=>v.e!==choices[i]?.e||v.i!==choices[i]?.i)){
       const prior=selects.map(s=>choices[Number(s.value)]?.e);const enabled=selects.map(s=>s.value!=='');
       choices=next;lastSim=sim;
       selects.forEach((s,i)=>{s.replaceChildren(new Option('Aus',''),...choices.map((x,k)=>new Option((x.i+1)+' · '+(x.e.getDisplayName?.()||x.e.getType())+(x.e.getLabelName?' · '+x.e.getLabelName():''),String(k))));
         const index=enabled[i]?choices.findIndex(x=>x.e===prior[i]):-1;
         s.value=index>=0?String(index):i===0&&choices.length?'0':'';
       });
     }
     selects.forEach((s,i)=>{const probe=s.value===''?null:choices[Number(s.value)],q=quantities[i];const two=probe?.e.getPostCount()===2;
       q.disabled=!probe||!two;if(!two)q.value='voltage';});
     $('scope-level-label').textContent='Pegel / '+(quantities[0].value==='current'?'A':'V');
     $('scope-pre').disabled=$('scope-mode').value==='immediate';
     $('scope-start').disabled=$('scope-run').disabled=!sim||!choices.length||!canStart()||!selects[0].value;
     // Index 0 is the string "0", hence truthy.
   }catch(e){$('scope-start').disabled=$('scope-run').disabled=true;report(e);}
 }
 const begin=continuous=>{
   try{
     const sim=getSim();if(!sim||current||!canStart())return;
     if(selects[0].value==='')throw Error('CH1 auswählen');
     const enabled=selects.map((s,i)=>({slot:i,probe:s.value===''?null:choices[Number(s.value)]})).filter(x=>x.probe);
     if(enabled.some((x,i)=>x.slot!==i))throw Error('Kanäle lückenlos ab CH1 auswählen');
     const probes=enabled.map(x=>({...x.probe,quantity:quantities[x.slot].value}));
     if(new Set(probes.map(p=>p.i+':'+p.quantity)).size!==probes.length)throw Error('Messstelle und Messgröße doppelt ausgewählt');
     if(probes.some(p=>p.quantity==='current'&&p.e.getPostCount()!==2))throw Error('Strommessung nur an Zweipolen');
     const config={channels:probes.length,duration:Number($('scope-ms').value)/1000,mode:$('scope-mode').value,level:Number($('scope-level').value),pretrigger:Number($('scope-pre').value)/100};
     const c={sim,config,continuous,frames:0,capture:new ScopeCapture(config),labels:probes.map(p=>(p.i+1)+' · '+(p.e.getDisplayName?.()||p.e.getType())+(p.e.getLabelName?' · '+p.e.getLabelName():'')),units:probes.map(p=>p.quantity==='current'?'A':'V'),indices:probes.map(p=>p.i),oldStep:sim.ontimestep,oldAnalyze:sim.onanalyze};
     c.analyze=s=>{if(typeof c.oldAnalyze==='function')c.oldAnalyze(s);if(c.frames||c.capture.previous||probes.some(p=>sim.getElements()[p.i]!==p.e))stop(c.frames?'Schaltung geändert; Dauerlauf beendet · letztes Bild bleibt stehen':'Schaltung geändert; Messung verworfen');};
     c.step=s=>{if(typeof c.oldStep==='function')c.oldStep(s);if(current!==c)return;
       try{const capture=c.capture,was=capture.triggered;if(capture.add(sim.getTime(),probes.map(p=>p.quantity==='current'?p.e.getCurrent():p.e.getVoltageDiff()))){if(continuous)next(c);else stop('Oszilloskopaufnahme abgeschlossen',true);}else if(!continuous&&!was&&capture.triggered)$('scope-status').textContent='Trigger erkannt · Aufnahme läuft';}catch(e){stop(c.frames?e.message+' · letztes Bild bleibt stehen':e.message);}
     };
     current=c;clearPicture();
     $('scope-status').textContent=(continuous?'Dauerlauf · ':'')+(config.mode==='immediate'?'Aufnahme läuft':'Warte auf Trigger CH1');
     sim.ontimestep=c.step;sim.onanalyze=c.analyze;timer=setTimeout(()=>stop('Zeitlimit erreicht'),60000);refresh();sim.setSimRunning(true);
   }catch(e){stop('Aufnahme fehlgeschlagen');report(e);}
 };
 $('scope-start').onclick=()=>begin(false);
 $('scope-run').onclick=()=>begin(true);
 $('scope-stop').onclick=()=>stop(current?.continuous?'Dauerlauf angehalten · '+current.frames+(current.frames===1?' Bild':' Bilder'):'Oszilloskopaufnahme abgebrochen');
 $('scope-csv').onclick=()=>{if(last)download('oszilloskop.csv',scopeCSV(last.samples,last.labels.length,last.units,last.origin),'text/csv');};
 [...selects,...quantities,$('scope-mode')].forEach(s=>s.onchange=refresh);
 setInterval(refresh,500);refresh();
 function configure(result){
   const sim=getSim();if(!sim||current)throw Error('Oszilloskop nicht bereit');
   refresh();
   const plan=scopePlan(result,sim.getElements());
   selects.forEach((s,i)=>{s.value='';quantities[i].value='voltage';});
   for(let i=0;i<plan.channels.length;i++){
     const c=plan.channels[i],k=choices.findIndex(p=>p.i===c.index);
     if(k<0)continue;
     selects[i].value=String(k);quantities[i].value=c.quantity;
   }
   clearPicture();
   $('scope-mode').value='immediate';$('scope-level').value='0';$('scope-pre').value='0';
   $('scope-status').textContent='VSP: '+plan.channels.length+' Kanäle zugeordnet · '+plan.skipped.length+' offen · Aufnahme aus';
   if(plan.channels.length)$('scope-section').open=true;
   refresh();return plan;
 }
 return {configure,refresh,isActive:()=>!!current,stop:()=>stop('Schaltung gewechselt; Messung abgebrochen')};
}
