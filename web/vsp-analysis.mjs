// SPDX-License-Identifier: GPL-2.0-or-later
// Geometry-only analysis of decoded VoltSim projects. No inferred multi-pin connections.
import {fmPreflight} from './vsp-fm-preflight.mjs';
import {parseDecoded} from './vsp.mjs';
const types=new Map([
 ['Wire',{engine:'WireElm',code:'w',terminals:2,status:'geometry'}],
 ['Resistor',{engine:'ResistorElm',code:'r',terminals:2,status:'limited-converter',fields:['resistance']}],
 ['Inductor',{engine:'InductorElm',code:'l',terminals:2,status:'limited-converter',fields:['inductance','initialCurrent','internalResistance']}],
 ['Capacitor',{engine:'CapacitorElm',code:'c',terminals:2,status:'limited-converter',fields:['capacitance','initialVoltage','internalResistance']}],
 ['ACVoltage',{engine:'VoltageElm',code:'v',terminals:2,status:'limited-converter',fields:['waveform','frequency','maxVoltage','bias','phaseShift','dutyCycle','internalResistance']}],
 ['TriangleSource',{engine:'RailElm',code:'R',terminals:1,status:'pin-model-candidate',fields:['waveform','frequency','maxVoltage','bias','phaseShift','dutyCycle','internalResistance']}],
 ['Opamp',{engine:'OpAmpElm',code:'a',terminals:null,status:'pin-model-unresolved',fields:['flags','Max_Output','Min_Output','Gain']}],
 ['NTransistor',{engine:'TransistorElm',code:'t',terminals:null,status:'pin-model-unresolved',fields:['flags','height','beta','is_flipped']}],
 ['ZenerDiode',{engine:'ZenerElm',code:'z',terminals:2,status:'candidate',fields:['parameters','breakdown_voltage']}],
 ['DCVoltage',{engine:'VoltageElm',code:'v',terminals:2,status:'candidate',fields:['maxVoltage','bias','internalResistance']}],
 ['Rail',{engine:'RailElm',code:'R',terminals:1,status:'candidate',fields:['waveform','maxVoltage','bias','internalResistance']}],
 ['Ground',{engine:'GroundElm',code:'g',terminals:1,status:'candidate',fields:['symbolType']}],
 ['Diode',{engine:'DiodeElm',code:'d',terminals:2,status:'candidate',fields:['parameters']}],
 ['MosfetN',{engine:'MosfetElm',code:'f',terminals:null,status:'pin-model-unresolved',fields:['flags','is_flipped','hasBodyDiode','enableBodyTerminal','thresholdVoltage','Kn']}],
 ['IC555',{engine:'TimerElm',code:'165',terminals:null,status:'pin-model-unresolved'}],
 ['Pot',{engine:'PotElm',code:'174',terminals:null,status:'pin-model-unresolved',fields:['max_resistance','turn_pos','type']}],
 ['DCMotor',{engine:'DCMotorElm',code:'415',terminals:2,status:'candidate',fields:['gearRatio','torque_constant','armInd','armRes','I','mu']}],
 ['Probe',{engine:'ProbeElm',code:'p',terminals:null,status:'pin-model-unresolved',fields:['type','enable_display']}],
 ["Diac",{"engine":"DiacElm","code":"203","terminals":2,"status":"candidate","fields":["on_resistance","off_resistance","breakdown","hold_current"]}],
 ["LED",{"engine":"LEDElm","code":"162","terminals":2,"status":"candidate","fields":["parameters","R","G","B","maxBC"]}],
 ["FMSource",{"engine":"FMElm","code":"201","terminals":1,"status":"candidate","fields":["max_voltage","carrier_freq","signal_freq","deviation"]}],
 ["TrimmerCapacitor",{"engine":null,"code":null,"terminals":null,"status":"model-unresolved","fields":["maxCapacitance","minCapacitance","turnPos"]}],
 ["Freqmeter",{"engine":"ProbeElm","code":"p","terminals":null,"status":"model-unresolved","fields":["type","historySize"]}],
 ["PTransistor",{"engine":"TransistorElm","code":"t","terminals":null,"status":"pin-model-unresolved","fields":["flags","is_flipped","height","beta"]}],
 ["NamedNode",{"engine":"LabeledNodeElm","code":"207","terminals":1,"status":"named-node-candidate","fields":["nameText"]}],
 ["Ammeter",{"engine":"AmmeterElm","code":"370","terminals":2,"status":"candidate","fields":["flags","value_type","decimal_places"]}],
 ["NJFet",{"engine":"JfetElm","code":"j","terminals":null,"status":"pin-model-unresolved","fields":["thresholdVoltage","Kn","hasBodyDiode","enableBodyTerminal","is_flipped"]}],
 ["Voltmeter",{"engine":"ProbeElm","code":"p","terminals":null,"status":"model-unresolved","fields":["flags","value_type","decimal_places"]}],
 ["LEDBar",{"engine":"LEDArrayElm","code":"405","terminals":null,"status":"model-unresolved","fields":["size","ledColor","maxBC"]}],
 ["LEDMatrix",{"engine":"LEDArrayElm","code":"405","terminals":null,"status":"pin-model-unresolved","fields":["rows","cols"]}],
 ["SwitchDPDT",{"engine":"DPDTSwitchElm","code":"429","terminals":null,"status":"pin-model-unresolved","fields":["position","momentary","poleCount"]}],
 ["Clock",{"engine":"RailElm","code":"R","terminals":1,"status":"model-unresolved","fields":["flags","waveform","frequency","maxVoltage","bias","phaseShift","dutyCycle","internalResistance"]}],
 ["NotGate",{"engine":"InverterElm","code":"I","terminals":null,"status":"pin-model-unresolved","fields":["voltage","slew_rate","ideal"]}],
 ["NandGate",{"engine":"NandGateElm","code":"151","terminals":null,"status":"pin-model-unresolved","fields":["num_input","voltage"]}],
 ["OrGate",{"engine":"OrGateElm","code":"152","terminals":null,"status":"pin-model-unresolved","fields":["num_input","voltage"]}],
 ["XorGate",{"engine":"XorGateElm","code":"154","terminals":null,"status":"pin-model-unresolved","fields":["num_input","voltage"]}],
 ["NorGate",{"engine":"NorGateElm","code":"153","terminals":null,"status":"pin-model-unresolved","fields":["num_input","voltage"]}],
 ["AndGate",{"engine":"AndGateElm","code":"150","terminals":null,"status":"pin-model-unresolved","fields":["num_input","voltage"]}],
 ["Switch",{"engine":"SwitchElm","code":"s","terminals":2,"status":"candidate","fields":["position","momentary"]}],
 ["OptoCoupler",{"engine":"OptocouplerElm","code":"407","terminals":null,"status":"pin-model-unresolved","fields":[]}],
 ["Bulb",{"engine":"LampElm","code":"181","terminals":2,"status":"candidate","fields":["rated_power","rated_volt","warmup_t","cooldown_t"]}],
 ["SparkGap",{"engine":"SparkGapElm","code":"187","terminals":2,"status":"candidate","fields":["onResistance","offResistance","BVoltage","HoldingCurrent"]}],
 ["ACRail",{"engine":"RailElm","code":"R","terminals":1,"status":"candidate","fields":["waveform","frequency","maxVoltage","bias","phaseShift","dutyCycle","internalResistance"]}],
 ["Triode",{"engine":"TriodeElm","code":"173","terminals":null,"status":"pin-model-unresolved","fields":[]}],
 ['Post',{engine:null,code:null,terminals:1,status:'marker'}],
 ['Text',{engine:null,code:null,terminals:0,status:'annotation'}]
]);
// Explicit native placement choices; keep legacy conversion codes untouched.
const nativeOverrides={
 ACVoltage:'ACVoltageElm',DCVoltage:'DCVoltageElm',ACRail:'ACRailElm',
 NTransistor:'NTransistorElm',PTransistor:'PTransistorElm',MosfetN:'NMosfetElm',NJFet:'NJfetElm',
 Clock:'SquareRailElm'
};
const partial=new Set(['TriangleSource','Freqmeter','Voltmeter','LEDBar','LEDMatrix','Clock','Probe','TrimmerCapacitor']);
export function vspNativeMappings(){
 return [...types].map(([source,m])=>({
  source,legacyClass:m.engine,legacyCode:m.code,nativeClass:nativeOverrides[source]??m.engine,
  kind:m.status==='marker'||m.status==='annotation'?'metadata':!m.engine?'unresolved':partial.has(source)?'functional-candidate':'native-class-candidate',
  geometryStatus:m.status,pinCount:m.terminals,parameterFields:[...(m.fields??[])],
  electricalEquivalent:false
 }));
}
export function auditVspNativeMappings(catalog){
 const registered=new Set(catalog.registered),modes=new Map(catalog.components.map(c=>[c.id,c.classId??c.id]));
 const rows=vspNativeMappings().map(m=>({...m,registered:m.nativeClass===null?null:registered.has(m.nativeClass),placementMode:m.nativeClass===null?null:(modes.has(m.nativeClass)?m.nativeClass:[...modes].find(([,id])=>id===m.nativeClass)?.[0]??null)}));
 return {format:'circuitsim-vsp-native-mapping',version:1,rows,sourceTypes:rows.length,registeredCandidates:rows.filter(r=>r.registered===true).length,unresolved:rows.filter(r=>r.kind==='unresolved').length,metadata:rows.filter(r=>r.kind==='metadata').length,missing:rows.filter(r=>r.registered===false).map(r=>r.source),electricalEquivalenceVerified:0};
}
const valid=n=>Number.isSafeInteger(n)&&Math.abs(n)<=1000000;
const key=p=>p.x+','+p.y;
function anchor(e,end=false){
 // Zero-valued fields can be omitted by the observed JSON serializer.
 const x=e[end?'x2':'x']??0,y=e[end?'y2':'y']??0;
 if(!valid(x)||!valid(y))throw Error('Ungültige Koordinaten: '+e.name);
 return {x,y};
}
export function wireVertices(e){
 if(e?.name!=='Wire')throw Error('Kein Leitungsdatensatz');
 let middle=e.segmentPoints??[];
 if(typeof middle==='string')middle=JSON.parse(middle);
 if(!Array.isArray(middle)||middle.length>128||middle.some(p=>!p||!valid(p.x)||!valid(p.y)))throw Error('Ungültiger Leitungsverlauf');
 const vertices=[anchor(e),...middle.map(p=>({x:p.x,y:p.y})),anchor(e,true)];
 for(let i=1;i<vertices.length;i++){
  const a=vertices[i-1],b=vertices[i];
  if(key(a)===key(b)||(a.x!==b.x&&a.y!==b.y))throw Error('Nullsegment oder diagonaler Leitungsverlauf');
 }
 return vertices;
}
function inside(p,a,b){
 return a.x===b.x?p.x===a.x&&p.y>Math.min(a.y,b.y)&&p.y<Math.max(a.y,b.y):
 p.y===a.y&&p.x>Math.min(a.x,b.x)&&p.x<Math.max(a.x,b.x);
}
export function analyzeDecoded(input){
 const {root,content}=parseDecoded(input),counts=Object.create(null),records=[],wires=[],unresolved=[],warnings=[],parents=new Map(),points=new Map(),attachments=[];
 const add=p=>{const k=key(p);if(!parents.has(k)){parents.set(k,k);points.set(k,p);}return k;};
 function find(k){let r=k;while(parents.get(r)!==r)r=parents.get(r);while(k!==r){const p=parents.get(k);parents.set(k,r);k=p;}return r;}
 function join(a,b){const x=find(add(a)),y=find(add(b));if(x!==y)parents.set(y,x);}
 for(let index=0;index<content.elements.length;index++){
  const e=content.elements[index],m=types.get(e.name);
  counts[e.name]=(counts[e.name]||0)+1;
  const rec={index,uid:typeof e.uid==='string'?e.uid:null,name:e.name,label:typeof e.label==='string'?e.label:null,engine:m?.engine??null,code:m?.code??null,status:m?.status??'unknown',parameters:Object.fromEntries((m?.fields||[]).filter(f=>Object.hasOwn(e,f)).map(f=>[f,e[f]]))};
  records.push(rec);
  if(e.name==='Wire'){
   const v=wireVertices(e);wires.push({index,vertices:v});
   for(let j=1;j<v.length;j++)join(v[j-1],v[j]);
  }else if(m?.terminals===1||m?.terminals===2){
   const ps=m.terminals===1?[anchor(e)]:[anchor(e),anchor(e,true)];
   ps.forEach((p,port)=>{add(p);attachments.push({index,port,point:p});});
  }else if(m?.terminals!==0){
   unresolved.push({index,name:e.name,label:rec.label,anchor:anchor(e),end:anchor(e,true),reason:'Pinbelegung/Modell nicht verifiziert'});
  }
 }
 const named=new Map(),invalidNamedNodes=[];
 // Preserve names and the candidate electrical anchor (first coordinate).
 // Never silently merge geometric groups: name equivalence is a separate layer.
 for(const rec of records.filter(r=>r.name==='NamedNode')){
  const name=rec.parameters.nameText;
  if(typeof name!=='string'||!name.length||name.length>256||/[\u0000-\u001f]/.test(name)){invalidNamedNodes.push(rec.index);continue;}
  if(!named.has(name))named.set(name,[]);
  const point=anchor(content.elements[rec.index]);
  named.get(name).push({index:rec.index,uid:rec.uid,point,geometryRoot:find(key(point))});
 }
 const namedGroups=[...named].map(([name,instances])=>({name,instances,geometryGroupCount:new Set(instances.map(i=>i.geometryRoot)).size}));
 if(namedGroups.length)warnings.push('Gleichnamige Netzkandidaten getrennt ausgewiesen; noch nicht elektrisch verbunden.');
 if(invalidNamedNodes.length)warnings.push(invalidNamedNodes.length+' ungültige Netznamen.');
 const nets=new Map();
 for(const [k,p] of points){const root=find(k);if(!nets.has(root))nets.set(root,{vertices:[],attachments:[]});nets.get(root).vertices.push(p);}
 for(const a of attachments)nets.get(find(key(a.point))).attachments.push(a);
 // Interior touches are flagged, never silently shorted. Wire crossings and
 // component terminal geometry are not a complete electrical netlist.
 const segments=wires.flatMap(w=>w.vertices.slice(1).map((b,i)=>({wire:w.index,a:w.vertices[i],b})));
 // Avoid unbounded quadratic scans for large routed projects.
 let ambiguousTouches=0,geometryScanComplete=points.size*segments.length<=2000000;
 if(geometryScanComplete){for(const p of points.values())for(const s of segments)if(inside(p,s.a,s.b)){ambiguousTouches++;}}
 if(ambiguousTouches)warnings.push(ambiguousTouches+' mögliche Innenpunkt-Berührungen; keine automatische Verbindung.');
 if(!geometryScanComplete)warnings.push('Innenpunktprüfung wegen Datenumfang übersprungen.');
 if(unresolved.length)warnings.push(unresolved.length+' Bauteile mit nicht verifizierten Anschlüssen.');
 warnings.push('Nur gemeinsame explizite Leitungskoordinaten gruppiert; Modellkandidaten sind keine Konvertierungsfreigabe; keine vollständige elektrische Netzliste, keine automatische Konvertierungsfreigabe.');
 const plotted=Array.isArray(content.plottedValues)?content.plottedValues:[];
 const ids=new Map(records.filter(r=>r.uid).map(r=>[r.uid,r]));
 const rf=fmPreflight(content.elements);
 if(rf)warnings.push(...rf.warnings);
 return {rf,name:root.name,counts,records,wires,segmentCount:segments.length,routedWires:wires.filter(w=>w.vertices.length>2).length,
  candidateNets:[...nets.values()],namedGroups,invalidNamedNodes,unresolved,ambiguousTouches,geometryScanComplete,scope:plotted.map(p=>({channelId:p?.channelId??null,elementId:p?.elementId??null,property:p?.property??null,matchedRecord:ids.get(p?.elementId)?.index??null})),warnings};
}
