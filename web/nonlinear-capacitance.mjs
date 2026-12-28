// SPDX-License-Identifier: GPL-2.0-or-later
// Independent charge-domain reference model. NOT a CircuitJS element yet.
// Positive differential capacitance, piecewise linear C(V), exact Q and W.
const need=(v,msg)=>{if(!v)throw Error(msg);};
const finite=v=>typeof v==='number'&&Number.isFinite(v);
export function createCapacitanceLaw(points){
 need(Array.isArray(points)&&points.length>=2&&points.length<=256,'2–256 C(V)-Punkte erforderlich');
 const p=points.map(a=>{need(Array.isArray(a)&&a.length===2&&a.every(finite)&&Math.abs(a[0])<=1e4&&a[1]>=1e-15&&a[1]<=1e-3,'Ungültiger C(V)-Punkt');return [...a];});
 need(p[0][0]<=0&&p.at(-1)[0]>=0,'C(V)-Tabelle muss 0 V umfassen');
 for(let i=1;i<p.length;i++)need(p[i][0]>p[i-1][0],'Spannungen müssen streng ansteigen');
 const minV=p[0][0],maxV=p.at(-1)[0];
 function segment(v){need(finite(v)&&v>=minV&&v<=maxV,'Spannung außerhalb C(V)-Tabelle');let i=0;while(i<p.length-2&&v>p[i+1][0])i++;return i;}
 const integral=(v,energy)=>{const end=segment(v);let sum=0;
  for(let i=0;i<=end;i++){
   const [x,c]=p[i],d=Math.min(v,p[i+1][0])-x,k=(p[i+1][1]-c)/(p[i+1][0]-x);
   sum+=energy?x*c*d+(c+x*k)*d*d/2+k*d*d*d/3:c*d+k*d*d/2;
  }return sum;
 };
 const q0=integral(0,false),w0=integral(0,true);
 return Object.freeze({minV,maxV,points:Object.freeze(p.map(Object.freeze)),
  capacitance(v){const i=segment(v),[x,c]=p[i];return c+(p[i+1][1]-c)*(v-x)/(p[i+1][0]-x);},
  charge(v){return integral(v,false)-q0;},
  energy(v){return integral(v,true)-w0;}
 });
}
// Depletion approximation, reverse bias V>=0. Not a forward-bias diode law.
// VJ and M are explicit; no inferred vendor data.
export function depletionTable({CJO,VJ,M,maxV,count=65}){
 need([CJO,VJ,M,maxV].every(finite)&&CJO>=1e-15&&CJO<=1e-3&&VJ>0&&VJ<=100&&M>=0&&M<=1&&maxV>0&&maxV<=1e4&&Number.isInteger(count)&&count>=2&&count<=256,'Ungültige Sperrschichtparameter');
 return Array.from({length:count},(_,i)=>{const v=maxV*i/(count-1);return [v,CJO/Math.pow(1+v/VJ,M)];});
}
// Charge-conserving backward Euler companion: I=(Q(V)-Q(Vprev))/dt.
// Solve a resistor-fed two-terminal device by monotone bisection. No
// extrapolation, no silently clamped domain, no time-step changes.
export function simulateChargeRC(law,{resistance,initialV,driveV,dt,steps}){
 need([resistance,initialV,driveV,dt].every(finite)&&resistance>0&&dt>0&&Number.isInteger(steps)&&steps>=1&&steps<=10000,'Ungültiger RC-Prüfplan');
 need(initialV>=law.minV&&initialV<=law.maxV&&driveV>=law.minV&&driveV<=law.maxV,'Prüfspannung außerhalb C(V)-Tabelle');
 let v=initialV,q=law.charge(v),integrated=0,maxResidual=0,sourceEnergy=0,resistorEnergy=0;
 const rows=[{t:0,v,chargeC:q,currentA:0,capacitanceF:law.capacitance(v)}];
 for(let i=1;i<=steps;i++){
  let lo=Math.min(v,driveV),hi=Math.max(v,driveV);
  for(let j=0;j<64;j++){const mid=(lo+hi)/2;const residual=law.charge(mid)-q-dt*(driveV-mid)/resistance;if(residual>0)hi=mid;else lo=mid;}
  v=(lo+hi)/2;const next=law.charge(v),current=(driveV-v)/resistance;
  integrated+=current*dt;maxResidual=Math.max(maxResidual,Math.abs(integrated-(next-rows[0].chargeC)));
  sourceEnergy+=driveV*current*dt;resistorEnergy+=current*current*resistance*dt;
  q=next;rows.push({t:i*dt,v,chargeC:q,currentA:current,capacitanceF:law.capacitance(v)});
 }
 const deltaCharge=q-rows[0].chargeC,deltaEnergy=law.energy(v)-law.energy(initialV);
 const tolerance=Math.max(1e-15,Math.abs(deltaCharge)*1e-8),numericalDissipation=sourceEnergy-resistorEnergy-deltaEnergy;
 return {rows,deltaChargeC:deltaCharge,integratedC:integrated,maxResidualC:maxResidual,sourceEnergyJ:sourceEnergy,resistorEnergyJ:resistorEnergy,deltaEnergyJ:deltaEnergy,numericalDissipationJ:numericalDissipation,status:maxResidual<=tolerance&&numericalDissipation>=-Math.max(1e-15,Math.abs(sourceEnergy)*1e-8)?'PASS':'FAIL',referenceOnly:true};
}
export function chargeCSV(result){return 'time_s,voltage_V,charge_C,current_A,capacitance_F\n'+result.rows.map(x=>[x.t,x.v,x.chargeC,x.currentA,x.capacitanceF].join(',')).join('\n')+'\n';}

/** Native experimental bench uses explicit custom XML table, not a standard SPICE capacitor. */
export function makeNativeCapacitanceBench(law,{resistance=1000,driveV=10,initialV=0,dt=1e-8}={}){
 need([resistance,driveV,initialV,dt].every(finite)&&resistance>=1&&resistance<=1e9&&dt>=1e-10&&dt<=1e-3&&driveV>=law.minV&&driveV<=law.maxV&&initialV>=law.minV&&initialV<=law.maxV,'Ungültiger nativer C(V)-Prüfplan');
 const cv=law.points.map(p=>p.join(',')).join(';');
 return '<cir f="1" ts="'+dt+'" ic="10" cb="50" pb="50" vr="5">\n'+
 '<ExtVoltage x="96 64 96 32" f="0" wf="1" maxv="0" nm="CV_STEP"/>\n'+
 '<ln x="96 64 128 64" f="0" te="SUP"/>\n'+
 '<r x="96 160 160 160" f="0" r="'+resistance+'"/>\n'+
 '<ln x="96 160 64 160" f="0" te="SUP"/><ln x="160 160 192 160" f="0" te="OUT"/>\n'+
 '<c x="320 160 384 160" f="2" c="'+law.capacitance(0)+'" iv="'+initialV+'" vd="'+initialV+'" sr="0" csCv="'+cv+'"/>\n'+
 '<ln x="320 160 288 160" f="0" te="OUT"/><ln x="384 160 416 160" f="0" te="REF"/>\n'+
 '<g x="544 64 544 80" f="0"/><ln x="544 64 576 64" f="0" te="REF"/>\n</cir>\n';
}
