// SPDX-License-Identifier: GPL-2.0-or-later
// Explicit experimental adapter for a single verified structural pattern:
// Zener-referenced op-amp/NPN series voltage regulator. Not a generic pin mapper.
import {parseDecoded} from './vsp.mjs';
import {wireVertices} from './vsp-analysis.mjs';
const number=(n,lo,hi)=>typeof n==='number'&&Number.isFinite(n)&&n>=lo&&n<=hi;
const need=(v,msg)=>{if(!v)throw Error(msg);};
const key=p=>p.join(',');
function anchor(e,end=false){
 const p=[e[end?'x2':'x']??0,e[end?'y2':'y']??0];
 need(p.every(v=>Number.isSafeInteger(v)&&Math.abs(v)<=100000),'Ungültige Koordinaten');return p;
}
export function convertRegulator(input){
 const {root,content}=parseDecoded(input),items=content.elements;
 need(root.chipLayout==null&&(root.bundledPresets===undefined||root.bundledPresets==='[]'),'Benutzerdefinierte Modelle nicht unterstützt');
 need(items.length<=100,'Regler-Adapter: zu viele Elemente');
 const allowed=new Set(['Wire','Resistor','Opamp','NTransistor','ZenerDiode','TriangleSource','Ground','Text']);
 need(items.every(e=>allowed.has(e.name)),'Unbekanntes Bauteil im Regler');
 const by=t=>items.filter(e=>e.name===t);
 const single=t=>{const a=by(t);need(a.length===1,'Genau ein '+t+' erforderlich');return a[0];};
 const op=single('Opamp'),q=single('NTransistor'),z=single('ZenerDiode'),s=single('TriangleSource'),g=single('Ground'),res=by('Resistor');
 need(res.length===5&&by('Wire').length>0,'Regler benötigt fünf Widerstände und Leitungen');
 const [ox,oy]=anchor(op),[qx,qy]=anchor(q);
 need(key(anchor(op,true))===key([ox+100,oy])&&op.flags===8&&number(op.Gain,1000,1e7)&&number(op.Max_Output,1,100)&&number(op.Min_Output,-100,0),'OPV-Geometrie, Flags oder Modell nicht unterstützt');
 need(key(anchor(q,true))===key([qx,qy-50])&&q.flags===1&&q.height===25&&number(q.beta,10,1000),'NPN-Geometrie oder Modell nicht unterstützt');
 need(s.waveform===3&&number(s.frequency,.1,1e5)&&number(s.maxVoltage,.001,100)&&number(s.bias,0,100)&&s.bias>s.maxVoltage&&s.phaseShift===0&&s.dutyCycle===.5&&s.internalResistance===0,'Quellmodell nicht unterstützt');
 need(g.symbolType===0,'Massemodell nicht unterstützt');
 const d=z.parameters;
 need(d&&d.name==null&&d.metadata===0&&number(d.saturationCurrent,1e-18,1e-4)&&d.seriesResistance===0&&number(d.emissionCoefficient,1,4)&&number(d.breakdownVoltage,1,100)&&d.breakdownVoltage===z.breakdown_voltage&&number(d.forwardCurrent,.000001,10),'Zener-Modell nicht unterstützt');
 for(const e of res)need(number(e.resistance,.01,1e9),'Ungültiger Widerstand');
 const parents=new Map(),points=new Map(),segments=[],terminals=[];
 const add=p=>{const k=key(p);if(!parents.has(k)){parents.set(k,k);points.set(k,p);}return k;};
 function find(k){let r=k;while(parents.get(r)!==r)r=parents.get(r);while(k!==r){const p=parents.get(k);parents.set(k,r);k=p;}return r;}
 function join(a,b){const x=find(add(a)),y=find(add(b));if(x!==y)parents.set(y,x);}
 for(const w of by('Wire')){
  const p=wireVertices(w).map(p=>[p.x,p.y]);
  for(let n=1;n<p.length;n++){join(p[n-1],p[n]);segments.push([p[n-1],p[n]]);}
 }
 function port(p){terminals.push(p);return find(add(p));}
 // Candidate port mapping follows the observed geometry and upstream regulator example.
 // Upper input = +, lower = -, transistor left = C, right = E.
 const n={plus:port([ox,oy-25]),minus:port([ox,oy+25]),base:port(anchor(op,true)),
  collector:port([qx-25,qy-50]),emitter:port([qx+25,qy-50]),ground:port(anchor(g)),supply:port(anchor(s))};
 const base=port(anchor(q)),za=port(anchor(z)),zk=port(anchor(z,true));
 need(base===n.base&&za===n.ground&&zk===n.plus,'Basis- oder Zeneranschluss nicht eindeutig');
 need(new Set(Object.values(n)).size===7,'Sieben getrennte Knotengruppen erforderlich');
 const pairs=res.map(e=>({e,a:port(anchor(e)),b:port(anchor(e,true))}));
 const expected=[[n.supply,n.collector],[n.collector,n.plus],[n.emitter,n.minus],[n.minus,n.ground],[n.emitter,n.ground]];
 const roles=['input-series','zener-bias','feedback-top','feedback-bottom','load'];
 const resistors=expected.map(([a,b],i)=>{
  const found=pairs.filter(p=>(p.a===a&&p.b===b)||(p.a===b&&p.b===a));need(found.length===1,'Widerstandsverbindung fehlt/mehrdeutig: '+roles[i]);return found[0].e;
 });
 need(new Set(resistors).size===5&&[...points.keys()].every(k=>Object.values(n).includes(find(k))),'Zusätzliche oder unverbundene Leitungsgruppen');
 need(segments.length<=256,'Zu viele Leitungssegmente');
 // No implicit interior connections: reject all ambiguous crossings or overlaps.
 for(const p of points.values())for(const [a,b] of segments){
  const inner=a[0]===b[0]?p[0]===a[0]&&p[1]>Math.min(a[1],b[1])&&p[1]<Math.max(a[1],b[1]):
   p[1]===a[1]&&p[0]>Math.min(a[0],b[0])&&p[0]<Math.max(a[0],b[0]);
  need(!inner,'Nicht aufgelöster Leitungsinnenpunkt');
 }
 for(let a=0;a<segments.length;a++)for(let b=a+1;b<segments.length;b++){
  const [p,q]=segments[a],[v,w]=segments[b];
  const x=Math.max(Math.min(p[0],q[0]),Math.min(v[0],w[0])),X=Math.min(Math.max(p[0],q[0]),Math.max(v[0],w[0]));
  const y=Math.max(Math.min(p[1],q[1]),Math.min(v[1],w[1])),Y=Math.min(Math.max(p[1],q[1]),Math.max(v[1],w[1]));
  if(x>X||y>Y)continue;
  const k=key([x,y]);need(x===X&&y===Y&&[key(p),key(q)].includes(k)&&[key(v),key(w)].includes(k),'Leitungskreuzung oder Überlappung');
 }
 const geometry=[...points.values(),...items.filter(e=>e.name!=='Text').flatMap(e=>[anchor(e),anchor(e,true)])];
 const minx=Math.min(...geometry.map(p=>p[0])),miny=Math.min(...geometry.map(p=>p[1]));
 const transform=p=>{const a=[(p[0]-minx)*16/25+64,(p[1]-miny)*16/25+64];need(a.every(v=>Number.isInteger(v)&&v<=16384),'Regler benötigt das beobachtete 25er-Raster');return a;};
 const model='vsp_zener_'+[d.saturationCurrent,d.emissionCoefficient,d.breakdownVoltage,d.forwardCurrent].map(v=>String(v).replace(/[^a-zA-Z0-9]/g,c=>c==='-'?'m':'p')).join('_');
 const lines=['$ 1 0.000005 10.391409633455755 50 5 50','34 '+model+' 0 '+[d.saturationCurrent,d.seriesResistance,d.emissionCoefficient,d.breakdownVoltage,d.forwardCurrent].join(' ')],mapping=[];
 let index=0;
 function emit(e,code,a,b,flags,tail=''){
  lines.push([code,...transform(a),...transform(b),flags,...(tail?[tail]:[])].join(' '));
  mapping.push({uid:e.uid??null,label:e.label??null,index:index++,code});
 }
 for(const e of items){
  const a=anchor(e),b=anchor(e,true);
  switch(e.name){
   case 'Wire':{const v=wireVertices(e).map(p=>[p.x,p.y]);for(let k=1;k<v.length;k++)emit(e,'w',v[k-1],v[k],0);break;}
   case 'Resistor':emit(e,'r',a,b,0,String(e.resistance));break;
   case 'Ground':emit(e,'g',a,b,0);break;
   case 'TriangleSource':emit(e,'R',a,b,0,[3,e.frequency,e.maxVoltage,e.bias,0,.5].join(' '));break;
   case 'Opamp':emit(e,'a',a,b,9,[e.Max_Output,e.Min_Output,1e6,0,0,e.Gain].join(' '));break;
   case 'NTransistor':emit(e,'t',a,b,1,[1,0,0,e.beta,'default'].join(' '));break;
   case 'ZenerDiode':emit(e,'z',a,b,2,model);break;
   case 'Text':break;
  }
 }
 return {circuit:lines.join('\n')+'\n',mapping,netCount:7,elementCount:index,experimental:true,
  outputEstimate:d.breakdownVoltage*(1+resistors[2].resistance/resistors[3].resistance),
  warnings:['Experimentelle Pinzuordnung aus Originalgeometrie und Upstream-Referenz: OPV + oben / − unten, NPN C links / E rechts.','TriangleSource als einpolige Rail gegen Masse interpretiert; keine VoltSim-Laufzeitverifikation.','BJT-Standardmodell und OPV-GBW 1 MHz angenommen; Zenerparameter direkt übernommen.','Text-/Scope-Daten verbleiben in der Originaldatei. Sollwert ist idealisiert, keine elektrische Modellgleichheit.']};
}
