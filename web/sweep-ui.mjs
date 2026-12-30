// SPDX-License-Identifier: GPL-2.0-or-later
// Parameter sweep and Bode plot. Every point is a fresh transient run of a variant
// of the circuit; the original is restored afterwards.
import {scanCircuit,sweepTargets,withValues,sweepValues,stats,transfer,settled,unwrap,corners,sweepCSV,bodeCSV} from './sweep.mjs';
const STEPS=200,WINDOW=2,MAX_WINDOWS=100,SPEED=400,POINT_LIMIT=60000;
import {readSettings,writeSettings,fieldValues,applyFields,browserStorage} from './settings.mjs';
// Remembered across restarts. The range belongs to one kind of parameter (rangeFor) and is
// only reused for the same kind; target and measuring point belong to the circuit.
const KEY='circuitsim.sweep.v1',SPEC={'sweep-kind':{type:'enum',values:['param','bode']},'sweep-from':{type:'number'},'sweep-to':{type:'number'},'sweep-points':{type:'number',min:2,max:201,integer:true},
 'sweep-scale':{type:'enum',values:['lin','log']},'sweep-quantity':{type:'enum',values:['voltage','current']},'sweep-settle':{type:'number',min:0,max:10000},'sweep-window':{type:'number',min:.1,max:10000},
 'sweep-stat':{type:'enum',values:['mean','rms','pp','min','max']},rangeFor:{type:'string',max:24}};
