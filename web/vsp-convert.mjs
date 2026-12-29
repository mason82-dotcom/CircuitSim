// SPDX-License-Identifier: GPL-2.0-or-later
import {parseDecoded,convertDecoded} from './vsp.mjs';
import {convertRegulator} from './vsp-regulator.mjs';
import {convertPWM} from './vsp-pwm.mjs';
import {convertPassive} from './vsp-passive.mjs';
import {convertRelaxation} from './vsp-relaxation.mjs';
import {convertJfet} from './vsp-jfet.mjs';
import {convertTriode,convertOptocoupler} from './vsp-isolated.mjs';
import {convertFrequencyMeter,convertFM} from './vsp-signals.mjs';
import {convertLedBar} from './vsp-ledbar.mjs';
import {convertMatrix} from './vsp-matrix.mjs';
import {convertDiscreteRegulator} from './vsp-discrete.mjs';
import {scopeProperty} from './vsp-scope-property.mjs';

export function convertProject(input){
 const {root,content}=parseDecoded(input);
 const types=new Set(content.elements.map(e=>e.name));
 // Dispatch by observed topology markers, not by filename. Never fall back
 // to another adapter when a candidate fails strict model/geometry checks.
 const frequency=types.has('IC555')&&types.has('Freqmeter'),fm=types.has('FMSource');
 if(types.has('TrimmerCapacitor')&&!fm)throw Error('Trimmer nur in geprüftem FM-Topologiekandidaten unterstützt');
 const pwm=!frequency&&['IC555','MosfetN','DCMotor'].some(t=>types.has(t));
 const bar=types.has('LEDBar');
 const discrete=types.has('NamedNode')&&(types.has('NTransistor')||types.has('PTransistor'))&&!types.has('Opamp');
 const regulator=!discrete&&(['Opamp','NTransistor'].some(t=>types.has(t))||(!bar&&types.has('ZenerDiode')));
 if(pwm&&regulator)throw Error('Gemischte Mehrpol-Topologie nicht unterstützt');
 const passive=types.has('Ground')||types.has('DCVoltage')||types.has('Rail');
 const relaxation=types.has('Diac')||types.has('SparkGap');
 if(relaxation&&(pwm||regulator))throw Error('Gemischte Relaxations-Topologie nicht unterstützt');
 const jfet=types.has('NJFet');
 if(jfet&&(pwm||regulator||relaxation))throw Error('Gemischte JFET-Topologie nicht unterstützt');
 const triode=types.has('Triode'),opto=types.has('OptoCoupler');
 if((triode&&opto)||((triode||opto)&&(pwm||regulator||relaxation||jfet)))throw Error('Gemischte Spezialtopologie nicht unterstützt');
 if((frequency||fm)&&(pwm||regulator||relaxation||jfet||triode||opto||frequency&&fm))throw Error('Gemischte Signaltopologie nicht unterstützt');
 if(bar&&(frequency||fm||pwm||regulator||relaxation||jfet||triode||opto))throw Error('Gemischte LED-Bar-Topologie nicht unterstützt');
 const matrix=types.has('LEDMatrix');
 if(matrix&&(bar||frequency||fm||pwm||regulator||relaxation||jfet||triode||opto))throw Error('Gemischte Matrix-Topologie nicht unterstützt');
 if(discrete&&(matrix||bar||frequency||fm||pwm||regulator||relaxation||jfet||triode||opto))throw Error('Gemischte diskrete Regler-Topologie nicht unterstützt');
 const adapter=discrete?'discrete-regulator':matrix?'led-matrix':bar?'led-bar':frequency?'555-frequency':fm?'fm-slope':pwm?'pwm-motor':regulator?'opv-regulator':relaxation?'relaxation':jfet?'jfet-comparison':triode?'triode-amplifier':opto?'isolated-switch':passive?'grounded-passive':'series-rlc';
 const result=discrete?convertDiscreteRegulator(input):matrix?convertMatrix(input):bar?convertLedBar(input):frequency?convertFrequencyMeter(input):fm?convertFM(input):pwm?convertPWM(input):regulator?convertRegulator(input):relaxation?convertRelaxation(input):jfet?convertJfet(input):triode?convertTriode(input):opto?convertOptocoupler(input):passive?convertPassive(input):convertDecoded(input);
 const byId=new Map();
 for(const e of content.elements){
  if(typeof e.uid!=='string'||!e.uid)continue;
  if(byId.has(e.uid))throw Error('Doppelte Bauteil-UUID');
  byId.set(e.uid,e);
 }
 const scope=(Array.isArray(content.plottedValues)?content.plottedValues:[]).map(s=>{
  const e=byId.get(s?.elementId);
  const targets=e?result.mapping.filter(m=>m.uid===e.uid):[];
  // A probe in the specifically validated PWM topology is on the output node.
  // Only measured serialization IDs documented in the supplied APK are interpreted.
  const node=adapter==='pwm-motor'&&e?.name==='Probe'?'PWM_OUT':null;
  return {channelId:s?.channelId??null,elementId:s?.elementId??null,property:s?.property??null,
   sourceType:e?.name??null,sourceLabel:e?.label??null,
   targets:targets.map(m=>({index:m.index??null,code:m.code??m.kind??null})),
   node,status:node||targets.length===1?'target-identified':'unresolved',
   ...scopeProperty(s?.property),acquisitionStatus:'not-configured'};
 });
 return {...result,adapter,name:root.name,experimental:true,scope,
  warnings:[...result.warnings,'Scope-Codes 0 (Spannung) und 3 (Strom) gemäß untersuchter VoltSim-APK zugeordnet; andere Codes bleiben offen. Keine automatische Kanalkonfiguration.']};
}
export function conversionReport(result,sourceHash){
 return {format:'circuitsim-vsp-conversion',version:1,sourceHash,adapter:result.adapter,
  name:result.name,experimental:true,mapping:result.mapping,scope:result.scope,warnings:result.warnings,
  modelDetails:result.modelDetails??null,nets:result.nets??null,netCount:result.netCount??null,elementCount:result.elementCount??result.converted??null,
  targetRecordCount:result.circuit.trim().split('\n').filter(l=>!l.startsWith('$ ')&&!l.startsWith('34 ')).length};
}
