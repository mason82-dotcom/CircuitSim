// SPDX-License-Identifier: GPL-2.0-or-later
import {createCapacitanceLaw,depletionTable,simulateChargeRC,chargeCSV} from './nonlinear-capacitance.mjs';
import {makeNonlinearMosBench,exampleMosCurves} from './mosfet-nonlinear-capacitance.mjs';
import {makeBjtChargeBench,exampleBjtCharge} from './bjt-charge.mjs';
import {simulateThermal,regulatorPoint,thermalCSV} from './thermal-reference.mjs';
export function setupNonlinearCapacitance({download,report}){
 const $=id=>document.getElementById(id),status=$('nlcap-status'),canvas=$('nlcap-chart'),save=$('nlcap-save');
 let result=null;
 const read=id=>{const s=$(id).value.trim(),v=Number(s);if(!s||!Number.isFinite(v))throw Error('Ungültiger Wert: '+id);return v;};
 function plot(law){
  const g=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
  g.clearRect(0,0,w,h);g.fillStyle='#111827';g.fillRect(0,0,w,h);
  const x=v=>44+(w-64)*(v-law.minV)/(law.maxV-law.minV),max=Math.max(...law.points.map(p=>p[1])),y=c=>h-32-(h-54)*c/max;
  g.strokeStyle='#64748b';g.beginPath();g.moveTo(44,14);g.lineTo(44,h-32);g.lineTo(w-20,h-32);g.stroke();
  g.strokeStyle='#38bdf8';g.lineWidth=2;g.beginPath();law.points.forEach(([v,c],i)=>i?g.lineTo(x(v),y(c)):g.moveTo(x(v),y(c)));g.stroke();
  g.fillStyle='#e2e8f0';g.font='12px sans-serif';g.fillText((max*1e12).toPrecision(4)+' pF',5,13);g.fillText(law.minV+' V',44,h-12);g.fillText(law.maxV+' V',w-65,h-12);
 }
 $('nlcap-run').onclick=()=>{
  result=null;save.disabled=true;
  try{
   const maxV=read('nlcap-vmax'),law=createCapacitanceLaw(depletionTable({CJO:read('nlcap-cjo')*1e-12,VJ:read('nlcap-vj'),M:read('nlcap-m'),maxV}));
   const direction=$('nlcap-direction').value==='discharge',resistance=read('nlcap-r'),dt=read('nlcap-dt')*1e-6,steps=read('nlcap-steps');
   result=simulateChargeRC(law,{resistance,dt,steps,initialV:direction?maxV:0,driveV:direction?0:maxV});
   plot(law);
   const fmt=x=>x.toPrecision(5);
   status.textContent='Referenzrechnung '+result.status+' · Q: '+fmt(result.deltaChargeC*1e9)+' nC · Ladungsresiduum: '+fmt(result.maxResidualC)+' C · Endspannung: '+fmt(result.rows.at(-1).v)+' V. Kein natives CircuitJS-Bauteil.';
   save.disabled=false;
  }catch(e){status.textContent=String(e.message??e);report(e);}
 };
 save.onclick=()=>{if(result)download('nonlinear-capacitance-reference.csv',chargeCSV(result),'text/csv');};
 const curves=$('mos-cv-tables');
 curves.value=JSON.stringify(exampleMosCurves,null,2);
 $('mos-cv-export').onclick=()=>{
  try{
   if(curves.value.length>60000)throw Error('C(V)-Tabellen zu groß');
   const id=$('mos-cv-type').value,b=makeNonlinearMosBench(id,JSON.parse(curves.value));
   download(id+'-nonlinear-capacitance.circuit',b.circuit,'application/xml');
   $('mos-cv-status').textContent='Prüfschaltung exportiert. Drei explizite C(V)-Zweipole; feste interne Kapazitäten deaktiviert.';
  }catch(e){$('mos-cv-status').textContent=String(e.message??e);report(e);}
 };
 $('mos-cv-reset').onclick=()=>{curves.value=JSON.stringify(exampleMosCurves,null,2);$('mos-cv-status').textContent='Generisches Beispiel, keine Herstellerdaten.';};
 const bjt=$('bjt-q-parameters');bjt.value=JSON.stringify(exampleBjtCharge,null,2);
 $('bjt-q-reset').onclick=()=>{bjt.value=JSON.stringify(exampleBjtCharge,null,2);$('bjt-q-status').textContent='Generische Beispielparameter.';};
 $('bjt-q-export').onclick=()=>{try{
  if(bjt.value.length>10000)throw Error('BJT Parameter zu groß');
  const id=$('bjt-q-type').value,reverse=$('bjt-q-direction').value==='reverse';
  const b=makeBjtChargeBench(id,JSON.parse(bjt.value),{reverse});
  download(id+'-charge-'+(reverse?'reverse':'forward')+'.circuit',b.circuit,'application/xml');
  $('bjt-q-status').textContent='Zwei ladungsbasierte BE/BC-Kapazitäten exportiert; interne CJE/CJC/TF/TR deaktiviert.';
 }catch(e){$('bjt-q-status').textContent=String(e.message??e);report(e);}};


 const thermalInput=$('thermal-parameters'),thermalStatus=$('thermal-status'),thermalSave=$('thermal-save');
 thermalInput.value=JSON.stringify({ambient:25,branches:[{R:2,tau:.1},{R:8,tau:5}],profile:[{power:2,duration:10},{power:0,duration:10}],limit:150},null,2);
 let thermalResult=null;
 $('thermal-run').onclick=()=>{
  thermalResult=null;thermalSave.disabled=true;
  try{
   if(thermalInput.value.length>100000)throw Error('Thermische Parameter zu groß');
   thermalResult=simulateThermal(JSON.parse(thermalInput.value));
   thermalStatus.textContent='Referenz: Tj Ende '+thermalResult.finalC.toFixed(3)+' °C; größter abgetasteter Wert '+thermalResult.peakSampledC.toFixed(3)+' °C; Energie '+thermalResult.energyJ.toPrecision(5)+' J; '+(thermalResult.exceedsAtSample?'Grenzwert erreicht.':'Kein Grenzwert an Abtastpunkten erreicht.');
   thermalSave.disabled=false;
  }catch(e){thermalStatus.textContent=String(e.message??e);report(e);}
 };
 thermalSave.onclick=()=>{if(thermalResult)download('thermal-reference.csv',thermalCSV(thermalResult),'text/csv');};
 $('regulator-reference-run').onclick=()=>{
  try{
   const p={vin:read('reg-ref-vin'),target:read('reg-ref-target'),dropout:read('reg-ref-dropout'),currentLimit:read('reg-ref-limit'),load:read('reg-ref-load')};
   const r=regulatorPoint(p);
   $('regulator-reference-status').textContent=r.mode+' · Uout '+r.voltage.toFixed(4)+' V · I '+r.current.toPrecision(5)+' A · Verlust '+r.loss.toPrecision(5)+' W. Analytisch, keine Engine-Messung.';
  }catch(e){$('regulator-reference-status').textContent=String(e.message??e);report(e);}
 };

}
