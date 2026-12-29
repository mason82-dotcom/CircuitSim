// SPDX-License-Identifier: GPL-2.0-or-later
// Independent single-state charge-control reference. Ideal current commutation,
// abrupt blocking at Q=0; NOT a voltage-domain diode or manufacturer fit.
const need=(v,msg)=>{if(!v)throw Error(msg);};
const finite=v=>typeof v==='number'&&Number.isFinite(v);
// Stable moments of exp(-x); x is time normalized by carrier lifetime.
function moments(x){
 const a=-Math.expm1(-x);
 if(x<.01){
  const b=x*x*(.5+x*(-1/6+x*(1/24+x*(-1/120+x/720))));
  const c=x*x*x*(1/6+x*(-1/24+x*(1/120+x*(-1/720+x/5040))));
  return [a,b,c];
 }
 return [a,x-a,x*x/2-x+a];
}
function state(q,u,k,x){
 const [a,b,c]=moments(x);
 return {q:q*Math.exp(-x)+u*a+k*b,recombined:q*a+u*b+k*c};
}
export function simulateRecovery({forwardA,reverseA,lifetimeS,rampS=0,samples=200}){
 need([forwardA,reverseA,lifetimeS,rampS].every(finite)&&forwardA>=1e-9&&forwardA<=1e4&&reverseA>=1e-9&&reverseA<=1e4&&lifetimeS>=1e-12&&lifetimeS<=1&&rampS>=0&&Number.isInteger(samples)&&samples>=20&&samples<=2000,'Ungültige Reverse-Recovery-Parameter');
 const ratio=reverseA/forwardA,h=rampS/lifetimeS;
 need(ratio>=.001&&ratio<=1000&&h<=100&&(h===0||h>=1e-6),'Kommutierungsverhältnis außerhalb Modellbereich');
 const scale=forwardA*lifetimeS,k=h>0?-(1+ratio)/h:0;
 const zero=h>0?h/(1+ratio):0;
 let end,recombined;
 const rh=h>0?state(1,1,k,h):{q:1,recombined:0};
 if(h>0&&rh.q<=0){
  let lo=zero,hi=h;for(let i=0;i<80;i++){const m=(lo+hi)/2;if(state(1,1,k,m).q>0)lo=m;else hi=m;}
  end=(lo+hi)/2;recombined=state(1,1,k,end).recombined;
 }else{
  const tail=Math.log1p(rh.q/ratio);end=h+tail;
  recombined=rh.recombined+state(rh.q,-ratio,0,tail).recombined;
 }
 const current=x=>h>0&&x<h?1+k*x:-ratio;
 const qAt=x=>x>=end?0:h>0&&x<=h?state(1,1,k,x).q:state(rh.q,-ratio,0,x-h).q;
 const primitive=x=>h>0&&x<=h?x+k*x*x/2:h*(1-ratio)/2-ratio*(x-h);
 const injected=primitive(zero)*scale,extracted=(primitive(zero)-primitive(end))*scale;
 const initial=scale,recombinedC=recombined*scale,residual=initial+injected-extracted-recombinedC;
 const peakA=-current(end)*forwardA,storageS=(end-zero)*lifetimeS;
 const times=new Set([0,zero,end]);if(h>0&&h<end)times.add(h);
 for(let i=1;i<samples;i++)times.add(end*i/samples);
 const rows=[...times].sort((a,b)=>a-b).map(x=>({timeS:x*lifetimeS,currentA:current(x)*forwardA,storedC:Math.max(0,qAt(x))*scale,phase:x<zero?'forward':x===end?'blocking-edge':'recovery'}));
 rows.push({timeS:end*lifetimeS,currentA:0,storedC:0,phase:'blocked'});
 rows.push({timeS:(end+Math.max(end*.1,.1))*lifetimeS,currentA:0,storedC:0,phase:'blocked'});
 const tolerance=Math.max(1e-24,(initial+injected)*1e-8);
 return {rows,initialC:initial,injectedC:injected,extractedC:extracted,recombinedC,residualC:residual,peakReverseA:peakA,storageS,commutationS:end*lifetimeS,zeroCrossS:zero*lifetimeS,status:Math.abs(residual)<=tolerance&&extracted>=0&&recombinedC>=-tolerance?'PASS':'FAIL',referenceOnly:true,abruptBlocking:true};
}
export function recoveryCSV(r){return 'time_s,current_A,stored_charge_C,phase\n'+r.rows.map(x=>[x.timeS,x.currentA,x.storedC,x.phase].join(',')).join('\n')+'\n';}
