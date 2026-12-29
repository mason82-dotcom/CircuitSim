// SPDX-License-Identifier: GPL-2.0-or-later
import {curvePlan,acquirePoint,curveCSV} from './transistor-curves.mjs';
export function setupCurveUI({getModel,report,download}){
 const $=id=>document.getElementById(id),run=$('curve-start'),stop=$('curve-stop'),save=$('curve-export'),status=$('curve-status'),plot=$('curve-plot'),host=$('curve-engine-host'),mode=$('curve-mode');
 let controller=null,rows=[],metadata=null;
 const colors=['#8ed6ca','#e5aa66','#a9a0ff','#7cb7f0'];
 function draw(){
  const c=plot.getContext('2d'),w=plot.width,h=plot.height;c.clearRect(0,0,w,h);c.fillStyle='#0a141e';c.fillRect(0,0,w,h);
  const x=r=>r.mode==='transfer'?r.controlV:r.terminalV;
  const valid=rows.filter(r=>r.status==='PASS');if(!valid.length)return;
  const lo=Math.min(0,...valid.map(x)),hi=Math.max(.001,...valid.map(x)),ymax=Math.max(.001,...valid.map(r=>r.outputA*1000));
  const X=v=>55+(w-75)*(v-lo)/(hi-lo||1),Y=v=>h-40-(h-65)*v/ymax;
  c.strokeStyle='#53697c';c.beginPath();c.moveTo(55,20);c.lineTo(55,h-40);c.lineTo(w-20,h-40);c.stroke();
  c.font='13px system-ui';c.fillStyle='#e5edf5';c.fillText(ymax.toPrecision(3)+' mA',5,18);c.fillText('0',38,h-36);c.fillText(lo.toPrecision(3),55,h-20);c.fillText(hi.toPrecision(3)+' V',w-75,h-20);
  c.fillText(valid[0].mode==='transfer'?'U Steuerung, normiert':'U Ausgang, normiert',Math.max(58,w/2-85),h-4);
  for(const series of new Set(rows.map(r=>r.series))){
   c.strokeStyle=c.fillStyle=colors[series%colors.length];let last=null;
   for(const r of rows.filter(r=>r.series===series)){
    if(r.status!=='PASS'){last=null;continue;}const a=[X(x(r)),Y(r.outputA*1000)];
    if(last){c.beginPath();c.moveTo(...last);c.lineTo(...a);c.stroke();}
    c.beginPath();c.arc(a[0],a[1],3,0,Math.PI*2);c.fill();last=a;
   }
  }
 }
 const sleep=ms=>new Promise(r=>setTimeout(r,ms));
 async function waitEngine(frame,signal){
  const start=Date.now();while(!signal.aborted&&Date.now()-start<20000){
   const s=frame.contentWindow?.CircuitJS1;if(typeof s?.getElements==='function')return s;
   await sleep(50);
  }throw Error(signal.aborted?'Kennlinienmessung abgebrochen':'Prüf-Engine nicht verfügbar');
 }
 run.onclick=async()=>{
  if(controller)return;
  let frame,sim;try{
   const m=getModel(),count=Number($('curve-points').value);
   if(!Number.isInteger(count)||count<3||count>21)throw Error('3–21 Punkte je Reihe erforderlich');
   const points=curvePlan(m.id,m.parameters,m.options,{mode:mode.value,count,displayName:m.displayName??null});
   controller=new AbortController();const {signal}=controller;
   rows=[];metadata={family:m.id,mode:mode.value,planned:points.length};draw();run.disabled=true;stop.disabled=false;save.disabled=true;
   // Separate engine: never replace or run the user's main circuit.
   frame=document.createElement('iframe');frame.title='Isolierte Transistor-Prüfengine';frame.src='./circuitjs.html?running=false&lang=de';frame.style.cssText='width:100%;height:220px;pointer-events:none;border:0';frame.tabIndex=-1;frame.setAttribute('aria-hidden','true');host.replaceChildren(frame);
   sim=await waitEngine(frame,signal);
   for(const point of points){
    if(signal.aborted)throw Error('Kennlinienmessung abgebrochen');
    status.textContent='Messpunkt '+(rows.length+1)+' / '+points.length;
    rows.push(await acquirePoint(sim,point,{signal}));draw();
   }
   status.textContent=rows.filter(r=>r.status==='PASS').length+' / '+points.length+' Messpunkte gültig';
  }catch(e){status.textContent=String(e.message??e);report(e);}
  finally{try{sim?.setSimRunning(false);}catch{}frame?.remove();controller=null;run.disabled=false;stop.disabled=true;save.disabled=!rows.length;}
 };
 stop.onclick=()=>controller?.abort();
 save.onclick=()=>{if(rows.length&&metadata)download('kennlinie-'+metadata.family+'-'+metadata.mode+'.csv',curveCSV(rows),'text/csv');};
}