const STAT={mean:'Mittelwert',rms:'Effektivwert',pp:'Spitze-Spitze',min:'Minimum',max:'Maximum'};
export function si(v,unit=''){
 if(!Number.isFinite(v))return '—';
 if(v===0)return '0'+(unit?' '+unit:'');
 // Round first: 0.99999 mA is 1 mA, not 1000 µA.
 const p=[[1e9,'G'],[1e6,'M'],[1e3,'k'],[1,''],[1e-3,'m'],[1e-6,'µ'],[1e-9,'n'],[1e-12,'p']],a=Number(Math.abs(v).toPrecision(4)),k=p.find(x=>a>=x[0])||p.at(-1);
 return String(Number((v/k[0]).toPrecision(4)))+(unit||k[1]?' '+k[1]+unit:'');
}
export function setupSweep({getSim,canStart,loadVariant,report,download,changed,storage=browserStorage()}){
 const $=id=>document.getElementById(id);
 let job=null,last=null,targets=[],choices=[],seen=null,seenSim=null,internal=false,pendingRange=null;
 const kind=()=>$('sweep-kind').value;
 const shown=()=>targets.filter(t=>kind()==='bode'?t.bode:true);
 const rangeKey=()=>{const t=shown()[Number($('sweep-target').value)];return t?kind()+':'+t.attr:null;};
 if(storage){const s=readSettings(storage,KEY,SPEC);applyFields(s,SPEC,$);pendingRange=s.rangeFor??null;}
 // Until the first circuit is known the stored range stays tagged as it was.
 const save=()=>{if(!storage)return;const v=fieldValues(SPEC,$),k=pendingRange??rangeKey();if(k)v.rangeFor=k;writeSettings(storage,KEY,SPEC,v);};
 const name=(e,i)=>(i+1)+' · '+(e.getDisplayName?.()||e.getType())+(e.getLabelName?' · '+e.getLabelName():'');
 function rebuild(sim){
  const elements=sim.getElements(),xml=sim.exportCircuit(),scan=scanCircuit(xml);
  targets=sweepTargets(scan,elements.map(e=>e.getType())).map(t=>({...t,name:name(elements[t.element],t.element),
   bode:t.attr==='fr'&&scan.elements[t.element].attrs.wf?.value==='1'}));
  choices=elements.map((e,i)=>({e,i})).filter(x=>x.e.getPostCount()===2||(x.e.getPostCount()===1&&['LabeledNodeElm','RailElm'].includes(x.e.getType())));
  const prior=$('sweep-probe').selectedOptions[0]?.textContent;
  $('sweep-probe').replaceChildren(...choices.map((x,k)=>new Option(name(x.e,x.i),String(k))));
  const k=[...$('sweep-probe').options].findIndex(o=>o.textContent===prior);if(k>=0)$('sweep-probe').value=String(k);
  fill();
 }
 // Offer the parameters of the current mode and propose a range around the present value.
 function fill(){
  const list=shown(),prior=$('sweep-target').selectedOptions[0]?.textContent;
  $('sweep-target').replaceChildren(...list.map((t,k)=>new Option(t.name+' · '+t.label+' '+si(t.value,t.unit),String(k))));
  const k=[...$('sweep-target').options].findIndex(o=>o.textContent===prior);
  if(k>=0)$('sweep-target').value=String(k);
  // First list after a restart: keep the remembered range if it was made for this kind of parameter.
  // Nothing to sweep in this circuit: the remembered range waits for the next one.
  else if(pendingRange&&!list.length);
  else if(pendingRange!==rangeKey())range();
  if(list.length)pendingRange=null;
  save();
  rows();
 }
 function range(){
  const t=shown()[Number($('sweep-target').value)];
  if(kind()==='bode'){$('sweep-from').value='10';$('sweep-to').value='100000';$('sweep-points').value='41';$('sweep-scale').value='log';return;}
  if(!t)return;
  const v=t.value;
  if(t.attr==='po'){$('sweep-from').value='0.05';$('sweep-to').value='0.95';$('sweep-scale').value='lin';}
  else if(v>0&&t.attr!=='maxv'&&t.attr!=='bias'){$('sweep-from').value=String(Number((v/10).toPrecision(6)));$('sweep-to').value=String(Number((v*10).toPrecision(6)));$('sweep-scale').value='log';}
  else{$('sweep-from').value='0';$('sweep-to').value=String(v&&Number.isFinite(v)?Number((2*v).toPrecision(6)):1);$('sweep-scale').value='lin';}
  $('sweep-points').value='21';
 }
 function rows(){
  const bode=kind()==='bode',t=shown()[Number($('sweep-target').value)],unit=bode?'Hz':(t?.unit||'');
  document.querySelectorAll('#sweep-section [data-kind]').forEach(e=>e.hidden=e.dataset.kind!==kind());
  $('sweep-from-label').textContent='Von'+(unit?' / '+unit:'');$('sweep-to-label').textContent='Bis'+(unit?' / '+unit:'');
  $('sweep-scale').disabled=bode;if(bode)$('sweep-scale').value='log';
  const probe=choices[Number($('sweep-probe').value)],two=probe?.e.getPostCount()===2;
  // Without a circuit there is nothing to correct yet; the remembered choice stays.
  $('sweep-quantity').disabled=!two;if(probe&&!two)$('sweep-quantity').value='voltage';
  // Stays clickable: a click explains what is missing instead of a silent grey button.
  $('sweep-start').disabled=!getSim()||!!job;$('sweep-stop').disabled=!job;
  for(const id of ['sweep-kind','sweep-target','sweep-probe'])$(id).disabled=!!job;
  // Only the idle hint is replaced; the outcome of the last run stays readable.
  const idle=/^(Bereit$|Kein)/.test($('sweep-status').textContent);
  if(!job&&idle)$('sweep-status').textContent=!getSim()||shown().length?'Bereit':bode?'Keine Sinusquelle in der Schaltung':'Kein einstellbares Bauteil in der Schaltung';
 }
 function refresh(force=false){
  if(job)return;
  const sim=getSim();
  try{
   if(!sim){rows();return;}
   if(!$('sweep-section').open&&!force)return;
   const elements=sim.getElements();
   if(force||sim!==seenSim||!seen||elements.length!==seen.length||elements.some((e,i)=>e!==seen[i])){seen=elements;seenSim=sim;rebuild(sim);}
   else rows();
  }catch(e){report(e);}
 }
 // One transient run: collect(t) is called after every time step until it returns a result.
 function runPoint(sim,collect){
  return new Promise((resolve,reject)=>{
   const old=sim.ontimestep;let started=false;
   const done=(f,v)=>{clearTimeout(timer);clearInterval(watch);if(sim.ontimestep===step)sim.ontimestep=old;job.cancel=null;try{sim.setSimRunning(false);}catch{/* engine gone */}f(v);};
   const step=s=>{if(typeof old==='function')old(s);try{const r=collect(sim.getTime());if(r!==undefined)done(resolve,r);}catch(e){done(reject,e);}};
   const timer=setTimeout(()=>done(reject,Error('Ein Punkt brauchte länger als 60 s. Kürzere Zeiten oder höhere Frequenzen wählen.')),POINT_LIMIT);
   const watch=setInterval(()=>{if(started&&!sim.isRunning())done(reject,Error('Simulation wurde angehalten'));},250);
   job.cancel=e=>done(reject,e);
   sim.ontimestep=step;sim.setSimRunning(true);started=true;
  });
 }
 const shape=xml=>scanCircuit(xml).elements.map(e=>e.tag+':'+(e.attrs.x?.value||'')).join('|');
 async function load(xml){
  internal=true;
  try{return await loadVariant(xml);}finally{internal=false;}
 }
 const reader=(sim,index,quantity)=>{const e=sim.getElements()[index];if(!e)throw Error('Messstelle nicht mehr vorhanden');return quantity==='current'?()=>e.getCurrent():()=>e.getVoltageDiff();};
 async function start(){
  const sim=getSim();if(!sim||job)return;
  if(!canStart()){$('sweep-status').textContent='Erst die laufende Messung oder Oszilloskopaufnahme beenden.';return;}
  let original=null;const mine=job={cancel:null,stopped:null,keep:false};
  try{
   rebuild(sim);
   const bode=kind()==='bode',target=shown()[Number($('sweep-target').value)],probe=choices[Number($('sweep-probe').value)];
   if(!target)throw Error(bode?'Keine Sinusquelle in der Schaltung':'Parameter auswählen');
   if(!probe)throw Error('Messstelle auswählen');
   const quantity=$('sweep-quantity').value,unit=quantity==='current'?'A':'V';
   const values=sweepValues({from:Number($('sweep-from').value),to:Number($('sweep-to').value),points:Number($('sweep-points').value),scale:bode?'log':$('sweep-scale').value});
   const settle=Number($('sweep-settle').value)/1000,window=Number($('sweep-window').value)/1000;
   if(!bode&&(!(settle>=0)||settle>10||!(window>=.0001)||window>10))throw Error('Zeiten nicht nutzbar: Einschwingen 0 bis 10000 ms, Messfenster 0,1 bis 10000 ms.');
   if(bode&&values.some(v=>!(v>0)))throw Error('Frequenzen über 0 Hz eintragen.');
   original=sim.exportCircuit();
   const scan=scanCircuit(original),base=shape(original),minStep=Number(scan.root.attrs.mts?.value)||0;
   if(bode&&Math.max(...values)*STEPS*minStep*10>1)throw Error('Obere Frequenz zu hoch für den kleinsten Zeitschritt der Schaltung. Bis-Wert senken.');
   const result={bode,points:[],target,unit,parameter:target.attr,probe:name(probe.e,probe.i),scale:bode?'log':$('sweep-scale').value,stat:$('sweep-stat').value,total:values.length};
   last=result;$('sweep-csv').disabled=true;rows();changed();
   for(let n=0;n<values.length;n++){
    const x=values[n];
    $('sweep-status').textContent='Punkt '+(n+1)+' von '+values.length+' · '+si(x,bode?'Hz':target.unit);
    const now=getSim();if(!now)throw Error('Simulationskern nicht verfügbar');
    // The editor stays usable; a changed circuit must not be overwritten by the next variant.
    if(shape(now.exportCircuit())!==base){mine.keep=true;throw Error('Schaltung während des Sweeps geändert');}
    const changes=[{element:target.element,attr:target.attr,value:x}];
    if(scan.root.attrs.ic)changes.push({element:'root',attr:'ic',value:SPEED});
    if(bode)changes.push({element:'root',attr:'ts',value:1/(x*STEPS)});
    const s=await load(withValues(original,scan,changes));
    if(job!==mine)return;
    // "Abbrechen" while the variant was loading: there was nothing to cancel yet.
    if(mine.stopped)throw Error(mine.stopped);
    const out=reader(s,probe.i,quantity);
    if(bode){
     const input=reader(s,target.element,'voltage'),period=1/x;let samples=[],prev=null,count=0;
     const p=await runPoint(s,t=>{
      samples.push({t,v:[input(),out()]});
      if(t-samples[0].t<WINDOW*period*(1-.25/STEPS))return undefined;
      const r=transfer(samples,x);if(!r)throw Error('Kein Eingangssignal an der Quelle');
      count++;
      if(count>1&&settled(prev,r))return {...r,settled:true,periods:count*WINDOW};
      if(count>=MAX_WINDOWS)return {...r,settled:false,periods:count*WINDOW};
      prev=r;samples=[samples.at(-1)];return undefined;
     });
     result.points.push({hz:x,...p});
    }else{
     let first=null,samples=[];
     const p=await runPoint(s,t=>{
      if(first===null)first=t;
      if(t-first<settle)return undefined;
      samples.push({t,v:[out()]});
      return samples.length>1&&t-samples[0].t>=window?stats(samples):undefined;
     });
     result.points.push({x,...p});
    }
    if(job!==mine)return;
    draw();
   }
   await finish(mine,original,'Fertig · '+values.length+' Punkte');
  }catch(e){
   if(job!==mine)return;
   const text=e?.message||String(e);
   await finish(mine,mine.keep?null:original,(mine.stopped||text)+(last?.points.length?' · '+last.points.length+' Punkte bleiben stehen':''));
   if(!mine.stopped&&!mine.keep)report(e);
  }
 }
 async function finish(mine,original,text){
  if(original!==null){try{await load(original);}catch(e){text+=' · Ausgangsschaltung nicht wiederhergestellt';report(e);}}
  if(job===mine)job=null;
  $('sweep-status').textContent=text;$('sweep-csv').disabled=!last?.points.length;seen=null;draw();refresh(true);changed();
 }
 const fmt=v=>Number.isFinite(v)?String(Number(v.toPrecision(4))):'—';
 function draw(){
  const canvas=$('sweep-plot'),ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height,out=$('sweep-result');
  ctx.clearRect(0,0,w,h);
  if(!last||!last.points.length){out.textContent='';delete out.dataset.points;return;}
  const {bode,points}=last,L=58,R=12,T=20,B=22;ctx.font='12px sans-serif';ctx.lineWidth=1;
  const xs=points.map(p=>bode?p.hz:p.x),log=last.scale==='log';
  // The axis spans the whole requested range from the first point on.
  const lo=Math.min(...xs),hi=Math.max(...xs),ax=v=>log?Math.log10(v):v,span=ax(hi)-ax(lo)||1;
  const X=v=>L+(w-L-R)*(ax(v)-ax(lo))/span;
  const panel=(top,bottom,ys,color,label,step)=>{
   const fin=ys.filter(Number.isFinite);if(!fin.length)return;
   let a=Math.min(...fin),b=Math.max(...fin);
   if(step){a=Math.floor(a/step)*step;b=Math.ceil(b/step)*step;}
   if(a===b){a-=step||Math.abs(a)*.1||1;b+=step||Math.abs(b)*.1||1;}
   const Y=v=>bottom-(bottom-top)*(v-a)/(b-a);
   ctx.strokeStyle='#314151';ctx.beginPath();
   for(let k=0;k<=4;k++){const y=top+(bottom-top)*k/4;ctx.moveTo(L,y);ctx.lineTo(w-R,y);}
   if(log)for(let d=Math.ceil(ax(lo)-1e-9);d<=Math.floor(ax(hi)+1e-9);d++){const x=X(Math.pow(10,d));ctx.moveTo(x,top);ctx.lineTo(x,bottom);}
   else for(let k=0;k<=4;k++){const x=L+(w-L-R)*k/4;ctx.moveTo(x,top);ctx.lineTo(x,bottom);}
   ctx.stroke();
   if(a<0&&b>0){ctx.strokeStyle='#637888';ctx.beginPath();ctx.moveTo(L,Y(0));ctx.lineTo(w-R,Y(0));ctx.stroke();}
   ctx.fillStyle='#b9c9d7';ctx.textAlign='right';ctx.fillText(fmt(b),L-5,top+10);ctx.fillText(fmt(a),L-5,bottom);
   ctx.textAlign='right';ctx.fillText(label,w-R,top-5);ctx.textAlign='left';
   ctx.strokeStyle=color;ctx.fillStyle=color;ctx.beginPath();let pen=false;
   ys.forEach((v,i)=>{if(!Number.isFinite(v)){pen=false;return;}const x=X(xs[i]),y=Y(v);if(pen)ctx.lineTo(x,y);else ctx.moveTo(x,y);pen=true;});ctx.stroke();
   ys.forEach((v,i)=>{if(Number.isFinite(v))ctx.fillRect(X(xs[i])-2,Y(v)-2,4,4);});
  };
  const xunit=bode?'Hz':last.target.unit;
  ctx.fillStyle='#b9c9d7';
  if(bode){
   const mid=(h-B+T)/2,phase=unwrap(points.map(p=>p.phaseDeg));
   panel(T,mid-11,points.map(p=>p.db),'#4ce0c4','Betrag / dB',10);
   panel(mid+11,h-B,phase,'#f3be58','Phase / °',45);
  }else panel(T,h-B,points.map(p=>p[last.stat]),'#4ce0c4',STAT[last.stat]+' / '+last.unit,0);
  ctx.fillStyle='#b9c9d7';ctx.textAlign='left';ctx.fillText(si(lo,xunit),L,h-6);ctx.textAlign='right';ctx.fillText(si(hi,xunit),w-R,h-6);ctx.textAlign='left';
  const lines=[];
  if(bode){
   const c=corners(points),open=points.filter(p=>!p.settled).length,end=points.at(-1);
   lines.push(points.length+' von '+last.total+' Punkten · Messstelle '+last.probe+' ('+last.unit+') bezogen auf die Spannung von '+last.target.name);
   if(c.peak)lines.push('Maximum '+fmt(c.peak.db)+' dB bei '+si(c.peak.hz,'Hz')+(c.lower?' · −3 dB unten bei ≈ '+si(c.lower,'Hz'):'')+(c.upper?' · −3 dB oben bei ≈ '+si(c.upper,'Hz'):''));
   lines.push('Letzter Punkt: '+si(end.hz,'Hz')+' · '+fmt(end.db)+' dB · '+fmt(end.phaseDeg)+'°');
   if(open)lines.push(open+(open===1?' Punkt':' Punkte')+' nach '+MAX_WINDOWS*WINDOW+' Perioden nicht eingeschwungen (in der CSV markiert).');
   out.dataset.corner=JSON.stringify(c);
  }else{
   const ys=points.map(p=>p[last.stat]);
   lines.push(points.length+' von '+last.total+' Punkten · Messstelle '+last.probe+' ('+last.unit+') · Parameter '+last.target.label+' von '+last.target.name);
   lines.push(STAT[last.stat]+' '+si(Math.min(...ys),last.unit)+' bis '+si(Math.max(...ys),last.unit));
   delete out.dataset.corner;
  }
  out.replaceChildren(...lines.map(t=>{const p=document.createElement('p');p.textContent=t;return p;}));
  out.dataset.points=JSON.stringify(points);
 }
 function stop(text,keep=false){
  if(!job)return;
  job.stopped=text;job.keep=keep;
  if(job.cancel)job.cancel(Error(text));
  else if(keep){
   // A circuit is being loaded right now by someone else: give up without touching it.
   job=null;$('sweep-status').textContent=text;$('sweep-csv').disabled=!last?.points.length;seen=null;changed();
  }
 }
 $('sweep-start').onclick=()=>start();
 $('sweep-stop').onclick=()=>stop('Abgebrochen');
 $('sweep-csv').onclick=()=>{if(!last?.points.length)return;if(last.bode)download('bode.csv',bodeCSV(last.points),'text/csv');else download('sweep.csv',sweepCSV(last.points,{parameter:last.parameter,unit:last.unit}),'text/csv');};
 $('sweep-kind').onchange=()=>{pendingRange=null;fill();range();rows();save();};
 $('sweep-target').onchange=()=>{pendingRange=null;range();rows();save();};
 $('sweep-probe').onchange=rows;
 for(const id of Object.keys(SPEC))$(id)?.addEventListener('change',save);
 // Range fields: check when leaving the field, forgive as soon as it is touched again.
 const fields=['sweep-from','sweep-to','sweep-points'].map($);
 const check=()=>{
  if(job)return;
  try{sweepValues({from:Number($('sweep-from').value),to:Number($('sweep-to').value),points:Number($('sweep-points').value),scale:kind()==='bode'?'log':$('sweep-scale').value});$('sweep-hint').textContent='';fields.forEach(f=>f.removeAttribute('aria-invalid'));}
  catch(e){$('sweep-hint').textContent=e.message;fields.forEach(f=>f.setAttribute('aria-invalid','true'));}
 };
 fields.forEach(f=>{f.onblur=check;f.onfocus=f.oninput=()=>{$('sweep-hint').textContent='';fields.forEach(x=>x.removeAttribute('aria-invalid'));};});
 $('sweep-scale').addEventListener('change',()=>{if($('sweep-hint').textContent)check();});
 $('sweep-stat').onchange=()=>{if(last&&!last.bode){last.stat=$('sweep-stat').value;draw();}};
 $('sweep-section').addEventListener('toggle',()=>refresh(true));
 setInterval(()=>refresh(),1000);rows();
 return {isActive:()=>!!job,refresh:()=>refresh(true),
  // Called whenever a circuit is about to be replaced. Our own variants do not count.
  circuitReplaced:()=>{if(job&&!internal)stop('Andere Schaltung geladen; Sweep beendet',true);}};
}
