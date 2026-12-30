// SPDX-License-Identifier: GPL-2.0-or-later
// Parameter sweep and frequency response by repeated transient simulation:
// one attribute of the exported circuit XML is varied, the engine does the rest.
import {fit} from './ac-analysis.mjs';

// Sweepable attributes per engine element type (names as written by the XML serializer).
export const PARAMETERS={
 ResistorElm:[{attr:'r',label:'Widerstand',unit:'Ω'}],
 CapacitorElm:[{attr:'c',label:'Kapazität',unit:'F'}],
 InductorElm:[{attr:'l',label:'Induktivität',unit:'H'}],
 CurrentElm:[{attr:'cu',label:'Strom',unit:'A'}],
 PotElm:[{attr:'po',label:'Schleiferstellung',unit:''}],
 VoltageElm:[{attr:'maxv',label:'Spannung',unit:'V'},{attr:'fr',label:'Frequenz',unit:'Hz'},{attr:'bias',label:'Gleichanteil',unit:'V'}],
 RailElm:[{attr:'maxv',label:'Spannung',unit:'V'},{attr:'fr',label:'Frequenz',unit:'Hz'},{attr:'bias',label:'Gleichanteil',unit:'V'}],
};
const TAG=/<(\/?)([A-Za-z_][\w.-]*)((?:\s+[\w:.-]+="[^"]*")*)\s*(\/?)>/g;
// Root attributes and the direct children of the root, each with the text range of its attribute values.
export function scanCircuit(xml){
 if(typeof xml!=='string')throw Error('Schaltung nicht lesbar');
 const attrs=(text,offset)=>{const out={};for(const m of text.matchAll(/([\w:.-]+)="([^"]*)"/g)){const start=offset+m.index+m[1].length+2;out[m[1]]={value:m[2],start,end:start+m[2].length};}return out;};
 let depth=0,root=null;const elements=[];
 for(const m of xml.matchAll(TAG)){
  const [all,close,tag,text,empty]=m;
  if(close){depth--;continue;}
  const node={tag,attrs:attrs(text,m.index+1+tag.length)};
  if(depth===0){if(root)throw Error('Schaltung hat mehrere Wurzeln');root=node;}
  else if(depth===1)elements.push(node);
  if(!empty)depth++;
 }
 if(!root||root.tag!=='cir'||depth!==0)throw Error('Schaltung nicht lesbar');
 return {root,elements};
}
// Engine elements come first in the export, in getElements() order; scopes and sliders follow.
export function sweepTargets(scan,types){
 if(!Array.isArray(types)||types.length>scan.elements.length)return [];
 const out=[];
 types.forEach((type,element)=>{
  for(const p of PARAMETERS[type]||[]){
   const a=scan.elements[element].attrs[p.attr],value=Number(a?.value);
   if(a&&a.value!==''&&Number.isFinite(value))out.push({element,type,...p,value});
  }
 });
 return out;
}
const number=v=>{if(!Number.isFinite(v))throw Error('Ungültiger Wert');return String(v);};
// changes: [{element: index or 'root', attr, value}]; every attribute must already exist.
export function withValues(xml,scan,changes){
 const edits=changes.map(c=>{
  const node=c.element==='root'?scan.root:scan.elements[c.element],a=node?.attrs[c.attr];
  if(!a)throw Error('Parameter '+c.attr+' nicht vorhanden');
  return {a,text:number(c.value)};
 }).sort((x,y)=>y.a.start-x.a.start);
 for(const e of edits)xml=xml.slice(0,e.a.start)+e.text+xml.slice(e.a.end);
 return xml;
}
export function sweepValues({from,to,points,scale='lin'}){
 if(!Number.isFinite(from)||!Number.isFinite(to)||!Number.isInteger(points)||points<2||points>201||from===to||!['lin','log'].includes(scale))throw Error('Bereich nicht nutzbar: Von und Bis müssen verschiedene Zahlen sein, Punkte 2 bis 201.');
 if(scale==='log'&&!(from>0&&to>0))throw Error('Logarithmische Teilung braucht Werte über 0: Von und Bis anpassen oder Teilung „linear“ wählen.');
 return Array.from({length:points},(_,i)=>{
  if(i===0)return from;if(i===points-1)return to;
  const f=i/(points-1);return scale==='log'?from*Math.pow(to/from,f):from+(to-from)*f;
 });
}
// Time-weighted statistics of one channel (trapezoidal).
export function stats(samples,channel=0){
 if(!Array.isArray(samples)||samples.length<2)throw Error('Zu wenige Abtastwerte');
 let area=0,square=0,min=Infinity,max=-Infinity;
 for(let i=0;i<samples.length;i++){
  const v=samples[i].v[channel];if(!Number.isFinite(v))throw Error('Ungültiger Abtastwert');
  min=Math.min(min,v);max=Math.max(max,v);
  if(i){const p=samples[i-1].v[channel],dt=samples[i].t-samples[i-1].t;if(!(dt>0))throw Error('Zeitfolge ungültig');area+=dt*(p+v)/2;square+=dt*(p*p+p*v+v*v)/3;}
 }
 const time=samples.at(-1).t-samples[0].t;
 return {mean:area/time,rms:Math.sqrt(square/time),min,max,pp:max-min};
}
// Complex ratio output/input of the fundamental at a known frequency. Channel 0 = input, 1 = output.
export function transfer(samples,hz){
 if(!Array.isArray(samples)||samples.length<16||!(hz>0))throw Error('Ungültige Aufnahme');
 const a=samples.map(p=>({t:p.t,v:p.v[0],i:p.v[1]})),x=fit(a,hz,'v'),y=fit(a,hz,'i');
 if(!x||!y||!(x.rms>0))return null;
 const d=x.re*x.re+x.im*x.im,re=(y.re*x.re+y.im*x.im)/d,im=(y.im*x.re-y.re*x.im)/d,gain=Math.hypot(re,im);
 return {gain,db:gain>0?20*Math.log10(gain):-Infinity,phaseDeg:gain>0?Math.atan2(im,re)*180/Math.PI:0,inputRms:x.rms,outputRms:y.rms,inputResidual:x.residual,outputResidual:y.residual};
}
// Two consecutive windows agree: the response has settled. A decaying start-up transient
// shows as a shrinking fit residual of the output; a constant one is distortion and stays.
export function settled(a,b,{gain=.002,phase=.1,residual=.005}={}){
 if(!a||!b)return false;
 const scale=Math.max(a.gain,b.gain);
 if(scale<1e-12)return true;
 let d=Math.abs(a.phaseDeg-b.phaseDeg);if(d>180)d=360-d;
 const r=b.outputResidual||0,q=a.outputResidual||0;
 return Math.abs(a.gain-b.gain)<=gain*scale&&d<=phase&&(r<=residual||Math.abs(r-q)<=.1*r);
}
// Remove 360° jumps along the frequency axis.
export function unwrap(phases){
 const out=[];let shift=0;
 phases.forEach((p,i)=>{
  if(i&&Number.isFinite(p)&&Number.isFinite(phases[i-1])){const d=p-phases[i-1];if(d>180)shift-=360;else if(d<-180)shift+=360;}
  out.push(p+shift);
 });
 return out;
}
// First frequency where the gain has dropped 3 dB below its maximum, on either side of that maximum.
export function corners(points){
 const ok=points.filter(p=>Number.isFinite(p.db));if(ok.length<2)return {peak:null,lower:null,upper:null};
 const k=ok.reduce((m,p,i)=>p.db>ok[m].db?i:m,0),limit=ok[k].db-3;
 const cross=(a,b)=>Math.pow(10,Math.log10(a.hz)+(Math.log10(b.hz)-Math.log10(a.hz))*(limit-a.db)/(b.db-a.db));
 let upper=null,lower=null;
 for(let i=k+1;i<ok.length;i++)if(ok[i].db<=limit){upper=cross(ok[i-1],ok[i]);break;}
 for(let i=k-1;i>=0;i--)if(ok[i].db<=limit){lower=cross(ok[i+1],ok[i]);break;}
 return {peak:{hz:ok[k].hz,db:ok[k].db},lower,upper};
}
const row=a=>a.map(v=>v===null||v===undefined?'':String(v)).join(',');
export function sweepCSV(points,{parameter,unit}){
 return row(['value_'+(parameter||'x'),'mean_'+unit,'rms_'+unit,'min_'+unit,'max_'+unit,'peak_to_peak_'+unit])+'\r\n'+points.map(p=>row([p.x,p.mean,p.rms,p.min,p.max,p.pp])).join('\r\n')+'\r\n';
}
export function bodeCSV(points){
 return 'frequency_hz,gain,gain_db,phase_deg,settled\r\n'+points.map(p=>row([p.hz,p.gain,p.db,p.phaseDeg,p.settled?1:0])).join('\r\n')+'\r\n';
}
