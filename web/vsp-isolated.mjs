// SPDX-License-Identifier: GPL-2.0-or-later
// Strict source-topology adapters. No implicit electrical junctions.
import {parseDecoded} from './vsp.mjs';
import {wireVertices} from './vsp-analysis.mjs';
const need=(v,msg)=>{if(!v)throw Error(msg);};
const num=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
const key=p=>p.join(',');
export function anchor(e,end=false){
 const p=[e[end?'x2':'x']??0,e[end?'y2':'y']??0];
 need(p.every(v=>Number.isSafeInteger(v)&&Math.abs(v)<=100000),'Ungültige Koordinaten');return p;
}
export function setup(input,allowed){
 const {root,content}=parseDecoded(input),items=content.elements;
 need(root.chipLayout==null&&(root.bundledPresets===undefined||root.bundledPresets==='[]'),'Benutzerdefinierte Modelle nicht unterstützt');
 need(items.length<=100&&items.every(e=>allowed.includes(e.name)),'Nicht unterstütztes Bauteil oder Netz zu groß');
 need(items.filter(e=>!['Wire','Text'].includes(e.name)).every(e=>(e.flags??0)===0),'Nicht unterstützte Bauteilflags');
 const by=t=>items.filter(e=>e.name===t);
 const one=t=>{const a=by(t);need(a.length===1,'Genau ein '+t+' erforderlich');return a[0];};
 const parents=new Map(),points=new Map(),segments=[],bodies=[];
 const add=p=>{const k=key(p);if(!parents.has(k)){parents.set(k,k);points.set(k,p);}return k;};
 function find(k){let r=k;while(parents.get(r)!==r)r=parents.get(r);while(k!==r){const p=parents.get(k);parents.set(k,r);k=p;}return r;}
 function join(a,b){const x=find(add(a)),y=find(add(b));if(x!==y)parents.set(y,x);}
 for(const w of by('Wire')){
  const v=wireVertices(w).map(p=>[p.x,p.y]);
  for(let n=1;n<v.length;n++){join(v[n-1],v[n]);segments.push([v[n-1],v[n]]);}
 }
 const port=p=>find(add(p));
 function axis(e){const a=anchor(e),b=anchor(e,true);need(key(a)!==key(b)&&(a[0]===b[0]||a[1]===b[1]),'Bauteilachse nicht unterstützt');add(a);add(b);bodies.push([a,b]);}
 function ground(count){const gs=by('Ground');need(gs.length===count&&gs.every(g=>g.symbolType===0),'Massemodell/Anzahl abweichend');
  const g=anchor(gs[0]);add(g);for(const x of gs.slice(1))join(g,anchor(x));return gs;}
 const pair=(e,n,m)=>port(anchor(e))===n&&port(anchor(e,true))===m;
 const either=(e,n,m)=>pair(e,n,m)||pair(e,m,n);
 function validate(nodes){
  need(new Set(Object.values(nodes)).size===Object.keys(nodes).length,'Knotengruppen nicht getrennt');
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
 }
 const nets=nodes=>Object.entries(nodes).map(([name,n])=>({name,vertices:[...points].filter(([k])=>find(k)===n).map(([,p])=>p)}));
 return {by,one,port,axis,ground,pair,either,validate,nets,segments};
}
export function source(e,wave){need(e.waveform===wave&&num(e.maxVoltage,.001,1000)&&num(e.frequency,.001,1e6)&&e.bias===0&&e.phaseShift===0&&e.dutyCycle===.5&&e.internalResistance===0,'Quellmodell nicht unterstützt');return [wave,e.frequency,e.maxVoltage,0,0,.5].join(' ');}
export function writer(prefix,step=.000005){
 const lines=['$ 1 '+step+' 10.391409633455755 50 5 50'],mapping=[];let index=0,physical=0;
 function emit(e,code,a,b,flags,tail=''){lines.push([code,...a,...b,flags,...(tail?[tail]:[])].join(' '));if(e){mapping.push({uid:e.uid??null,label:e.label??null,index,code});physical++;}index++;}
 const lab=(p,n,dir=1)=>emit(null,'207',p,[p[0]+32*dir,p[1]],0,prefix+n);
 const two=(e,code,a,b,n,m,flags,tail)=>{emit(e,code,a,b,flags,tail);lab(a,n,-1);lab(b,m);};
 function ground(gs,a){emit(gs[0],'g',a,[a[0],a[1]+16],0);lab(a,'GND');const i=mapping.at(-1).index;for(const e of gs.slice(1))mapping.push({uid:e.uid??null,label:e.label??null,index:i,code:'g'});}
 function finish(g,nodes,warnings){return {circuit:lines.join('\n')+'\n',mapping,nets:g.nets(nodes).map(n=>({...n,name:prefix+n.name})),netCount:Object.keys(nodes).length,elementCount:physical,wireSegments:g.segments.length,experimental:true,warnings};}
 const model=(name,values)=>lines.splice(1,0,'34 '+name+' 0 '+values.join(' '));
 return {emit,lab,two,ground,finish,model};
}
export function convertTriode(input){
 const g=setup(input,['Wire','Text','Ground','Rail','ACRail','Pot','Resistor','Capacitor','Triode']);
 const {one,by,port,pair,either}=g,tri=one('Triode'),ac=one('ACRail'),dc=one('Rail'),pot=one('Pot'),cap=one('Capacitor'),res=by('Resistor'),gs=g.ground(3);
 need(res.length===3&&res.every(e=>num(e.resistance,.01,1e12)),'Drei Widerstände erforderlich');
 need(num(cap.capacitance,1e-15,10)&&num(cap.initialVoltage,-1000,1000)&&cap.internalResistance===0,'Kondensatormodell nicht unterstützt');
 const a=anchor(tri),b=anchor(tri,true),p=anchor(pot),q=anchor(pot,true);
 need(b[0]-a[0]===100&&a[1]===b[1]&&Object.keys(tri).every(k=>['name','x','y','x2','y2','height','flags','label','uid'].includes(k)),'Triodengeometrie oder unbekannte Kennlinie');
 need(q[0]-p[0]===100&&p[1]===q[1]&&pot.type==='LINEAR'&&num(pot.max_resistance,.01,1e10)&&num(pot.turn_pos,0,1),'Potentiometer nicht unterstützt');
 for(const e of [...res,pot,cap])g.axis(e);
 const nodes={GND:port(anchor(gs[0])),IN:port(anchor(ac)),BPLUS:port(anchor(dc)),GRID:port(a),PLATE:port([b[0],b[1]-75]),CATH:port([b[0]-25,b[1]+75]),OUT:port(anchor(cap,true))};
 need(port(p)===nodes.GND&&port(q)===nodes.IN&&port([p[0]+50,p[1]-50])===nodes.GRID,'Potentiometeranschlüsse abweichend');
 need(pair(cap,nodes.PLATE,nodes.OUT),'Koppelkondensator-Polarität abweichend');
 const pick=(n,m)=>{const a=res.filter(e=>either(e,n,m));need(a.length===1,'Widerstandsverbindung fehlt/mehrdeutig');return a[0];};
 const ra=pick(nodes.BPLUS,nodes.PLATE),rk=pick(nodes.CATH,nodes.GND),rl=pick(nodes.OUT,nodes.GND);
 g.validate(nodes);
 const w=writer('TRIODE_'),{emit,lab,two}=w;
 emit(ac,'R',[96,64],[96,32],0,source(ac,1));lab([96,64],'IN');
 emit(dc,'R',[544,64],[544,32],0,source(dc,0));lab([544,64],'BPLUS');
 const position=Math.max(.005,Math.min(.995,pot.turn_pos));
 emit(pot,'174',[320,64],[384,64],5,pot.max_resistance+' '+position+' Volume');lab([320,64],'GND',-1);lab([384,64],'IN');lab([352,80],'GRID');
 emit(tri,'173',[96,240],[160,240],2,'93 680');lab([96,240],'GRID',-1);lab([160,208],'PLATE');lab([144,272],'CATH',-1);
 two(ra,'r',[320,160],[384,160],'BPLUS','PLATE',0,String(ra.resistance));
 two(rk,'r',[320,240],[384,240],'CATH','GND',0,String(rk.resistance));
 two(cap,'c',[544,160],[608,160],'PLATE','OUT',0,cap.capacitance+' '+cap.initialVoltage+' '+cap.initialVoltage);
 // Preserve source orientation for output measurement when its terminals are reversed.
 two(rl,'r',[544,240],[608,240],pair(rl,nodes.OUT,nodes.GND)?'OUT':'GND',pair(rl,nodes.OUT,nodes.GND)?'GND':'OUT',0,String(rl.resistance));
 w.ground(gs,[96,352]);
 return w.finish(g,nodes,['Triode: keine Kennlinienparameter im Export; Engine-Standard mu=93, kg1=680 angenommen. Pinbelegung aus Geometrie/Topologie abgeleitet.',
 'Potentiometer: Engine begrenzt Endlagen auf 0,5–99,5 %, Originalstellung '+pot.turn_pos+' → Ziel '+position+'; Slider-Quantisierung möglich.',
 'Textobjekte ausgelassen, Scope-Referenzen im Bericht. Neu angeordnete Netzlabels. Keine elektrische Originalgleichheit nachgewiesen.']);
}
export function convertOptocoupler(input){
 const g=setup(input,['Wire','Text','Ground','Rail','DCVoltage','Resistor','Switch','OptoCoupler','Bulb']);
 const {one,port,pair}=g,o=one('OptoCoupler'),rail=one('Rail'),dc=one('DCVoltage'),r=one('Resistor'),s=one('Switch'),lamp=one('Bulb'),gs=g.ground(1);
 const a=anchor(o),b=anchor(o,true);
 need(b[0]-a[0]===100&&a[1]===b[1]&&Object.keys(o).every(k=>['name','x','y','x2','y2','height','flags','label','uid'].includes(k)),'Optokopplergeometrie oder unbekanntes Modell');
 need(num(r.resistance,.01,1e12)&&[0,1].includes(s.position)&&s.momentary===false,'Schalter/R-Modell nicht unterstützt');
 need(num(lamp.rated_power,.0001,1000)&&num(lamp.rated_volt,.01,1000)&&num(lamp.warmup_t,1e-6,100)&&num(lamp.cooldown_t,1e-6,100),'Lampenmodell nicht unterstützt');
 for(const e of [dc,r,s,lamp])g.axis(e);
 const nodes={GND:port(anchor(gs[0])),CTRL:port(anchor(rail)),SW:port(anchor(s,true)),ANODE:port([a[0]-25,a[1]+25]),COL:port([b[0]+25,b[1]+25]),EMIT:port([b[0]+25,b[1]+75]),LOAD:port(anchor(dc,true))};
 need(port([a[0]-25,a[1]+75])===nodes.GND&&pair(s,nodes.CTRL,nodes.SW)&&pair(r,nodes.SW,nodes.ANODE),'Eingangsstromkreis abweichend');
 need(pair(dc,nodes.EMIT,nodes.LOAD)&&pair(lamp,nodes.LOAD,nodes.COL),'Ausgangsstromkreis abweichend');
 g.validate(nodes);
 const w=writer('OPTO_'),{emit,lab,two}=w;
 emit(rail,'R',[96,64],[96,32],0,source(rail,0));lab([96,64],'CTRL');
 two(s,'s',[96,144],[160,144],'CTRL','SW',0,s.position+' false');
 two(r,'r',[96,224],[160,224],'SW','ANODE',0,String(r.resistance));
 emit(o,'407',[320,192],[352,192],0);
 lab([320,192],'ANODE',-1);lab([320,224],'GND',-1);lab([416,192],'COL');lab([416,224],'EMIT');
 two(lamp,'181',[608,144],[672,144],'LOAD','COL',0,[300,lamp.rated_power,lamp.rated_volt,lamp.warmup_t,lamp.cooldown_t].join(' '));
 two(dc,'v',[608,304],[672,304],'EMIT','LOAD',0,source(dc,0));
 w.ground(gs,[96,352]);
 return w.finish(g,nodes,['Optokoppler: keine CTR/LED-/Transistorkennlinie im Export; CircuitJS-Standardmodell (CTR-Skalierung 1) verwendet. Pinbelegung geometrisch abgeleitet.',
 'Schalterstellung 0=geschlossen, 1=offen angenommen. Lampe: Original-Nennwerte/Zeitkonstanten, Starttemperatur 300 K angenommen.',
 'Ausgangsnetz bleibt ohne gemeinsame Masseleitung; keine elektrische Überbrückung der Optokopplerbarriere. Solver kann einen numerischen Bezug für potentialfreie Netze setzen.',
 'Nur Simulation, kein Nachweis realer Isolationsfestigkeit oder elektrischer Originalgleichheit.']);
}
