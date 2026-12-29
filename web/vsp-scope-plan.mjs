// SPDX-License-Identifier: GPL-2.0-or-later
const TYPES={w:'WireElm',r:'ResistorElm',c:'CapacitorElm',l:'InductorElm',v:'VoltageElm',R:'RailElm',g:'GroundElm',a:'OpAmpElm',t:'TransistorElm',z:'ZenerElm',d:'DiodeElm',f:'MosfetElm','165':'TimerElm','174':'PotElm','207':'LabeledNodeElm','415':'DCMotorElm','162':'LEDElm','203':'DiacElm','187':'SparkGapElm',p:'ProbeElm',j:'JfetElm','370':'AmmeterElm','173':'TriodeElm','407':'OptocouplerElm','181':'LampElm',s:'SwitchElm','201':'FMElm','405':'LEDArrayElm','429':'DPDTSwitchElm',I:'InverterElm','150':'AndGateElm','151':'NandGateElm','152':'OrGateElm','153':'NorGateElm','154':'XorGateElm'};
export function scopePlan(result,elements){
 const records=result.circuit.trim().split('\n').filter(l=>!l.startsWith('$ ')&&!l.startsWith('34 ')).map(l=>l.trim().split(/\s+/));
 const channels=[],skipped=[];
 const valid=records.length===elements.length&&records.every((p,i)=>{
  const e=elements[i];return TYPES[p[0]]===e.getType()&&(p[0]!=='207'||e.getLabelName?.()===p.slice(6).join(' '));
 });
 if(!valid)return {channels,skipped:(result.scope||[]).map(s=>({channelId:s.channelId,reason:'Engine-Reihenfolge/Typ/Netzname abweichend'}))};
 const ordered=[...(result.scope||[])].sort((a,b)=>(a.channelId??Infinity)-(b.channelId??Infinity));
 const ids=new Set(),used=new Set();
 for(const s of ordered){
  const skip=reason=>skipped.push({channelId:s.channelId,reason});
  if(!Number.isInteger(s.channelId)||s.channelId<0||ids.has(s.channelId)){skip('Ungültige oder doppelte Kanal-ID');continue;}
  ids.add(s.channelId);
  if(channels.length===4){skip('Maximal vier Kanäle');continue;}
  if(s.status!=='target-identified'||!['voltage','current'].includes(s.quantity)){skip('Messgröße oder Ziel unbekannt');continue;}
  let index;
  if(s.node&&s.quantity==='voltage'){
   index=elements.findIndex(e=>e.getType()==='LabeledNodeElm'&&e.getPostCount()===1&&e.getLabelName?.()===s.node);
  }else if(!s.node&&s.targets?.length===1){
   const t=s.targets[0];index=t.index;
   if(!Number.isInteger(index)||index<0||index>=records.length||records[index][0]!==t.code){skip('Datensatzindex/Typ abweichend');continue;}
  }else{skip('Mehrdeutige Zielreferenz');continue;}
  const e=elements[index],node=e?.getType()==='LabeledNodeElm',rail=e?.getType()==='RailElm';
  if(!e||!(e.getPostCount()===2||((node||rail)&&e.getPostCount()===1&&s.quantity==='voltage'))){skip('Messanschluss nicht unterstützt');continue;}
  const k=index+':'+s.quantity;if(used.has(k)){skip('Doppelte Messstelle/Messgröße');continue;}used.add(k);
  channels.push({index,quantity:s.quantity,channelId:s.channelId,label:s.sourceLabel??s.sourceType??''});
 }
 return {channels,skipped};
}
