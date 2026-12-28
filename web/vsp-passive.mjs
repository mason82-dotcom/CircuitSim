// SPDX-License-Identifier: GPL-2.0-or-later
// Conservative, grounded two-terminal passive networks. Explicit vertices only.
// This is an experimental VoltSim interoperability adapter, not a generic netlist reader.
import {parseDecoded} from './vsp.mjs';
import {wireVertices} from './vsp-analysis.mjs';
const need=(ok,msg)=>{if(!ok)throw Error(msg);};
const finite=n=>typeof n==='number'&&Number.isFinite(n);
const positive=n=>finite(n)&&n>0&&n<=1e12;
const key=p=>p.join(',');
function anchor(e,end=false){
 const p=[e[end?'x2':'x']??0,e[end?'y2':'y']??0];
 need(p.every(v=>Number.isSafeInteger(v)&&Math.abs(v)<=100000),'Ungültige Koordinaten');return p;
}
export function convertPassive(input){
 const {root,content}=parseDecoded(input),items=content.elements;
 need(root.chipLayout==null&&(root.bundledPresets===undefined||root.bundledPresets==='[]'),'Benutzerdefinierte Modelle nicht unterstützt');
 need(items.length<=200,'Passivnetz: maximal 200 Datensätze');
 const allowed=new Set(['Wire','Post','Text','Ground','Resistor','Capacitor','Inductor','ACVoltage','DCVoltage','Rail']);
 need(items.every(e=>allowed.has(e.name)),'Nicht unterstütztes Bauteil im Passivnetz');
 const parents=new Map(),points=new Map(),segments=[],bodies=[],parts=[],grounds=[],posts=[];
 const add=p=>{const k=key(p);if(!parents.has(k)){parents.set(k,k);points.set(k,p);}return k;};
 function find(k){let r=k;while(parents.get(r)!==r)r=parents.get(r);while(k!==r){const p=parents.get(k);parents.set(k,r);k=p;}return r;}
 function join(a,b){const x=find(add(a)),y=find(add(b));if(x!==y)parents.set(y,x);}
 for(const e of items){
  if(e.name==='Text')continue;
  const a=anchor(e),b=anchor(e,true);
  if(e.name==='Wire'){
   const v=wireVertices(e).map(p=>[p.x,p.y]);
   for(let j=1;j<v.length;j++){join(v[j-1],v[j]);segments.push([v[j-1],v[j]]);}
   continue;
  }
  if(e.name==='Post'){need(key(a)===key(b),'Mehrdeutiger Post');posts.push(a);continue;}
  if(e.name==='Ground'){
   need(e.symbolType===0,'Massemodell nicht unterstützt');
   add(a);grounds.push(e);continue;
  }
  need((e.flags??0)===0,'Nicht unterstützte Bauteilflags: '+e.name);
  const single=e.name==='Rail';
  need(key(a)!==key(b)&&(a[0]===b[0]||a[1]===b[1]),'Nur orthogonale Bauteilachsen unterstützt');
  add(a);if(!single){add(b);bodies.push([a,b]);}
  let code,tail,source=false;
  switch(e.name){
   case 'Resistor':
    need(positive(e.resistance),'Ungültiger Widerstand');code='r';tail=String(e.resistance);break;
   case 'Capacitor':
    need(positive(e.capacitance)&&finite(e.initialVoltage)&&e.internalResistance===0,'Nicht unterstütztes Kondensatormodell');
    code='c';tail=e.capacitance+' '+e.initialVoltage+' '+e.initialVoltage;break;
   case 'Inductor':
    need(positive(e.inductance)&&(e.initialCurrent??0)===0&&(e.internalResistance??0)===0,'Nicht unterstütztes Spulenmodell');
    code='l';tail=e.inductance+' 0 0';break;
   case 'ACVoltage':case 'DCVoltage':case 'Rail':{
    const expected=e.name==='ACVoltage'?1:0;
    need(e.waveform===expected&&positive(e.frequency)&&positive(e.maxVoltage)&&e.bias===0&&e.phaseShift===0&&e.dutyCycle===.5&&e.internalResistance===0,'Nur ideale DC-/Sinusquelle ohne Offset/Phase unterstützt');
    source=true;code=single?'R':'v';tail=[expected,e.frequency,e.maxVoltage,0,0,.5].join(' ');break;
   }
  }
  parts.push({e,a,b,single,code,tail,source});
 }
 need(grounds.length>0,'Passivnetz benötigt explizite Masse');
 need(parts.filter(p=>p.source).length===1&&parts.some(p=>p.code==='r'),'Genau eine Spannungsquelle und mindestens ein Widerstand erforderlich');
 need(segments.length<=512&&parts.length<=100,'Passivnetz zu groß');
 need(posts.every(p=>points.has(key(p))),'Freier Post');
 // Reject intersections or overlaps between physical axes and wire segments;
 // no implicit T-junction or crossing is converted.
 const geometry=[...segments,...bodies];
 need(points.size*geometry.length<=500000,'Geometrieprüfung zu groß');
 for(const p of points.values())for(const [a,b] of geometry){
  const inner=a[0]===b[0]?p[0]===a[0]&&p[1]>Math.min(a[1],b[1])&&p[1]<Math.max(a[1],b[1]):
   p[1]===a[1]&&p[0]>Math.min(a[0],b[0])&&p[0]<Math.max(a[0],b[0]);
  need(!inner,'Nicht aufgelöster Leitungs-/Bauteilinnenpunkt');
 }
 for(let i=0;i<geometry.length;i++)for(let j=i+1;j<geometry.length;j++){
  const [a,b]=geometry[i],[c,d]=geometry[j];
  const lo=[Math.max(Math.min(a[0],b[0]),Math.min(c[0],d[0])),Math.max(Math.min(a[1],b[1]),Math.min(c[1],d[1]))];
  const hi=[Math.min(Math.max(a[0],b[0]),Math.max(c[0],d[0])),Math.min(Math.max(a[1],b[1]),Math.max(c[1],d[1]))];
  if(lo[0]>hi[0]||lo[1]>hi[1])continue;
  const k=key(lo);need(key(lo)===key(hi)&&[key(a),key(b)].includes(k)&&[key(c),key(d)].includes(k),'Kreuzung oder Überlappung nicht unterstützt');
 }
 const ground=anchor(grounds[0]);
 for(const g of grounds.slice(1))join(ground,anchor(g));
 const gnd=find(key(ground)),nodes=new Map([[gnd,'VSP_GND']]),degrees=new Map(),adj=new Map();
 function label(k){if(!nodes.has(k))nodes.set(k,'VSP_N'+nodes.size);return nodes.get(k);}
 function connect(a,b){if(!adj.has(a))adj.set(a,new Set());adj.get(a).add(b);}
 for(const p of parts){
  p.n1=find(key(p.a));p.n2=p.single?gnd:find(key(p.b));
  need(p.n1!==p.n2,'Kurzgeschlossenes Bauteil: '+p.e.name);
  label(p.n1);label(p.n2);
  degrees.set(p.n1,(degrees.get(p.n1)||0)+1);degrees.set(p.n2,(degrees.get(p.n2)||0)+1);
  connect(p.n1,p.n2);connect(p.n2,p.n1);
 }
 need([...points.keys()].every(k=>nodes.has(find(k))),'Unverbundene Leitungsgruppe');
 need([...degrees].every(([k,n])=>n>=2||k===gnd),'Offener Zweig');
 const reached=new Set(),todo=[gnd];
 while(todo.length){const k=todo.pop();if(reached.has(k))continue;reached.add(k);todo.push(...(adj.get(k)||[]));}
 need(reached.size===nodes.size,'Potentialfreie oder getrennte Teilnetze');
 const lines=['$ 1 0.000005 10.391409633455755 50 5 50'],mapping=[];
 function emit(e,code,a,b,tail=''){
  const index=lines.length-1;
  lines.push([code,...a,...b,0,...(tail?[tail]:[])].join(' '));
  if(e)mapping.push({uid:e.uid??null,label:e.label??null,index,code});
 }
 const lab=(p,name,dir=1)=>emit(null,'207',p,[p[0]+32*dir,p[1]],name);
 for(let i=0;i<parts.length;i++){
  const p=parts[i],x=96+(i%3)*240,y=64+Math.floor(i/3)*80,a=[x,y],b=[x+64,y];
  emit(p.e,p.code,a,b,p.tail);
  lab(a,nodes.get(p.n1),-1);
  if(!p.single)lab(b,nodes.get(p.n2));
 }
 const gy=64+Math.ceil(parts.length/3)*80;
 emit(grounds[0],'g',[96,gy],[96,gy+16]);lab([96,gy],'VSP_GND');
 const groundIndex=mapping.at(-1).index;
 for(const g of grounds.slice(1))mapping.push({uid:g.uid??null,label:g.label??null,index:groundIndex,code:'g'});
 const nets=[...nodes].map(([k,name])=>({name,vertices:[...points].filter(([p])=>find(p)===k).map(([,p])=>p),
  terminals:parts.flatMap(p=>[p.n1===k?{uid:p.e.uid??null,label:p.e.label??null,port:0}:null,p.n2===k?{uid:p.e.uid??null,label:p.e.label??null,port:p.single?'implicit-ground':1}:null].filter(Boolean))}));
 return {circuit:lines.join('\n')+'\n',mapping,nets,netCount:nets.length,elementCount:parts.length+1,wireSegments:segments.length,experimental:true,
 warnings:['Verzweigtes Passivnetz aus expliziten Koordinaten rekonstruiert; Ziel neu angeordnet mit Netzlabels.','Alle expliziten Massezeichen zusammengeführt; Quellenpolarität und R/L/C-Modellannahmen wie bisherige Adapter.','Keine mehrpoligen Bauteile, zusätzlichen Quellen oder impliziten Kreuzungsverbindungen. Scope-/Textdaten verbleiben im Original.','Elektrischer Vergleich mit VoltSim noch offen.']};
}
