// SPDX-License-Identifier: GPL-2.0-or-later
import {setup,anchor,source,writer} from './vsp-isolated.mjs';
const need=(v,msg)=>{if(!v)throw Error(msg);};
const num=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
function diode(w,e,led=false){
 const d=e.parameters;
 need(d&&d.name==null&&d.metadata===0&&num(d.saturationCurrent,1e-18,1e-4)&&num(d.seriesResistance,0,1e6)&&num(d.emissionCoefficient,.1,10)&&d.breakdownVoltage===0&&num(d.forwardCurrent,1e-12,100),'Diodenmodell nicht unterstützt');
 const vals=[d.saturationCurrent,d.seriesResistance,d.emissionCoefficient,d.breakdownVoltage,d.forwardCurrent];
 const name='vsp_signal_'+vals.map(v=>String(v).replace(/[^a-zA-Z0-9]/g,c=>c==='-'?'m':'p')).join('_')+(led?'_led':'_d');
 w.model(name,vals);
 if(!led)return name;
 need([e.R,e.G,e.B].every(v=>num(v,0,1))&&num(e.maxBC,1e-12,100),'LED-Farbmodell nicht unterstützt');
 return [name,e.R,e.G,e.B,e.maxBC].join(' ');
}
function capacitor(e){
 need(num(e.capacitance,1e-15,10)&&num(e.initialVoltage,-1000,1000)&&e.internalResistance===0,'Kondensatormodell nicht unterstützt');
 return [e.capacitance,e.initialVoltage,e.initialVoltage].join(' ');
}
function pick(res,pair,a,b){const x=res.filter(e=>pair(e,a,b));need(x.length===1,'Widerstandsverbindung fehlt/mehrdeutig');return x[0];}
export function convertFrequencyMeter(input){
 const g=setup(input,['Wire','Post','Text','Ground','Rail','Resistor','Pot','Capacitor','LED','IC555','Freqmeter']);
 const {one,by,port,pair,either}=g,t=one('IC555'),v=one('Rail'),pot=one('Pot'),cap=one('Capacitor'),led=one('LED'),meter=one('Freqmeter'),res=by('Resistor'),gs=g.ground(4);
 need(res.length===3&&res.every(e=>num(e.resistance,.01,1e12)),'Drei Widerstände erforderlich');
 const [x,y]=anchor(t),[x2,y2]=anchor(t,true),a=anchor(pot),b=anchor(pot,true);
 need(x2===x+100&&y2===y&&(t.height??0)===0,'555-Geometrie nicht unterstützt');
 need(b[0]-a[0]===100&&a[1]===b[1]&&pot.type==='LINEAR'&&num(pot.max_resistance,.01,1e10)&&num(pot.turn_pos,.005,.995),'Potentiometer nicht unterstützt');
 need(meter.type==='FREQUENCY'&&Number.isInteger(meter.historySize)&&num(meter.historySize,1,1e6),'Frequenzmessgerät nicht unterstützt');
 for(const e of [...res,pot,cap,led,meter])g.axis(e);
 const nodes={GND:port(anchor(gs[0])),VCC:port([x+50,y-25]),DIS:port([x-25,y+50]),RATE:port(a),TIM:port([x-25,y+100]),OUT:port([x+175,y+100]),LED:port(anchor(led))};
 need(port(anchor(v))===nodes.VCC&&port([x+175,y+50])===nodes.VCC&&port([x-25,y+150])===nodes.TIM&&port([x+100,y+225])===nodes.GND,'555-Anschlüsse abweichend');
 need(port([a[0]+50,a[1]-50])===nodes.RATE&&port(b)===nodes.TIM,'Potentiometer-Schleifer abweichend');
 need(pair(cap,nodes.TIM,nodes.GND)&&pair(led,nodes.LED,nodes.GND)&&pair(meter,nodes.OUT,nodes.GND),'Timing-/LED-/Messanschluss abweichend');
 const ra=pick(res,either,nodes.VCC,nodes.DIS),rb=pick(res,either,nodes.DIS,nodes.RATE),rl=pick(res,either,nodes.OUT,nodes.LED);
 // The source Post is a marker at its first anchor. Validate existing vertices only.
 const before=g.nets(nodes).flatMap(n=>n.vertices.map(p=>p.join(',')));
 for(const p of by('Post'))need(before.includes(anchor(p).join(',')),'Freier Post');
 g.validate(nodes);
 const w=writer('FREQ_'),{emit,lab,two}=w,dt=diode(w,led,true);
 emit(t,'165',[96,96],[128,96],6,'0');
 for(const [p,n,d] of [[[96,128],'DIS',-1],[[96,192],'TIM',-1],[[96,224],'TIM',-1],[[160,64],'VCC',-1],[[224,160],'OUT',1],[[224,128],'VCC',1],[[192,256],'GND',1]])lab(p,n,d);
 // Control pin intentionally unconnected (internal divider).
 emit(v,'R',[416,64],[416,32],0,source(v,0));lab([416,64],'VCC');
 two(ra,'r',[416,128],[480,128],'VCC','DIS',0,String(ra.resistance));
 two(rb,'r',[416,192],[480,192],'DIS','RATE',0,String(rb.resistance));
 emit(pot,'174',[416,256],[480,256],5,pot.max_resistance+' '+pot.turn_pos+' Speed');lab([416,256],'RATE',-1);lab([480,256],'TIM');lab([448,272],'RATE');
 two(cap,'c',[416,352],[480,352],'TIM','GND',0,capacitor(cap));
 two(rl,'r',[672,160],[736,160],'OUT','LED',0,String(rl.resistance));
 two(led,'162',[672,240],[736,240],'LED','GND',2,dt);
 // Upstream ProbeElm frequency field is not calculated. Use an ideal voltage probe;
 // the CircuitSim scope supplies the actual measured frequency after acquisition.
 two(meter,'p',[672,320],[736,320],'OUT','GND',3,'0 0 0');
 w.ground(gs,[96,352]);
 return w.finish(g,nodes,['NE555-Pins und Rheostat-Schleifer geometrisch abgeleitet; CONTROL bleibt unbeschaltet.',
 'Freqmeter als ideale Spannungsprobe übernommen: Frequenz nach Scope-Aufnahme berechnet, ursprüngliche historySize und Anzeige nicht übernommen.',
 'Potentiometer-Position kann quantisiert werden; keine VoltSim-Laufzeitgleichheit nachgewiesen.']);
}
// Observed explicit formula from user-supplied APK 0.3.20.2, not a min/max interpolation.
export function trimmerParts(e){
 need(num(e.maxCapacitance,1e-15,10)&&num(e.minCapacitance,1e-15,10)&&num(e.turnPos,0,1),'Trimmerparameter ungültig');
 return [Math.max(e.maxCapacitance*e.turnPos,e.minCapacitance),Math.max(e.maxCapacitance*(1-e.turnPos),e.minCapacitance)];
}
export function convertFM(input){
 const g=setup(input,['Wire','Text','Ground','FMSource','Resistor','Inductor','TrimmerCapacitor','Diode','Probe','Capacitor','LED']);
 const {one,by,port,pair,either}=g,f=one('FMSource'),l=one('Inductor'),tr=one('TrimmerCapacitor'),d=one('Diode'),p=one('Probe'),c=one('Capacitor'),led=one('LED'),res=by('Resistor'),gs=g.ground(4);
 need(res.length===2&&res.every(e=>num(e.resistance,.01,1e12)),'Zwei Widerstände erforderlich');
 need(num(f.carrier_freq,1,1e7)&&num(f.signal_freq,1,f.carrier_freq)&&num(f.deviation,0,f.carrier_freq*.99)&&num(f.max_voltage,.001,1000),'FM-Quellmodell nicht unterstützt');
 need(num(l.inductance,1e-15,1e6)&&(l.initialCurrent??0)===0&&(l.internalResistance??0)===0,'Spulenmodell nicht unterstützt');
 need(p.type==='VOLT'&&p.enable_display===true,'Messprobe nicht unterstützt');
 const a=anchor(tr),b=anchor(tr,true);need(b[0]===a[0]&&b[1]===a[1]+100,'Trimmer-Geometrie nicht unterstützt');
 for(const e of [...res,l,tr,d,c,led])g.axis(e);
 const nodes={GND:port(anchor(gs[0])),RF:port(anchor(f)),TUNE:port(a),OUT:port(anchor(c)),LED:port(anchor(led))};
 need(port(b)===nodes.GND&&port([a[0]+50,a[1]+50])===nodes.GND,'Trimmer-Mittelanschluss nicht eindeutig an Masse');
 need(either(l,nodes.TUNE,nodes.GND)&&pair(d,nodes.TUNE,nodes.OUT)&&port(anchor(p))===nodes.OUT&&pair(c,nodes.OUT,nodes.GND)&&pair(led,nodes.LED,nodes.GND),'FM-Detektoranschlüsse abweichend');
 const r1=pick(res,either,nodes.RF,nodes.TUNE),r2=pick(res,either,nodes.OUT,nodes.LED);
 g.validate(nodes);
 const [c1,c2]=trimmerParts(tr),step=Math.min(.000005,1/(64*(f.carrier_freq+f.deviation)));
 const w=writer('FM_',step),{emit,lab,two}=w,dm=diode(w,d),lm=diode(w,led,true);
 emit(f,'201',[96,64],[96,32],0,[f.carrier_freq,f.signal_freq,f.max_voltage,f.deviation].join(' '));lab([96,64],'RF');
 two(r1,'r',[320,64],[384,64],'RF','TUNE',0,String(r1.resistance));
 two(l,'l',[320,144],[384,144],'TUNE','GND',0,l.inductance+' 0 0');
 // Middle and second terminal are explicitly shorted. Only C1 is electrically active.
 two(tr,'c',[544,144],[608,144],'TUNE','GND',0,c1+' 0 0');
 two(d,'d',[320,224],[384,224],'TUNE','OUT',2,dm);
 two(c,'c',[544,224],[608,224],'OUT','GND',0,capacitor(c));
 two(r2,'r',[320,304],[384,304],'OUT','LED',0,String(r2.resistance));
 two(led,'162',[544,304],[608,304],'LED','GND',2,lm);
 two(p,'p',[96,224],[160,224],'OUT','GND',3,'0 0 0');
 w.ground(gs,[96,352]);
 const warnings=['FM-Quellparameter übernommen; maximaler Zeitschritt '+step+' s (64 Schritte je schnellster Trägerperiode). Original-Engine-Schritt nicht übernommen.',
 'Trimmer: beobachtete Teilkapazitäten max(Cmax*p,Cmin), max(Cmax*(1-p),Cmin). C1='+c1+' F, C2='+c2+' F; C2 durch Originalleitung kurzgeschlossen. Fester C1-Ersatz, keine Verstellbarkeit.',
 'Initialzustand des Trimmers auf 0 V angenommen. Messprobe idealisiert. Keine nachgewiesene FM-Demodulation oder VoltSim-Laufzeitgleichheit.'];
 if(tr.minCapacitance>tr.maxCapacitance)warnings.push('Originalgrenzen Cmin > Cmax; bewusst weder vertauscht noch korrigiert.');
 const result=w.finish(g,nodes,warnings);
 return {...result,modelDetails:{trimmer:{maxCapacitance:tr.maxCapacitance,minCapacitance:tr.minCapacitance,turnPos:tr.turnPos,c1,c2,c2Shorted:true},maxTimeStep:step}};
}
