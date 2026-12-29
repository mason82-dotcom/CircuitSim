// SPDX-License-Identifier: GPL-2.0-or-later
import {simulateRecovery,recoveryCSV} from './reverse-recovery.mjs';
import {makeDiffusionDiodeCandidate} from './native-diffusion-reference.mjs';
export function setupRecovery({download,report}){
 const $=id=>document.getElementById(id),status=$('rr-status'),canvas=$('rr-chart'),save=$('rr-save');
 let result=null;
 const read=id=>{const s=$(id).value.trim(),v=Number(s);if(!s||!Number.isFinite(v))throw Error('Ungültiger Wert: '+id);return v;};
 function plot(r){
  const g=canvas.getContext('2d'),w=canvas.width,h=canvas.height,rows=r.rows;
  const maxT=rows.at(-1).timeS,maxI=Math.max(...rows.map(p=>Math.abs(p.currentA)),1e-12),maxQ=r.initialC+r.injectedC;
  const x=t=>44+(w-68)*t/maxT,yi=i=>h/2-(h/2-25)*i/maxI,yq=q=>h-22-(h-44)*q/maxQ;
  g.fillStyle='#111827';g.fillRect(0,0,w,h);g.lineWidth=1;g.strokeStyle='#64748b';
  g.beginPath();g.moveTo(44,14);g.lineTo(44,h-22);g.lineTo(w-24,h-22);g.moveTo(44,h/2);g.lineTo(w-24,h/2);g.stroke();
  for(const [color,y,key] of [['#38bdf8',yi,'currentA'],['#4ade80',yq,'storedC']]){
   g.strokeStyle=color;g.lineWidth=2;g.beginPath();rows.forEach((p,i)=>i?g.lineTo(x(p.timeS),y(p[key])):g.moveTo(x(p.timeS),y(p[key])));g.stroke();
  }
  g.fillStyle='#e2e8f0';g.font='12px sans-serif';g.fillText('I / Q',5,13);g.fillText('0',30,h/2+4);g.fillText((maxT*1e9).toPrecision(4)+' ns',w-92,h-5);
 }
 $('rr-run').onclick=()=>{
  result=null;save.disabled=true;
  try{
   result=simulateRecovery({forwardA:read('rr-if'),reverseA:read('rr-ir'),lifetimeS:read('rr-tau')*1e-9,rampS:read('rr-ramp')*1e-9});
   plot(result);const fmt=x=>x.toPrecision(5);
   status.textContent='Referenz '+result.status+' · Speicherzeit ab Stromnulldurchgang: '+fmt(result.storageS*1e9)+' ns · extrahierte Ladung: '+fmt(result.extractedC*1e9)+' nC · Rückstromspitze: '+fmt(result.peakReverseA)+' A · Bilanzrest: '+fmt(result.residualC)+' C. Idealer Stromzwang, abruptes Sperren.';
   save.disabled=false;
  }catch(e){status.textContent=String(e.message??e);report(e);}
 };
 save.onclick=()=>{if(result)download('reverse-recovery-reference.csv',recoveryCSV(result),'text/csv');};
 $('rr-native-export').onclick=()=>{try{download('diffusion-diode.circuit',makeDiffusionDiodeCandidate(read('rr-tau')*1e-9),'application/xml');}catch(e){status.textContent=String(e.message??e);report(e);}};
}
