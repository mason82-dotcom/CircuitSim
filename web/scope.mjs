// SPDX-License-Identifier: GPL-2.0-or-later
// Synchronized scalar voltage/current capture with optional interpolated edge trigger.
export class ScopeCapture {
 constructor({channels,duration,mode='immediate',level=0,maxSamples=200000,maxWait=1}){
   if(!Number.isInteger(channels)||channels<1||channels>4||!Number.isFinite(duration)||duration<.001||duration>1||!['immediate','rising','falling'].includes(mode)||!Number.isFinite(level)||!Number.isInteger(maxSamples)||maxSamples<2||!Number.isFinite(maxWait)||maxWait<=0)throw Error('Ungültige Oszilloskop-Konfiguration');
   Object.assign(this,{channels,duration,mode,level,maxSamples,maxWait,samples:[],complete:false,triggered:false,previous:null,firstTime:null,start:null});
 }
 add(t,values){
   if(this.complete)return true;
   if(!Number.isFinite(t)||!Array.isArray(values)||values.length!==this.channels||!values.every(Number.isFinite))throw Error('Ungültiger Abtastwert');
   const p=this.previous,q={t,v:[...values]};
   if(p&&t<=p.t)throw Error('Simulationszeit nicht monoton');
   this.previous=q;
   if(this.firstTime===null)this.firstTime=t;
   const interpolate=(x,y,target)=>({t:target,v:x.v.map((v,k)=>v+(y.v[k]-v)*(target-x.t)/(y.t-x.t))});
   const push=sample=>{if(this.samples.length>=this.maxSamples)throw Error('Abtastgrenze erreicht');this.samples.push(sample);};
   if(!this.triggered){
     let start=null;
     if(this.mode==='immediate')start=q;
     else if(p){
       const x=p.v[0],y=q.v[0],l=this.level;
       if((this.mode==='rising'&&x<l&&y>=l)||(this.mode==='falling'&&x>l&&y<=l)){
         start=interpolate(p,q,p.t+(q.t-p.t)*(l-x)/(y-x));
         // The trigger channel is defined by this level; avoid floating-point drift.
         start.v[0]=l;
       }
     }
     if(!start){if(t-this.firstTime>=this.maxWait)throw Error('Trigger nicht erreicht');return false;}
     if(start.t-this.firstTime>this.maxWait)throw Error('Trigger nicht erreicht');
     this.triggered=true;this.start=start.t;push(start);
     if(start.t===q.t)return false;
     const end=this.start+this.duration;
     if(q.t>=end){push(interpolate(start,q,end));this.complete=true;return true;}
     push(q);return false;
   }
   const end=this.start+this.duration;
   if(q.t>=end){push(interpolate(p,q,end));this.complete=true;return true;}
   push(q);return false;
 }
}
export function scopeCSV(samples,channels,units=Array(channels).fill('V')){
 if(!samples.length)return '';
 if(units.length!==channels||units.some(u=>!['V','A'].includes(u)))throw Error('Ungültige Kanaleinheit');
 return ['time_s',...Array.from({length:channels},(_,i)=>'CH'+(i+1)+'_'+units[i])].join(',')+'\r\n'+samples.map(p=>[p.t-samples[0].t,...p.v].join(',')).join('\r\n')+'\r\n';
}
