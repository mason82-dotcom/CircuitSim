// SPDX-License-Identifier: GPL-2.0-or-later
// Synchronized scalar voltage/current capture with optional interpolated edge trigger
// and pre-trigger history. `start` is the beginning of the window, `trigger` the trigger instant.
export class ScopeCapture {
 constructor({channels,duration,mode='immediate',level=0,maxSamples=200000,maxWait=1,pretrigger=0}){
   if(!Number.isInteger(channels)||channels<1||channels>4||!Number.isFinite(duration)||duration<.001||duration>1||!['immediate','rising','falling'].includes(mode)||!Number.isFinite(level)||!Number.isInteger(maxSamples)||maxSamples<2||!Number.isFinite(maxWait)||maxWait<=0||!Number.isFinite(pretrigger)||pretrigger<0||pretrigger>.9)throw Error('Ungültige Oszilloskop-Konfiguration');
   // Immediate captures have no trigger event, hence no history to keep.
   const pre=mode==='immediate'?0:duration*pretrigger;
   Object.assign(this,{channels,duration,mode,level,maxSamples,maxWait,pre,samples:[],history:[],head:0,complete:false,triggered:false,previous:null,firstTime:null,start:null,trigger:null});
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
     // Like a real scope: the trigger is armed only once the pre-trigger history is filled.
     const armedAt=this.firstTime+this.pre;
     if(start&&start.t<armedAt)start=null;
     if(!start){
       if(t-armedAt>=this.maxWait)throw Error('Trigger nicht erreicht');
       if(this.pre>0)this.remember(q);
       return false;
     }
     if(start.t-armedAt>this.maxWait)throw Error('Trigger nicht erreicht');
     this.triggered=true;this.trigger=start.t;this.start=start.t-this.pre;
     if(this.pre>0){
       const h=this.history;let i=this.head;
       while(i+1<h.length&&h[i+1].t<=this.start)i++;
       const next=i+1<h.length?h[i+1]:start;
       push(h[i].t>=this.start?h[i]:interpolate(h[i],next,this.start));
       for(let k=i+1;k<h.length;k++)push(h[k]);
       this.history=[];this.head=0;
     }
     push(start);
     if(start.t===q.t)return false;
     const end=this.start+this.duration;
     if(q.t>=end){push(interpolate(start,q,end));this.complete=true;return true;}
     push(q);return false;
   }
   const end=this.start+this.duration;
   if(q.t>=end){push(interpolate(p,q,end));this.complete=true;return true;}
   push(q);return false;
 }
 remember(q){
   const h=this.history;h.push(q);
   // Keep one sample at or before the window start for interpolation.
   while(this.head+1<h.length&&h[this.head+1].t<=q.t-this.pre)this.head++;
   if(this.head>1024&&this.head>h.length/2){h.splice(0,this.head);this.head=0;}
   if(h.length-this.head>this.maxSamples)throw Error('Abtastgrenze erreicht');
 }
}
// Linear interpolation of all channels at time t; null outside the capture.
export function sampleAt(samples,t){
 if(!samples.length||!Number.isFinite(t)||t<samples[0].t||t>samples.at(-1).t)return null;
 let lo=0,hi=samples.length-1;
 while(hi-lo>1){const m=(lo+hi)>>1;if(samples[m].t<=t)lo=m;else hi=m;}
 const x=samples[lo],y=samples[hi];
 if(y.t===x.t||t===x.t)return [...x.v];
 return x.v.map((v,k)=>v+(y.v[k]-v)*(t-x.t)/(y.t-x.t));
}
// Two time cursors: values per channel, differences B minus A, and 1/|dt|.
export function cursorReadout(samples,tA,tB){
 const a=sampleAt(samples,tA),b=sampleAt(samples,tB);
 if(!a||!b)return null;
 const dt=tB-tA;
 return {a,b,delta:a.map((v,k)=>b[k]-v),dt,hz:dt===0?null:1/Math.abs(dt)};
}
export function scopeCSV(samples,channels,units=Array(channels).fill('V'),origin=samples[0]?.t){
 if(!samples.length)return '';
 if(units.length!==channels||units.some(u=>!['V','A'].includes(u)))throw Error('Ungültige Kanaleinheit');
 return ['time_s',...Array.from({length:channels},(_,i)=>'CH'+(i+1)+'_'+units[i])].join(',')+'\r\n'+samples.map(p=>[p.t-origin,...p.v].join(',')).join('\r\n')+'\r\n';
}
