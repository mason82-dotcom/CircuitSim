// SPDX-License-Identifier: GPL-2.0-or-later
import {ScopeCapture,scopeCSV} from './scope.mjs';
import {summarize} from './instruments.mjs';
import {frequency} from './spectrum.mjs';
import {scopePlan} from './vsp-scope-plan.mjs';
import {analyzeAC,relativePhases} from './ac-analysis.mjs';
const colors=['#4ce0c4','#f3be58','#83acff','#ec8abd'];
export function setupScope({getSim,canStart,report,download}){
 const $=id=>document.getElementById(id);
 const selects=Array.from({length:4},(_,i)=>$('scope-ch'+(i+1)));
 const quantities=Array.from({length:4},(_,i)=>$('scope-q'+(i+1)));
 let current=null,last=null,choices=[],lastSim=null,timer;
 const fmt=v=>Number.isFinite(v)?v.toPrecision(5):'—';
 function stop(reason,keep=false){
   if(!current)return;
   const c=current;current=null;clearTimeout(timer);
   if(c.sim.ontimestep===c.step)c.sim.ontimestep=c.oldStep;
   if(c.sim.onanalyze===c.analyze)c.sim.onanalyze=c.oldAnalyze;
   $('scope-status').textContent=reason;
   if(keep&&c.capture.complete){last={samples:c.capture.samples,labels:c.labels,units:c.units,indices:c.indices};render();}
   refresh();
 }
 function render(){
   const {samples,labels,units,indices}=last,canvas=$('scope-plot'),ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
   ctx.clearRect(0,0,w,h);
   const groups=[...new Set(units)],duration=samples.at(-1).t-samples[0].t,ranges=[];
   for(let g=0;g<groups.length;g++){
     const unit=groups[g],channels=units.map((u,i)=>u===unit?i:-1).filter(i=>i>=0);
     const top=g*h/groups.length,bottom=(g+1)*h/groups.length,pad=14;
     let lo=0,hi=0;for(const p of samples)for(const c of channels){lo=Math.min(lo,p.v[c]);hi=Math.max(hi,p.v[c]);}
     if(hi===lo){lo=-1;hi=1;}
     const y=v=>bottom-pad-(bottom-top-2*pad)*(v-lo)/(hi-lo);
     ranges.push(fmt(lo)+' bis '+fmt(hi)+' '+unit);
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
   $('scope-meta').textContent=fmt(duration*1000)+' ms · '+samples.length+' Messpunkte · '+ranges.join(' | ')+' (getrennt nach Einheit)';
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
 function renderPhases(){
   const out=$('scope-phase');
   if(!last||last.labels.length<2){out.textContent='Mindestens zwei Kanäle für Phasenvergleich.';return;}
   const p=relativePhases(last.samples,Number($('scope-phase-ref').value));
   out.textContent=p.reason||('f '+fmt(p.hz)+' Hz · '+p.channels.map(c=>'CH'+(c.index+1)+': '+(c.phaseDeg===null?'— ('+c.reason+')':fmt(c.phaseDeg)+'°')).join(' · '));
   out.dataset.hz=p.hz===null?'':String(p.hz);
   out.dataset.phases=JSON.stringify(p.channels.map(c=>c.phaseDeg));
 }
 function clearPhases(){$('scope-phase-ref').replaceChildren();$('scope-phase-ref').disabled=true;$('scope-phase').textContent='';delete $('scope-phase').dataset.hz;delete $('scope-phase').dataset.phases;}
 $('scope-phase-ref').onchange=renderPhases;
 function refresh(){
   const sim=getSim();if(current&&current.sim!==sim){stop('Engine gewechselt');return;}
   if(current){$('scope-start').disabled=true;$('scope-stop').disabled=false;return;}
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
     const probes=enabled.map(x=>({...x.probe,quantity:quantities[x.slot].value}));
     if(new Set(probes.map(p=>p.i+':'+p.quantity)).size!==probes.length)throw Error('Messstelle und Messgröße doppelt ausgewählt');
     if(probes.some(p=>p.quantity==='current'&&p.e.getPostCount()!==2))throw Error('Strommessung nur an Zweipolen');
     const capture=new ScopeCapture({channels:probes.length,duration:Number($('scope-ms').value)/1000,mode:$('scope-mode').value,level:Number($('scope-level').value)});
     const c={sim,capture,labels:probes.map(p=>(p.i+1)+' · '+(p.e.getDisplayName?.()||p.e.getType())+(p.e.getLabelName?' · '+p.e.getLabelName():'')),units:probes.map(p=>p.quantity==='current'?'A':'V'),indices:probes.map(p=>p.i),oldStep:sim.ontimestep,oldAnalyze:sim.onanalyze};
     c.analyze=s=>{if(typeof c.oldAnalyze==='function')c.oldAnalyze(s);if(capture.previous||probes.some(p=>sim.getElements()[p.i]!==p.e))stop('Schaltung geändert; Messung verworfen');};
     c.step=s=>{if(typeof c.oldStep==='function')c.oldStep(s);if(current!==c)return;
       try{const was=capture.triggered;if(capture.add(sim.getTime(),probes.map(p=>p.quantity==='current'?p.e.getCurrent():p.e.getVoltageDiff())))stop('Oszilloskopaufnahme abgeschlossen',true);else if(!was&&capture.triggered)$('scope-status').textContent='Trigger erkannt · Aufnahme läuft';}catch(e){stop(e.message);}
     };
     current=c;last=null;$('scope-csv').disabled=true;$('scope-meta').textContent='';$('scope-legend').replaceChildren();$('scope-ac').replaceChildren();clearPhases();$('scope-plot').getContext('2d').clearRect(0,0,$('scope-plot').width,$('scope-plot').height);
     $('scope-status').textContent=capture.mode==='immediate'?'Aufnahme läuft':'Warte auf Trigger CH1';
     sim.ontimestep=c.step;sim.onanalyze=c.analyze;timer=setTimeout(()=>stop('Zeitlimit erreicht'),60000);refresh();sim.setSimRunning(true);
   }catch(e){stop('Aufnahme fehlgeschlagen');report(e);}
 };
 $('scope-stop').onclick=()=>stop('Oszilloskopaufnahme abgebrochen');
 $('scope-csv').onclick=()=>{if(last)download('oszilloskop.csv',scopeCSV(last.samples,last.labels.length,last.units),'text/csv');};
 [...selects,...quantities].forEach(s=>s.onchange=refresh);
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
   last=null;$('scope-csv').disabled=true;$('scope-meta').textContent='';$('scope-legend').replaceChildren();$('scope-ac').replaceChildren();clearPhases();
   $('scope-plot').getContext('2d').clearRect(0,0,$('scope-plot').width,$('scope-plot').height);
   $('scope-mode').value='immediate';$('scope-level').value='0';
   $('scope-status').textContent='VSP: '+plan.channels.length+' Kanäle zugeordnet · '+plan.skipped.length+' offen · Aufnahme aus';
   if(plan.channels.length)$('scope-section').open=true;
   refresh();return plan;
 }
 return {configure,refresh,isActive:()=>!!current,stop:()=>stop('Schaltung gewechselt; Messung abgebrochen')};
}
