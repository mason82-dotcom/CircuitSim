// SPDX-License-Identifier: GPL-2.0-or-later
// Experimental adapter for a single observed 555 PWM topology.
// Source coordinates are used to verify connectivity, not copied to the target chip.
import {parseDecoded} from './vsp.mjs';
import {wireVertices} from './vsp-analysis.mjs';
const need=(v,msg)=>{if(!v)throw Error(msg);};
const pos=(n,min=0,max=1e9)=>typeof n==='number'&&Number.isFinite(n)&&n>min&&n<=max;
const key=p=>p.join(',');
function anchor(e,end=false){
 const a=[e[end?'x2':'x']??0,e[end?'y2':'y']??0];
 need(a.every(v=>Number.isSafeInteger(v)&&Math.abs(v)<=100000),'Ungültige Koordinaten');return a;
}
export function convertPWM(input){
 const {root,content}=parseDecoded(input),items=content.elements;
 need(root.chipLayout==null&&(root.bundledPresets===undefined||root.bundledPresets==='[]'),'Benutzerdefinierte Modelle nicht unterstützt');
 need(items.length<=100,'PWM: zu viele Elemente');
 const allowed=new Set(['Wire','Post','Text','IC555','MosfetN','Pot','Diode','Resistor','Capacitor','DCMotor','DCVoltage','Rail','Ground','Probe']);
 need(items.every(e=>allowed.has(e.name)),'Nicht unterstütztes PWM-Bauteil');
 const by=t=>items.filter(e=>e.name===t);
 const one=t=>{const a=by(t);need(a.length===1,'Genau ein '+t+' erforderlich');return a[0];};
 const timer=one('IC555'),fet=one('MosfetN'),pot=one('Pot'),motor=one('DCMotor'),supply=one('DCVoltage'),rail=one('Rail'),probe=one('Probe');
 const resistors=by('Resistor'),caps=by('Capacitor'),diodes=by('Diode'),grounds=by('Ground');
 need(resistors.length===2&&caps.length===2&&diodes.length===2&&grounds.length===2&&by('Wire').length>0,'PWM-Topologie benötigt 2 R/C/D/GND');
 const [x,y]=anchor(timer),[fx,fy]=anchor(fet),[px,py]=anchor(pot);
 need(key(anchor(timer,true))===key([x+100,y])&&(timer.flags??0)===0&&(timer.height??0)===0,'555-Geometrie nicht unterstützt');
 need(key(anchor(fet,true))===key([fx+50,fy])&&fet.is_flipped===true&&fet.flags===8&&fet.hasBodyDiode===false&&fet.enableBodyTerminal===false&&pos(fet.thresholdVoltage,0,20)&&pos(fet.Kn,0,100),'MOSFET-Modell/Geometrie nicht unterstützt');
 need(key(anchor(pot,true))===key([px-100,py])&&pot.type==='LINEAR'&&pos(pot.max_resistance)&&pos(pot.turn_pos,0,0.999999),'Potentiometer nicht unterstützt');
 for(const e of [supply,rail])need(e.waveform===0&&pos(e.maxVoltage,0,100)&&e.bias===0&&e.phaseShift===0&&e.dutyCycle===.5&&e.internalResistance===0&&pos(e.frequency,0,1e6),'Nur ideale DC-Versorgung unterstützt');
 need(grounds.every(e=>e.symbolType===0)&&probe.type==='VOLT'&&probe.enable_display===false,'Masse- oder Probe-Modell nicht unterstützt');
 need(pos(motor.armInd)&&pos(motor.armRes)&&pos(motor.torque_constant)&&pos(motor.I)&&pos(motor.mu)&&pos(motor.gearRatio),'Ungültiges Motormodell');
 need(resistors.every(e=>pos(e.resistance))&&caps.every(e=>pos(e.capacitance)&&Number.isFinite(e.initialVoltage)&&e.internalResistance===0),'R/C-Modell nicht unterstützt');
 for(const e of diodes){const d=e.parameters;need(d&&d.name==null&&d.metadata===0&&pos(d.saturationCurrent,0,1e-4)&&d.seriesResistance===0&&pos(d.emissionCoefficient,0,4)&&d.breakdownVoltage===0&&pos(d.forwardCurrent,0,10),'Diodenmodell nicht unterstützt');}
 const parents=new Map(),points=new Map(),segments=[];
 const add=p=>{const k=key(p);if(!parents.has(k)){parents.set(k,k);points.set(k,p);}return k;};
 function find(k){let r=k;while(parents.get(r)!==r)r=parents.get(r);while(k!==r){const p=parents.get(k);parents.set(k,r);k=p;}return r;}
 function join(a,b){const x=find(add(a)),y=find(add(b));if(x!==y)parents.set(y,x);}
 for(const w of by('Wire')){
  const v=wireVertices(w).map(p=>[p.x,p.y]);
  for(let n=1;n<v.length;n++){join(v[n-1],v[n]);segments.push([v[n-1],v[n]]);}
 }
 need(segments.length<=256,'Zu viele Leitungssegmente');
 join(anchor(grounds[0]),anchor(grounds[1])); // both are electrical global ground
 const port=p=>find(add(p));
 const nodes={
  VCC:port([x+50,y-25]),DIS:port([x-25,y+50]),TIM:port([x-25,y+100]),
  CTL:port([x+50,y+225]),OUT:port([x+175,y+100]),GND:port([x+100,y+225]),
  PA:port(anchor(pot)),PB:port(anchor(pot,true)),DRAIN:port([fx+50,fy-50]),SOURCE:port([fx+50,fy+50]),MOTOR_V:port(anchor(rail))
 };
 const pair=(e,a,b)=>port(anchor(e))===a&&port(anchor(e,true))===b;
 const either=(e,a,b)=>pair(e,a,b)||pair(e,b,a);
 need(port([x+175,y+50])===nodes.VCC&&port([x-25,y+150])===nodes.TIM&&port([px-50,py+50])===nodes.TIM,'555 Reset/Threshold/Pot-Wiper nicht eindeutig');
 need(port(anchor(fet))===nodes.OUT&&port(anchor(probe))===nodes.OUT&&pair(supply,nodes.GND,nodes.VCC)&&pair(motor,nodes.DRAIN,nodes.MOTOR_V)&&grounds.every(e=>port(anchor(e))===nodes.GND),'Versorgungs-, Motor- oder Gate-Verbindung abweichend');
 need(new Set(Object.values(nodes)).size===11,'Elf getrennte Knotengruppen erforderlich');
 function unique(list,pred,msg){const found=list.filter(pred);need(found.length===1,msg);return found[0];}
 const rb=unique(resistors,e=>either(e,nodes.VCC,nodes.DIS),'R-Versorgung fehlt'),rs=unique(resistors,e=>either(e,nodes.SOURCE,nodes.GND),'Source-Widerstand fehlt');
 const ct=unique(caps,e=>pair(e,nodes.GND,nodes.TIM),'Timing-C fehlt'),cc=unique(caps,e=>pair(e,nodes.GND,nodes.CTL),'Control-C fehlt');
 const da=unique(diodes,e=>pair(e,nodes.PA,nodes.DIS),'Entladediode fehlt'),db=unique(diodes,e=>pair(e,nodes.DIS,nodes.PB),'Ladediode fehlt');
 for(const p of by('Post'))need(key(anchor(p))===key(anchor(p,true))&&points.has(key(anchor(p))),'Freier Post');
 need([...points.keys()].every(k=>Object.values(nodes).includes(find(k))),'Zusätzliche Knotengruppe');
 for(const p of points.values())for(const [a,b] of segments){
  const inner=a[0]===b[0]?p[0]===a[0]&&p[1]>Math.min(a[1],b[1])&&p[1]<Math.max(a[1],b[1]):p[1]===a[1]&&p[0]>Math.min(a[0],b[0])&&p[0]<Math.max(a[0],b[0]);
  need(!inner,'Nicht aufgelöster Leitungsinnenpunkt');
 }
 for(let a=0;a<segments.length;a++)for(let b=a+1;b<segments.length;b++){
  const [p,q]=segments[a],[v,w]=segments[b];
  const lo=[Math.max(Math.min(p[0],q[0]),Math.min(v[0],w[0])),Math.max(Math.min(p[1],q[1]),Math.min(v[1],w[1]))];
  const hi=[Math.min(Math.max(p[0],q[0]),Math.max(v[0],w[0])),Math.min(Math.max(p[1],q[1]),Math.max(v[1],w[1]))];
  if(lo[0]>hi[0]||lo[1]>hi[1])continue;
  const k=key(lo);need(key(lo)===key(hi)&&[key(p),key(q)].includes(k)&&[key(v),key(w)].includes(k),'Leitungskreuzung oder Überlappung');
 }
 // Target uses named electrical nets (CircuitJS LabeledNodeElm 207), not guessed chip pixel alignment.
 const lines=['$ 1 0.000005 10.391409633455755 50 5 50'],mapping=[],modelNames=new Set();
 const emit=(e,code,a,b,flags,tail='')=>{lines.push([code,...a,...b,flags,...(tail?[tail]:[])].join(' '));if(e)mapping.push({uid:e.uid??null,label:e.label??null,code,index:lines.filter(l=>!l.startsWith('$ ')&&!l.startsWith('34 ')).length-1});};
 const lab=(p,n,dir=1)=>emit(null,'207',p,[p[0]+32*dir,p[1]],0,'PWM_'+n);
 const two=(e,code,a,b,n1,n2,flags,tail)=>{emit(e,code,a,b,flags,tail);lab(a,n1,-1);lab(b,n2);};
 for(const [e,i] of [[da,1],[db,2]]){
  const d=e.parameters;const name='vsp_pwm_d'+i;modelNames.add(name);
  lines.push('34 '+name+' 0 '+[d.saturationCurrent,d.seriesResistance,d.emissionCoefficient,d.breakdownVoltage,d.forwardCurrent].join(' '));
 }
 // TimerElm large geometry: 3 x 5, pin spacing 32 px, reset and ground enabled.
 emit(timer,'165',[96,96],[128,96],6,'0');
 for(const [p,n,d] of [[[96,128],'DIS',-1],[[96,192],'TIM',-1],[[96,224],'TIM',-1],[[160,64],'VCC',-1],[[160,256],'CTL',-1],[[224,160],'OUT',1],[[224,128],'VCC',1],[[192,256],'GND',1]])lab(p,n,d);
 two(rb,'r',[416,64],[480,64],'VCC','DIS',0,String(rb.resistance));
 two(da,'d',[416,128],[480,128],'PA','DIS',2,'vsp_pwm_d1');
 two(db,'d',[416,192],[480,192],'DIS','PB',2,'vsp_pwm_d2');
 // PotElm uses offset -grid for flag 4, wiper below the horizontal body.
 emit(pot,'174',[416,256],[480,256],5,pot.max_resistance+' '+pot.turn_pos+' PWM');lab([416,256],'PA',-1);lab([480,256],'PB');lab([448,272],'TIM');
 two(ct,'c',[416,352],[480,352],'GND','TIM',0,ct.capacitance+' '+ct.initialVoltage+' '+ct.initialVoltage);
 two(cc,'c',[416,416],[480,416],'GND','CTL',0,cc.capacitance+' '+cc.initialVoltage+' '+cc.initialVoltage);
 two(supply,'v',[96,352],[160,352],'GND','VCC',0,[0,supply.frequency,supply.maxVoltage,0,0,.5].join(' '));
 emit(rail,'R',[96,416],[96,384],0,[0,rail.frequency,rail.maxVoltage,0,0,.5].join(' '));lab([96,416],'MOTOR_V');
 emit(grounds[0],'g',[96,480],[96,496],0);lab([96,480],'GND');
 // MosfetElm flags 16 hide bulk, no body diode; positive-x anchor, source below, drain above.
 emit(fet,'f',[672,160],[736,160],16,fet.thresholdVoltage+' '+fet.Kn);lab([672,160],'OUT',-1);lab([736,176],'SOURCE');lab([736,144],'DRAIN');
 two(rs,'r',[672,256],[736,256],'SOURCE','GND',0,String(rs.resistance));
 two(motor,'415',[672,352],[736,352],'DRAIN','MOTOR_V',0,[motor.armInd,motor.armRes,motor.torque_constant,motor.torque_constant,motor.I,motor.mu,motor.gearRatio,0].join(' '));
 const warnings=['555/MOSFET/Potentiometer-Pins aus Geometrie und Schaltungstopologie abgeleitet, nicht gegen VoltSim-Laufzeit verifiziert.',
 'Zielschaltplan neu angeordnet; 11 benannte Netze, Masse zusammengeführt. Keine Original-Scope-/Textobjekte im Ziel. OUT als PWM_OUT zugänglich.',
 'Motor: Kb=K angenommen, Lastmoment 0; gearRatio unverändert (Engine verwendet es zur Anzeige). MOSFET ohne Body-Diode wie Original.',
 'Potentiometer-Stellung kann durch den Engine-Slider quantisiert werden; Wiper-Orientierung ist eine Modellannahme. Keine zusätzliche Freilaufdiode.'];
 return {circuit:lines.join('\n')+'\n',mapping,netCount:11,wireSegments:segments.length,experimental:true,warnings};
}
