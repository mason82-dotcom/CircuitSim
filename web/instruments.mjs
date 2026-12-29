// SPDX-License-Identifier: GPL-2.0-or-later
export class Capture {
  constructor(duration, maxSamples=200000) {
    if(!Number.isFinite(duration)||duration<.001||duration>1)throw Error('Messdauer: 1–1000 ms');
    this.duration=duration;this.maxSamples=maxSamples;this.samples=[];this.complete=false;
  }
  add(t,v,i) {
    if(this.complete)return true;
    if(![t,v,i].every(Number.isFinite))throw Error('Ungültiger Messwert');
    const a=this.samples, p=a.at(-1);
    if(p&&t<=p.t)throw Error('Simulationszeit nicht monoton');
    if(a.length>=this.maxSamples)throw Error('Abtastgrenze erreicht; kürzere Messdauer wählen');
    if(!p){this.start=t;a.push({t,v,i});return false;}
    const end=this.start+this.duration;
    if(t>=end){const f=(end-p.t)/(t-p.t);a.push({t:end,v:p.v+(v-p.v)*f,i:p.i+(i-p.i)*f});this.complete=true;}
    else a.push({t,v,i});
    return this.complete;
  }
}
export function summarize(a){
  if(a.length<2)return null;
  let time=0,vs=0,is=0,v2=0,i2=0,power=0,minV=Infinity,maxV=-Infinity,maxStep=0;
  for(const s of a){if(![s.t,s.v,s.i].every(Number.isFinite))throw Error('Ungültige Stichprobe');minV=Math.min(minV,s.v);maxV=Math.max(maxV,s.v);}
  for(let n=1;n<a.length;n++){
    const p=a[n-1],q=a[n],dt=q.t-p.t;
    if(!(dt>0))throw Error('Zeitfolge ungültig');
    time+=dt;maxStep=Math.max(maxStep,dt);
    vs+=dt*(p.v+q.v)/2;is+=dt*(p.i+q.i)/2;
    v2+=dt*(p.v*p.v+p.v*q.v+q.v*q.v)/3;
    i2+=dt*(p.i*p.i+p.i*q.i+q.i*q.i)/3;
    power+=dt*(2*p.v*p.i+p.v*q.i+q.v*p.i+2*q.v*q.i)/6;
  }
  return {time,meanV:vs/time,meanI:is/time,rmsV:Math.sqrt(v2/time),rmsI:Math.sqrt(i2/time),power:power/time,minV,maxV,ppV:maxV-minV,maxStep};
}
export function traceCSV(a){const start=a[0]?.t??0;return 'time_s,voltage_V,current_A\r\n'+a.map(s=>[s.t-start,s.v,s.i].join(',')).join('\r\n')+'\r\n';}
