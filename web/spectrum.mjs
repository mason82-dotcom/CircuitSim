// SPDX-License-Identifier: GPL-2.0-or-later
// Analysis of a completed voltage capture; linear interpolation of adaptive steps.
function validate(a) {
  if(!Array.isArray(a)||a.length<3||a.length>200000)return null;
  let lo=Infinity,hi=-Infinity,maxStep=0;
  for(let n=0;n<a.length;n++){
    const p=a[n];if(!Number.isFinite(p.t)||!Number.isFinite(p.v))return null;
    lo=Math.min(lo,p.v);hi=Math.max(hi,p.v);
    if(n){const dt=p.t-a[n-1].t;if(!(dt>0))return null;maxStep=Math.max(maxStep,dt);}
  }
  return {lo,hi,maxStep,duration:a.at(-1).t-a[0].t};
}
export function frequency(a){
  const s=validate(a);if(!s||s.hi-s.lo<=1e-9)return null;
  const mid=(s.hi+s.lo)/2,h=(s.hi-s.lo)*.05,cross=[];
  let armed=a[0].v<=mid-h,candidate=null;
  for(let n=1;n<a.length;n++){
    const p=a[n-1],q=a[n];
    if(q.v<=mid-h){armed=true;candidate=null;}
    if(armed&&p.v<mid&&q.v>=mid)candidate=p.t+(q.t-p.t)*(mid-p.v)/(q.v-p.v);
    if(armed&&candidate!==null&&q.v>=mid+h){cross.push(candidate);armed=false;candidate=null;}
  }
  if(cross.length<3)return null;
  const periods=cross.slice(1).map((t,n)=>t-cross[n]);
  const period=periods.reduce((x,y)=>x+y,0)/periods.length;
  if(period<=0||s.maxStep>period/10||periods.some(p=>Math.abs(p-period)>period*.1))return null;
  return {hz:1/period,period,cycles:periods.length};
}
export function spectrum(a){
  const s=validate(a);if(!s||s.duration<=0)return null;
  // Limit interpolation density and report only frequencies conservatively
  // supported by both the largest input step and the uniform sample grid.
  const available=Math.floor(s.duration/s.maxStep);
  const N=2**Math.floor(Math.log2(Math.min(2048,available)));
  if(N<32)return null;
  const dt=s.duration/N,values=new Float64Array(N);
  let p=0,mean=0;
  for(let n=0;n<N;n++){
    const t=a[0].t+n*dt;
    while(p+1<a.length-1&&a[p+1].t<t)p++;
    const x=a[p],y=a[p+1];
    values[n]=x.v+(y.v-x.v)*(t-x.t)/(y.t-x.t);mean+=values[n];
  }
  mean/=N;
  const re=new Float64Array(N),im=new Float64Array(N);let sumWindow=0;
  for(let n=0;n<N;n++){const w=.5-.5*Math.cos(2*Math.PI*n/N);re[n]=(values[n]-mean)*w;sumWindow+=w;}
  for(let i=1,j=0;i<N;i++){let b=N>>1;for(;j&b;b>>=1)j^=b;j^=b;if(i<j){const x=re[i];re[i]=re[j];re[j]=x;}}
  for(let len=2;len<=N;len*=2){
    for(let i=0;i<N;i+=len)for(let k=0;k<len/2;k++){
      const angle=-2*Math.PI*k/len,c=Math.cos(angle),d=Math.sin(angle),u=i+k,v=u+len/2;
      const r=re[v]*c-im[v]*d,m=re[v]*d+im[v]*c;
      re[v]=re[u]-r;im[v]=im[u]-m;re[u]+=r;im[u]+=m;
    }
  }
  const resolution=1/s.duration,maxHz=Math.min(.5/s.maxStep,.5/dt),bins=[];
  for(let k=1;k<N/2&&k*resolution<=maxHz;k++)bins.push({hz:k*resolution,peakV:2*Math.hypot(re[k],im[k])/sumWindow});
  const peak=bins.reduce((best,b)=>!best||b.peakV>best.peakV?b:best,null);
  return {bins,peak:peak&&peak.peakV>1e-9?peak:null,resolution,maxHz,samples:N};
}
