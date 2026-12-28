// SPDX-License-Identifier: GPL-2.0-or-later
// Narrow digital LED matrix adapter. Source pin orientation remains a hypothesis.
import {parseDecoded} from './vsp.mjs';
import {anchor,writer} from './vsp-isolated.mjs';
import {resolveNamedNets} from './vsp-named-nets.mjs';
const need=(v,msg)=>{if(!v)throw Error(msg);};
const num=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
const codes={NandGate:151,OrGate:152,XorGate:154,NorGate:153,AndGate:150};
export function convertMatrix(input){
 const {root,content}=parseDecoded(input),items=content.elements;
 need(root.chipLayout==null&&(root.bundledPresets===undefined||root.bundledPresets==='[]'),'Benutzerdefinierte Modelle nicht unterstützt');
 need(items.length<=150,'Matrixprojekt zu groß');
 const by=t=>items.map((e,i)=>({e,i})).filter(x=>x.e.name===t);
 const one=t=>{const a=by(t);need(a.length===1,'Genau ein '+t+' erforderlich');return a[0];};
 const matrix=one('LEDMatrix'),sw=one('SwitchDPDT'),clocks=by('Clock'),inv=by('NotGate'),res=by('Resistor'),gates=Object.keys(codes).flatMap(by);
 need(matrix.e.rows===8&&matrix.e.cols===8&&clocks.length===2&&inv.length===2&&res.length===8&&gates.length===7&&by('NandGate').length===3&&['OrGate','XorGate','NorGate','AndGate'].every(t=>by(t).length===1),'Abweichende 8x8-Matrixfamilie');
 need(items.every(e=>['LEDMatrix','SwitchDPDT','Clock','NotGate','Resistor','Wire','Post','NamedNode','Text',...Object.keys(codes)].includes(e.name)),'Unbekanntes Matrixbauteil');
 need(items.filter(e=>!['Wire','Post','NamedNode','Text','Clock'].includes(e.name)).every(e=>(e.flags??0)===0),'Nicht unterstützte Bauteilflags');
 const ports=items.map(e=>{
  const [x,y]=anchor(e),[xx,yy]=anchor(e,true);
  if(['Wire','Post','NamedNode','Text'].includes(e.name))return [];
  if(e.name==='LEDMatrix'){
   need(xx===x+100&&yy===y&&(e.height??0)===0,'Matrixgeometrie nicht unterstützt');
   return [...Array.from({length:8},(_,k)=>[x-25,y+25+50*k]),...Array.from({length:8},(_,k)=>[x+25+50*k,y+425])];
  }
  if(e.name==='SwitchDPDT'){
   need(xx===x-100&&yy===y&&e.poleCount===2&&e.momentary===false&&[0,1].includes(e.position),'DPDT-Geometrie/Modell nicht unterstützt');
   // Inferred source ordering: upper common, two throws; lower common, two throws.
   return [[x,y-75],[xx,y-75],[xx,y-50],[x,y],[xx,y],[xx,y+25]];
  }
  if(e.name==='Clock'){
   need(e.flags===5&&e.waveform===5&&num(e.frequency,.01,1e5)&&e.maxVoltage===5&&e.bias===0&&e.phaseShift===0&&num(e.dutyCycle,.01,.99)&&e.internalResistance===0,'Clock-Modell nicht unterstützt');
   return [[x,y]];
  }
  if(e.name==='Resistor'){
   need((x===xx)!==(y===yy)&&num(e.resistance,.01,1e12),'Widerstandsmodell nicht unterstützt');
   return [[x,y],[xx,yy]];
  }
  need(xx===x+100&&yy===y&&e.voltage===5,'Logikgeometrie/Spannung nicht unterstützt');
  if(e.name==='NotGate'){
   need(e.ideal===false&&num(e.slew_rate,.001,1000),'Invertermodell nicht unterstützt');return [[x,y],[xx,yy]];
  }
  need(e.num_input===2,'Nur Zweieingangsgatter unterstützt');return [[x,y-25],[x,y+25],[xx,yy]];
 });
 const g=resolveNamedNets(items,ports),pn=x=>g.pinNets[x.i],m=pn(matrix),s=pn(sw);
 need(g.nets.length===21&&g.namedGroups.length===11,'Abweichende Matrix-Netzanzahl');
 const driven=new Set([...clocks.map(x=>pn(x)[0]),...inv.map(x=>pn(x)[1]),...gates.map(x=>pn(x)[2])]);
 need(driven.size===11,'Mehrfach getriebenes Logiknetz');
 need([...inv,...gates].every(x=>pn(x).slice(0,-1).every(n=>driven.has(n))),'Logikeingang nicht getrieben');
 need(s[0]!==s[3]&&!driven.has(s[0])&&!driven.has(s[3])&&[s[1],s[2],s[4],s[5]].every(n=>clocks.some(x=>pn(x)[0]===n))&&s[1]!==s[2]&&s[4]!==s[5]&&s[1]===s[5]&&s[2]===s[4],'Umschalter-Topologie abweichend');
 need(m.slice(8).every(n=>driven.has(n))&&new Set(m.slice(8)).size===4&&m.slice(8).every((n,i,a)=>n===a[7-i]),'Matrix-Spalten abweichend');
 const used=new Set(),rowRes=m.slice(0,8).map(n=>{
  const candidates=res.filter(x=>pn(x).includes(n));need(candidates.length===1&&!used.has(candidates[0].i),'Matrix-Zeilenwiderstand nicht eindeutig');const rr=candidates[0];used.add(rr.i);
  const a=pn(rr),other=a[0]===n?a[1]:a[0];need(n!==other&&!driven.has(n)&&(driven.has(other)||other===s[0]||other===s[3]),'Matrix-Zeilenanschluss abweichend');return rr;
 });
 need(used.size===8&&new Set(m.slice(0,8)).size===8,'Matrix-Zeilen kurzgeschlossen');
 const w=writer('MATRIX_',Math.min(5e-6,1/(128*Math.max(...clocks.map(x=>x.e.frequency))))),{emit,lab,two}=w;
 // Named labels use generated identifiers; original names retained in report.
 clocks.forEach((x,i)=>{const a=[96,64+i*96],e=x.e;emit(e,'R',a,[96,a[1]-32],5,[5,e.frequency,e.maxVoltage,0,0,e.dutyCycle].join(' '));lab(a,pn(x)[0]);});
 inv.forEach((x,i)=>two(x.e,'I',[320,64+i*96],[384,64+i*96],...pn(x),0,x.e.slew_rate+' '+x.e.voltage));
 gates.forEach((x,i)=>{const y=64+i*96,n=pn(x);emit(x.e,String(codes[x.e.name]),[544,y],[608,y],0,'2 0 '+x.e.voltage);lab([544,y-16],n[0],-1);lab([544,y+16],n[1],-1);lab([608,y],n[2]);});
 emit(sw.e,'429',[96,352],[160,352],0,sw.e.position+' false 2');
 for(const [p,n,d] of [[[96,352],s[0],-1],[[160,368],s[1],1],[[160,336],s[2],1],[[96,400],s[3],-1],[[160,416],s[4],1],[[160,384],s[5],1]])lab(p,n,d);
 rowRes.forEach((x,i)=>{const y=64+i*64;two(x.e,'r',[832,y],[896,y],...pn(x),0,String(x.e.resistance));});
 emit(matrix.e,'405',[1120,64],[1152,64],0,'8 8');
 for(let i=0;i<8;i++){lab([1120,64+32*i],m[i],-1);lab([1152+32*i,320],m[8+i]);}
 const modelDetails={namedGroups:g.namedGroups,geometryNetCount:g.geometryNetCount,matrix:{rows:8,cols:8,sourcePinsAssumed:true,rowsAnodes:true,columnsCathodes:true,rowNets:m.slice(0,8),columnNets:m.slice(8)},switch:{sourcePosition:sw.e.position,sourceThrowOrderAssumed:true}};
 return {...w.finish({nets:()=>g.nets,segments:{length:g.wireSegments}},Object.fromEntries(g.nets.map(n=>[n.name,n.name])),['Matrix: 8x8 LEDArrayElm mit Zeilenanoden/Spaltenkathoden angenommen; Engine-LED-Standardkennlinie und Nachleuchten, keine Originalgleichheit.',
 'Gleichnamige Netze exakt und case-sensitiv verbunden. Konflikte, freie Pins, Innenpunkte und Mehrfachtreiber abgelehnt; keine automatische Kreuzungsverbindung.',
 'Clock waveform 5 als 0..5 V Puls und DPDT-Kontaktfolge geometrisch interpretiert; keine VoltSim-Laufzeitverifikation. Gatter-Ausgangsmodelle idealisiert.',
 'Originalnamen im Bericht, sichere generierte Netznamen in Zielschaltung. Keine verifizierte Smiley-Bildfolge.']),modelDetails};
}
