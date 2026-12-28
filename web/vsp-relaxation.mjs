// SPDX-License-Identifier: GPL-2.0-or-later
// Strict, simulation-only adapter for the observed relaxation network family.
// Explicit coordinates and component ports are checked before rebuilding.
import {parseDecoded} from './vsp.mjs';
import {wireVertices} from './vsp-analysis.mjs';
const need=(v,msg)=>{if(!v)throw Error(msg);};
const num=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
const key=p=>p.join(',');
function anchor(e,end=false){
 const p=[e[end?'x2':'x']??0,e[end?'y2':'y']??0];
 need(p.every(v=>Number.isSafeInteger(v)&&Math.abs(v)<=100000),'Ungültige Koordinaten');return p;
}
export function convertRelaxation(input){
 const {root,content}=parseDecoded(input),items=content.elements;
 need(root.chipLayout==null&&(root.bundledPresets===undefined||root.bundledPresets==='[]'),'Benutzerdefinierte Modelle nicht unterstützt');
 need(items.length<=100,'Relaxationsnetz zu groß');
 const allowed=new Set(['Wire','Post','Text','Ground','Rail','Pot','Resistor','Capacitor','LED','Diac','SparkGap','Probe','Voltmeter']);
 need(items.every(e=>allowed.has(e.name)),'Nicht unterstütztes Relaxations-Bauteil');
 const by=t=>items.filter(e=>e.name===t);
 const one=t=>{const a=by(t);need(a.length===1,'Genau ein '+t+' erforderlich');return a[0];};
 const diac=by('Diac').length>0;
 need(by('Diac').length+by('SparkGap').length===1,'Genau ein Schwellenschalter erforderlich');
 const trigger=one(diac?'Diac':'SparkGap'),rail=one('Rail'),pot=one('Pot'),cap=one('Capacitor'),led=one('LED'),meter=one(diac?'Probe':'Voltmeter');
 const grounds=by('Ground'),res=by('Resistor');
 need(res.length===2&&grounds.length===(diac?2:3)&&by(diac?'Voltmeter':'Probe').length===0,'Abweichende Relaxations-Topologie');
 need(items.filter(e=>!['Wire','Post','Text','Voltmeter'].includes(e.name)).every(e=>(e.flags??0)===0),'Nicht unterstützte Bauteilflags');
 need(rail.waveform===0&&num(rail.maxVoltage,.001,1e5)&&num(rail.frequency,.001,1e6)&&rail.bias===0&&rail.phaseShift===0&&rail.dutyCycle===.5&&rail.internalResistance===0,'Nur ideale DC-Rail unterstützt');
 const a=anchor(pot),b=anchor(pot,true);
 need(b[0]-a[0]===100&&a[1]===b[1]&&pot.type==='LINEAR'&&num(pot.max_resistance,.01,1e10)&&num(pot.turn_pos,.005,.995),'Potentiometer-Geometrie/Modell nicht unterstützt');
 const wiper=[a[0]+50,a[1]-50];
 need(res.every(e=>num(e.resistance,.01,1e12))&&num(cap.capacitance,1e-15,10)&&num(cap.initialVoltage,-1e5,1e5)&&cap.internalResistance===0,'Ungültiges R/C-Modell');
 const params=diac?[trigger.on_resistance,trigger.off_resistance,trigger.breakdown,trigger.hold_current]:[trigger.onResistance,trigger.offResistance,trigger.BVoltage,trigger.HoldingCurrent];
 need(num(params[0],.001,1e10)&&num(params[1],params[0]*1.01,1e15)&&num(params[2],.01,1e5)&&num(params[3],1e-12,1e3),'Ungültiges Schwellenschaltermodell');
 const d=led.parameters;
 need(d&&d.name==null&&d.metadata===0&&num(d.saturationCurrent,1e-18,1e-4)&&num(d.seriesResistance,0,1e6)&&num(d.emissionCoefficient,.1,10)&&d.breakdownVoltage===0&&num(d.forwardCurrent,1e-12,100)&&[led.R,led.G,led.B].every(v=>num(v,0,1))&&num(led.maxBC,1e-12,100),'Nicht unterstütztes LED-Modell');
 need(grounds.every(g=>g.symbolType===0),'Massemodell nicht unterstützt');
 need(diac?(meter.type==='VOLT'&&meter.enable_display===true):(meter.flags===1&&meter.value_type===0&&num(meter.decimal_places,0,6)),'Messgerätmodell nicht unterstützt');
 const parents=new Map(),points=new Map(),segments=[],bodies=[];
 const add=p=>{const k=key(p);if(!parents.has(k)){parents.set(k,k);points.set(k,p);}return k;};
 function find(k){let r=k;while(parents.get(r)!==r)r=parents.get(r);while(k!==r){const p=parents.get(k);parents.set(k,r);k=p;}return r;}
 function join(a,b){const x=find(add(a)),y=find(add(b));if(x!==y)parents.set(y,x);}
 for(const w of by('Wire')){
  const v=wireVertices(w).map(p=>[p.x,p.y]);
  for(let n=1;n<v.length;n++){join(v[n-1],v[n]);segments.push([v[n-1],v[n]]);}
 }
 const port=p=>find(add(p));
 for(const e of [pot,cap,led,trigger,...res,...(diac?[]:[meter])]){
  const p=anchor(e),q=anchor(e,true);
  need(key(p)!==key(q)&&(p[0]===q[0]||p[1]===q[1]),'Bauteilachse nicht unterstützt');
  add(p);add(q);bodies.push([p,q]);
 }
 const g=anchor(grounds[0]);add(g);for(const x of grounds.slice(1))join(g,anchor(x));
 const nodes={GND:port(g),SUP:port(anchor(rail)),RATE:port(b),TIM:port(anchor(cap)),LED:port(anchor(led)),MID:port(diac?anchor(trigger,true):anchor(trigger))};
 const pair=(e,n,m)=>port(anchor(e))===n&&port(anchor(e,true))===m;
 const either=(e,n,m)=>pair(e,n,m)||pair(e,m,n);
 need(port(a)===nodes.SUP&&port(wiper)===nodes.SUP,'Potentiometer-Schleifer nicht eindeutig am Eingang');
 need(new Set(Object.values(nodes)).size===6,'Sechs getrennte Knotengruppen erforderlich');
 need(pair(cap,nodes.TIM,nodes.GND)&&pair(led,nodes.LED,nodes.GND),'Kondensator- oder LED-Polarität abweichend');
 need(diac?pair(trigger,nodes.TIM,nodes.MID):pair(trigger,nodes.MID,nodes.LED),'Schwellenschalter-Verbindung abweichend');
 const pick=(n,m)=>{const a=res.filter(e=>either(e,n,m));need(a.length===1,'Widerstandsverbindung fehlt/mehrdeutig');return a[0];};
 const charge=pick(nodes.RATE,nodes.TIM),discharge=diac?pick(nodes.MID,nodes.LED):pick(nodes.TIM,nodes.MID);
 need(charge!==discharge,'Widerstandszuordnung mehrdeutig');
 need(diac?port(anchor(meter))===nodes.TIM:pair(meter,nodes.TIM,nodes.GND),'Messanschluss abweichend');
 // Post records in this family are point markers at their FIRST coordinate;
 // their second coordinate is drawing geometry, not an electrical port.
 for(const p of by('Post'))need(points.has(key(anchor(p))),'Freier Post');
 need([...points.keys()].every(k=>Object.values(nodes).includes(find(k))),'Zusätzliche Knotengruppe');
 const geometry=[...segments,...bodies];
 need(geometry.length<=256,'Geometrie zu groß');
 for(const p of points.values())for(const [a,b] of geometry){
  const inner=a[0]===b[0]?p[0]===a[0]&&p[1]>Math.min(a[1],b[1])&&p[1]<Math.max(a[1],b[1]):p[1]===a[1]&&p[0]>Math.min(a[0],b[0])&&p[0]<Math.max(a[0],b[0]);
  need(!inner,'Nicht aufgelöster Leitungs-/Bauteilinnenpunkt');
 }
 for(let i=0;i<geometry.length;i++)for(let j=i+1;j<geometry.length;j++){
  const [a,b]=geometry[i],[c,d]=geometry[j];
  const lo=[Math.max(Math.min(a[0],b[0]),Math.min(c[0],d[0])),Math.max(Math.min(a[1],b[1]),Math.min(c[1],d[1]))];
  const hi=[Math.min(Math.max(a[0],b[0]),Math.max(c[0],d[0])),Math.min(Math.max(a[1],b[1]),Math.max(c[1],d[1]))];
  if(lo[0]>hi[0]||lo[1]>hi[1])continue;
  const k=key(lo);need(key(lo)===key(hi)&&[key(a),key(b)].includes(k)&&[key(c),key(d)].includes(k),'Kreuzung oder Überlappung');
 }
 const model='vsp_relax_led_'+[d.saturationCurrent,d.seriesResistance,d.emissionCoefficient,d.forwardCurrent].map(v=>String(v).replace(/[^a-zA-Z0-9]/g,c=>c==='-'?'m':'p')).join('_');
 const lines=['$ 1 0.000005 10.391409633455755 50 5 50','34 '+model+' 0 '+[d.saturationCurrent,d.seriesResistance,d.emissionCoefficient,d.breakdownVoltage,d.forwardCurrent].join(' ')],mapping=[];
 let index=0;
 function emit(e,code,a,b,flags,tail=''){
  lines.push([code,...a,...b,flags,...(tail?[tail]:[])].join(' '));
  if(e)mapping.push({uid:e.uid??null,label:e.label??null,index,code});
  index++;
 }
 const lab=(p,n,dir=1)=>emit(null,'207',p,[p[0]+32*dir,p[1]],0,'RELAX_'+n);
 const two=(e,code,a,b,n,m,flags,tail)=>{emit(e,code,a,b,flags,tail);lab(a,n,-1);lab(b,m);};
 emit(rail,'R',[96,64],[96,32],0,[0,rail.frequency,rail.maxVoltage,0,0,.5].join(' '));lab([96,64],'SUP');
 emit(pot,'174',[320,64],[384,64],5,pot.max_resistance+' '+pot.turn_pos+' Rate');lab([320,64],'SUP',-1);lab([384,64],'RATE');lab([352,80],'SUP');
 two(charge,'r',[96,160],[160,160],'RATE','TIM',0,String(charge.resistance));
 two(cap,'c',[320,160],[384,160],'TIM','GND',0,cap.capacitance+' '+cap.initialVoltage+' '+cap.initialVoltage);
 two(trigger,diac?'203':'187',[96,240],[160,240],diac?'TIM':'MID',diac?'MID':'LED',0,params.join(' '));
 two(discharge,'r',[320,240],[384,240],diac?'MID':'TIM',diac?'LED':'MID',0,String(discharge.resistance));
 two(led,'162',[96,320],[160,320],'LED','GND',2,[model,led.R,led.G,led.B,led.maxBC].join(' '));
 two(meter,'p',[320,320],[384,320],'TIM','GND',3,'0 0 0');
 emit(grounds[0],'g',[96,400],[96,416],0);lab([96,400],'GND');
 const gidx=mapping.at(-1).index;for(const e of grounds.slice(1))mapping.push({uid:e.uid??null,label:e.label??null,index:gidx,code:'g'});
 const nets=Object.entries(nodes).map(([name,n])=>({name:'RELAX_'+name,vertices:[...points].filter(([k])=>find(k)===n).map(([,p])=>p)}));
 return {circuit:lines.join('\n')+'\n',mapping,nets,netCount:6,elementCount:9,wireSegments:segments.length,experimental:true,
 warnings:['Simulation-only Prüfkandidat; Originalwerte und Schwellenschalterparameter übernommen, elektrische Gleichwertigkeit nicht nachgewiesen.',
 'Potentiometer-Schleifer aus Geometrie abgeleitet; Widerstandsaufteilung und Slider-Quantisierung müssen verglichen werden.',
 'Messgerät als idealer Zweipol-Spannungsprobe (unendlicher Eingangswiderstand) dargestellt; ursprüngliche Anzeige/Dezimalstellen nicht übernommen.',
 'Masse zusammengeführt, Ziel mit Netzlabels neu angeordnet. Engine-Zeitschritt 5 µs statt Originaleinstellung. Text-/Scope-Konfiguration nicht übernommen.']};
}
