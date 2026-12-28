// SPDX-License-Identifier: GPL-2.0-or-later
// Strict six-channel discrete level indicator candidate.
import {setup,anchor,source,writer} from './vsp-isolated.mjs';
const need=(v,msg)=>{if(!v)throw Error(msg);};
const num=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
export function convertLedBar(input){
 const g=setup(input,['Wire','Post','Text','Ground','Rail','Pot','Resistor','ZenerDiode','LEDBar']);
 const {one,by,port,pair,either}=g,bar=one('LEDBar'),pot=one('Pot'),rail=one('Rail'),rs=by('Resistor'),zs=by('ZenerDiode'),gs=g.ground(2);
 need(bar.size===6&&rs.length===6&&zs.length===5&&rs.every(e=>num(e.resistance,.01,1e12)),'Sechs LEDs, sechs Widerstände und fünf Zenerdioden erforderlich');
 need(Number.isInteger(bar.ledColor)&&bar.ledColor>=-2147483648&&bar.ledColor<=2147483647&&num(bar.maxBC,1e-12,100),'LED-Farbmodell nicht unterstützt');
 const color=bar.ledColor>>>0;
 need((color>>>24)===255,'Nur deckende LED-Farbe unterstützt');
 const rgb=[(color>>>16)&255,(color>>>8)&255,color&255].map(v=>v/255);
 const a=anchor(bar),b=anchor(bar,true),p=anchor(pot),q=anchor(pot,true);
 need(b[0]-a[0]===100&&a[1]===b[1]&&(bar.height??0)===0,'LED-Bar-Geometrie nicht unterstützt');
 need(q[0]-p[0]===100&&p[1]===q[1]&&pot.is_flipped===true&&pot.type==='LINEAR'&&num(pot.max_resistance,.01,1e10)&&num(pot.turn_pos,.005,.995),'Potentiometer-Geometrie/Modell nicht unterstützt');
 for(const e of [...rs,...zs,pot])g.axis(e);
 const nodes={GND:port(anchor(gs[0])),SUP:port(anchor(rail)),LEVEL:port([p[0]+50,p[1]-50])};
 need(port(p)===nodes.GND&&port(q)===nodes.SUP,'Versorgungspotentiometer abweichend');
 const usedR=new Set(),usedZ=new Set(),rows=[];
 for(let i=0;i<6;i++){
  const y=a[1]+25+50*i,nA=port([a[0]-25,y]),nK=port([b[0]+25,y]);
  const ri=rs.filter(e=>either(e,nK,nodes.GND));
  need(ri.length===1&&!usedR.has(ri[0]),'Kathodenwiderstand fehlt/mehrdeutig');
  usedR.add(ri[0]);nodes['K'+i]=nK;
  let z=null,an='LEVEL';
  if(i===5)need(nA===nodes.LEVEL,'Direkter LED-Zweig fehlt');
  else{
   const zi=zs.filter(e=>pair(e,nA,nodes.LEVEL));
   need(zi.length===1&&!usedZ.has(zi[0]),'Zener-Anoden/Kathodenanschluss abweichend');z=zi[0];usedZ.add(z);
   const d=z.parameters;
   need(d&&d.name==null&&d.metadata===0&&num(d.saturationCurrent,1e-18,1e-4)&&num(d.seriesResistance,0,1e6)&&num(d.emissionCoefficient,.1,10)&&num(d.breakdownVoltage,.1,100)&&d.breakdownVoltage===z.breakdown_voltage&&num(d.forwardCurrent,1e-12,100),'Zener-Modell nicht unterstützt');
   an='A'+i;nodes[an]=nA;
  }
  rows.push({i,an,r:ri[0],z});
 }
 need(usedR.size===6&&usedZ.size===5,'Nicht zugeordnete Zweige');
 const pts=new Set(g.nets(nodes).flatMap(n=>n.vertices.map(p=>p.join(','))));
 for(const e of by('Post'))need(pts.has(anchor(e).join(',')),'Freier Post');
 g.validate(nodes);
 const w=writer('BAR_'),{emit,lab,two}=w;
 emit(rail,'R',[96,64],[96,32],0,source(rail,0));lab([96,64],'SUP');
 emit(pot,'174',[320,64],[384,64],5,pot.max_resistance+' '+pot.turn_pos+' Level');lab([320,64],'GND',-1);lab([384,64],'SUP');lab([352,80],'LEVEL');
 const modelNames=new Set();
 for(const {i,an,r,z} of rows){
  const y=160+i*80;
  if(z){
   const d=z.parameters,values=[d.saturationCurrent,d.seriesResistance,d.emissionCoefficient,d.breakdownVoltage,d.forwardCurrent];
   const name='vsp_bar_z_'+values.map(v=>String(v).replace(/[^a-zA-Z0-9]/g,c=>c==='-'?'m':'p')).join('_');
   if(!modelNames.has(name)){w.model(name,values);modelNames.add(name);}
   two(z,'z',[96,y],[160,y],an,'LEVEL',2,name);
  }
  two(bar,'162',[320,y],[384,y],an,'K'+i,2,['default-led',...rgb,bar.maxBC].join(' '));
  two(r,'r',[544,y],[608,y],'K'+i,'GND',0,String(r.resistance));
 }
 w.ground(gs,[96,672]);
 return {...w.finish(g,nodes,['LEDBar: sechs Einzel-LEDs, Pinreihenfolge und Polarität aus geometrischer Vergleichstopologie abgeleitet. Originalinterne LED-Kennlinie nicht exportiert; Engine default-led verwendet.',
 'ARGB-Farbkanäle und maximale Helligkeitsstromstärke übernommen; Zener-Kennlinien, Widerstände und Potentiometerwerte erhalten.',
 'Balken grafisch in sechs Einzelzweige aufgelöst. Potentiometer kann quantisiert werden; keine nachgewiesene Originalgleichheit.']),
 modelDetails:{ledBar:{size:6,rgb,maxBC:bar.maxBC,model:'default-led',sourceModelVerified:false,rows:rows.map(({i,r,z})=>({row:i,resistance:r.resistance,breakdownVoltage:z?.breakdown_voltage??null}))}}};
}
