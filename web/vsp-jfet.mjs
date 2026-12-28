// SPDX-License-Identifier: GPL-2.0-or-later
// Strict adapter for a JFET current-source / resistor comparison.
// Pin and model semantics are experimental; original bytes remain unchanged.
import {parseDecoded} from './vsp.mjs';
import {wireVertices} from './vsp-analysis.mjs';
const need=(v,msg)=>{if(!v)throw Error(msg);};
const num=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
const key=p=>p.join(',');
function anchor(e,end=false){
 const p=[e[end?'x2':'x']??0,e[end?'y2':'y']??0];
 need(p.every(v=>Number.isSafeInteger(v)&&Math.abs(v)<=100000),'Ungültige Koordinaten');return p;
}
export function convertJfet(input){
 const {root,content}=parseDecoded(input),items=content.elements;
 need(root.chipLayout==null&&(root.bundledPresets===undefined||root.bundledPresets==='[]'),'Benutzerdefinierte Modelle nicht unterstützt');
 need(items.length<=100,'JFET-Netz zu groß');
 const allowed=new Set(['Wire','Text','Ground','Rail','Pot','Resistor','LED','NJFet','Ammeter','Voltmeter']);
 need(items.every(e=>allowed.has(e.name)),'Nicht unterstütztes JFET-Bauteil');
 const by=t=>items.filter(e=>e.name===t);
 const one=t=>{const a=by(t);need(a.length===1,'Genau ein '+t+' erforderlich');return a[0];};
 const fet=one('NJFet'),rail=one('Rail'),pot=one('Pot'),res=one('Resistor'),vm=one('Voltmeter');
 const leds=by('LED'),am=by('Ammeter'),grounds=by('Ground');
 need(leds.length===2&&am.length===2&&grounds.length===4,'Abweichende JFET-Vergleichstopologie');
 need(items.filter(e=>!['Wire','Text','Ammeter','Voltmeter'].includes(e.name)).every(e=>(e.flags??0)===0),'Nicht unterstützte Bauteilflags');
 need(am.concat(vm).every(e=>e.flags===1&&e.value_type===0&&Number.isInteger(e.decimal_places)&&num(e.decimal_places,0,6)),'Messgerätmodell nicht unterstützt');
 need(rail.waveform===0&&num(rail.maxVoltage,.001,100)&&num(rail.frequency,.001,1e6)&&rail.bias===0&&rail.phaseShift===0&&rail.dutyCycle===.5&&rail.internalResistance===0,'Nur ideale DC-Rail unterstützt');
 const a=anchor(pot),b=anchor(pot,true),f=anchor(fet),z=anchor(fet,true);
 need(b[0]-a[0]===100&&a[1]===b[1]&&pot.type==='LINEAR'&&num(pot.max_resistance,.01,1e9)&&num(pot.turn_pos,.005,.995),'Potentiometer-Modell/Geometrie nicht unterstützt');
 need(z[0]-f[0]===50&&z[1]===f[1]&&(fet.is_flipped??false)===false&&fet.hasBodyDiode===false&&fet.enableBodyTerminal===false&&num(fet.thresholdVoltage,-20,-.001)&&num(fet.Kn,1e-8,10),'JFET-Modell/Geometrie nicht unterstützt');
 need(num(res.resistance,.01,1e12)&&grounds.every(g=>g.symbolType===0),'R/Masse-Modell nicht unterstützt');
 for(const led of leds){const d=led.parameters;
  need(d&&d.name==null&&d.metadata===0&&num(d.saturationCurrent,1e-18,1e-4)&&num(d.seriesResistance,0,1e6)&&num(d.emissionCoefficient,.1,10)&&d.breakdownVoltage===0&&num(d.forwardCurrent,1e-12,100)&&[led.R,led.G,led.B].every(v=>num(v,0,1))&&num(led.maxBC,1e-12,100),'Nicht unterstütztes LED-Modell');
 }
 const parents=new Map(),points=new Map(),segments=[],bodies=[];
 const add=p=>{const k=key(p);if(!parents.has(k)){parents.set(k,k);points.set(k,p);}return k;};
 function find(k){let r=k;while(parents.get(r)!==r)r=parents.get(r);while(k!==r){const p=parents.get(k);parents.set(k,r);k=p;}return r;}
 function join(a,b){const x=find(add(a)),y=find(add(b));if(x!==y)parents.set(y,x);}
 for(const w of by('Wire')){
  const v=wireVertices(w).map(p=>[p.x,p.y]);
  for(let n=1;n<v.length;n++){join(v[n-1],v[n]);segments.push([v[n-1],v[n]]);}
 }
 const port=p=>find(add(p));
 for(const e of [pot,res,vm,...leds,...am]){
  const p=anchor(e),q=anchor(e,true);
  need(key(p)!==key(q)&&(p[0]===q[0]||p[1]===q[1]),'Bauteilachse nicht unterstützt');
  add(p);add(q);bodies.push([p,q]);
 }
 const g=anchor(grounds[0]);add(g);for(const x of grounds.slice(1))join(g,anchor(x));
 const nodes={GND:port(g),RAIL:port(anchor(rail)),SUP:port([a[0]+50,a[1]-50]),D:port([z[0],z[1]-50]),S:port([z[0],z[1]+50]),R:port(anchor(res)),RL:port(anchor(res,true))};
 const pair=(e,n,m)=>port(anchor(e))===n&&port(anchor(e,true))===m;
 need(new Set(Object.values(nodes)).size===7,'Sieben getrennte Knotengruppen erforderlich');
 need(port(a)===nodes.GND&&port(b)===nodes.RAIL&&port(f)===nodes.S,'Potentiometer oder Gate-Source-Verbindung abweichend');
 need(pair(vm,nodes.SUP,nodes.GND),'Spannungsmessung abweichend');
 const pick=(list,n,m)=>{const a=list.filter(e=>pair(e,n,m));need(a.length===1,'Zweigverbindung fehlt/mehrdeutig');return a[0];};
 const a1=pick(am,nodes.SUP,nodes.D),a2=pick(am,nodes.SUP,nodes.R),l1=pick(leds,nodes.S,nodes.GND),l2=pick(leds,nodes.RL,nodes.GND);
 need([...points.keys()].every(k=>Object.values(nodes).includes(find(k))),'Zusätzliche Knotengruppe');
 const geometry=[...segments,...bodies];need(geometry.length<=256,'Geometrie zu groß');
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
 const lines=['$ 1 0.000005 10.391409633455755 50 5 50'],mapping=[];
 const models=new Map();
 for(const led of leds){
  const d=led.parameters,values=[d.saturationCurrent,d.seriesResistance,d.emissionCoefficient,d.breakdownVoltage,d.forwardCurrent];
  const name='vsp_jfet_led_'+values.map(v=>String(v).replace(/[^a-zA-Z0-9]/g,c=>c==='-'?'m':'p')).join('_');
  if(!models.has(name)){models.set(name,values);lines.push('34 '+name+' 0 '+values.join(' '));}
  models.set(led,name);
 }
 let index=0;
 function emit(e,code,a,b,flags,tail=''){
  lines.push([code,...a,...b,flags,...(tail?[tail]:[])].join(' '));
  if(e)mapping.push({uid:e.uid??null,label:e.label??null,index,code});index++;
 }
 const lab=(p,n,dir=1)=>emit(null,'207',p,[p[0]+32*dir,p[1]],0,'JFET_'+n);
 const two=(e,code,a,b,n,m,flags,tail)=>{emit(e,code,a,b,flags,tail);lab(a,n,-1);lab(b,m);};
 emit(rail,'R',[96,64],[96,32],0,[0,rail.frequency,rail.maxVoltage,0,0,.5].join(' '));lab([96,64],'RAIL');
 emit(pot,'174',[320,64],[384,64],5,pot.max_resistance+' '+pot.turn_pos+' Supply');lab([320,64],'GND',-1);lab([384,64],'RAIL');lab([352,80],'SUP');
 two(vm,'p',[96,160],[160,160],'SUP','GND',3,'0 0 0');
 two(a1,'370',[320,160],[384,160],'SUP','D',3,'0 0');
 two(a2,'370',[544,160],[608,160],'SUP','R',3,'0 0');
 emit(fet,'j',[320,240],[384,240],0,fet.thresholdVoltage+' '+fet.Kn);
 lab([320,240],'S',-1);lab([384,256],'S');lab([384,224],'D');
 two(res,'r',[544,240],[608,240],'R','RL',0,String(res.resistance));
 const ledTail=e=>[models.get(e),e.R,e.G,e.B,e.maxBC].join(' ');
 two(l1,'162',[320,320],[384,320],'S','GND',2,ledTail(l1));
 two(l2,'162',[544,320],[608,320],'RL','GND',2,ledTail(l2));
 emit(grounds[0],'g',[96,400],[96,416],0);lab([96,400],'GND');
 const gidx=mapping.at(-1).index;for(const e of grounds.slice(1))mapping.push({uid:e.uid??null,label:e.label??null,index:gidx,code:'g'});
 const nets=Object.entries(nodes).map(([name,n])=>({name:'JFET_'+name,vertices:[...points].filter(([k])=>find(k)===n).map(([,p])=>p)}));
 return {circuit:lines.join('\n')+'\n',mapping,nets,netCount:7,elementCount:10,wireSegments:segments.length,experimental:true,
 warnings:['JFET G/S/D aus beobachteter Geometrie und Vergleichstopologie abgeleitet; Kn direkt als Engine-beta angenommen, keine VoltSim-Laufzeitverifikation.',
 'Potentiometer bleibt belasteter Spannungsteiler; Schleiferposition kann quantisiert werden.',
 'Amperemeter ideal, Spannungsprobe ohne Last; Anzeigeformat und Text nicht übernommen. Gate-Diode verwendet Engine-Standardmodell.',
 'Neu angeordnete Netzlabels, gemeinsame Masse. Elektrische Gleichwertigkeit nicht nachgewiesen.']};
}
