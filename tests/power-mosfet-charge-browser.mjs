// SPDX-License-Identifier: GPL-2.0-or-later
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
import {powerChargeModels,makePowerChargeFixture,analyticCharge,measuredChargeVoltage} from '../web/power-mosfet-charge.mjs';
const root='test-results/power-mosfet-dc/charge',base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
await mkdir(root,{recursive:true});
const rows=[],models=powerChargeModels();let browser,fatal=null;
try{
 const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
 browser=await chromium.launch({headless:true});const context=await browser.newContext({serviceWorkers:'block'});
 await context.route('**/*',r=>new URL(r.request().url()).origin===origin||/^(data:|blob:|about:)/.test(r.request().url())?r.continue():r.abort());
 for(const model of models)for(const branch of ['GS','GD','D1'])for(const direction of ['charge','discharge']){
  const b=makePowerChargeFixture(model.part,branch,direction),rec={part:b.part,branch,direction,pass:false},page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{errors.push(d.message());d.dismiss().catch(()=>{});});
  try{
   await page.goto(base+'/');await page.waitForFunction(()=>typeof document.querySelector('#frame')?.contentWindow?.CircuitJS1?.csNonlinearCapacitors==='function');
   await page.locator('#frame').evaluate(async(frame,{circuit,initialV,driveV})=>{
    const w=frame.contentWindow,s=w.CircuitJS1;s.setSimRunning(false);await s.importCircuit(circuit,false);s.setExtVoltage('CV_STEP',initialV);
    const es=s.getElements(),r=es.find(e=>e.getType()==='ResistorElm'),c=es.find(e=>e.getType()==='CapacitorElm');if(!r||!c)throw Error('Missing fixture elements');
    const start=s.getTime(),st={samples:[],last:-Infinity,changed:false,done:false,error:null,xml:s.exportCircuit()};w.__powerCharge=st;
    s.ontimestep=()=>{try{if(st.done)return;const t=s.getTime()-start;if(t<=st.last)return;st.last=t;if(t<10e-6)return;
     const info=s.csNonlinearCapacitors();if(info.length!==1)throw Error('Missing native charge state');
     const row=[t,s.getNodeVoltage('SUP'),s.getNodeVoltage('OUT'),s.getNodeVoltage('REF'),r.getCurrent(),c.getCurrent(),info[0].voltage,info[0].charge,info[0].seriesResistance];
     if(!row.every(Number.isFinite)||st.samples.length>=10000)throw Error('Invalid sample');
     st.samples.push(row);if(!st.changed){st.changed=true;s.setExtVoltage('CV_STEP',driveV);}if(t>=20e-6)st.done=true;
    }catch(e){st.error=String(e.message??e);st.done=true;}};
    s.setSimRunning(true);
   },{circuit:b.circuit,initialV:b.initialV,driveV:b.driveV});
   await page.waitForFunction(()=>document.querySelector('#frame').contentWindow.__powerCharge?.done,null,{timeout:30000});
   const data=await page.locator('#frame').evaluate(f=>{const w=f.contentWindow,s=w.CircuitJS1;s.setSimRunning(false);s.ontimestep=null;return w.__powerCharge;});
   await writeFile(root+'/'+b.part+'-'+branch+'-'+direction+'.json',JSON.stringify(data));
   const a=data.samples;if(data.error||a.length<5)throw Error(data.error||'Incomplete data');
   const first=a[0],last=a.at(-1),voltages=a.map(z=>measuredChargeVoltage(z[6])),endpointAdjustments=voltages.filter((v,i)=>v!==a[i][6]).length,maxEndpointAdjustmentV=Math.max(...voltages.map((v,i)=>Math.abs(v-a[i][6]))),q0=analyticCharge(model,branch,voltages[0]),qTotal=analyticCharge(model,branch,voltages.at(-1))-q0;
   let integrated=0,integratedR=0,maxAnalytic=0,maxNative=0,maxKcl=0,maxOhm=0,maxStep=0,minStep=Infinity;
   for(let i=1;i<a.length;i++){
    const z=a[i],dt=z[0]-a[i-1][0];minStep=Math.min(minStep,dt);maxStep=Math.max(maxStep,dt);
    integrated+=z[5]*dt;integratedR+=z[4]*dt;
    const q=analyticCharge(model,branch,voltages[i])-q0;
    maxAnalytic=Math.max(maxAnalytic,Math.abs(integrated-q),Math.abs(integratedR-q));
    maxNative=Math.max(maxNative,Math.abs(z[7]-b.law.charge(voltages[i])));
    maxKcl=Math.max(maxKcl,Math.abs(z[4]-z[5]));
    maxOhm=Math.max(maxOhm,Math.abs(z[4]-(z[1]-z[2])/b.resistance));
   }
   const nominal=Math.abs(analyticCharge(model,branch,10)),tol=nominal*.005,currentTol=Math.max(1e-15,nominal/5e-7*.001);
   rec.evidence={samples:a.length,endpointAdjustments,maxEndpointAdjustmentV,nominalChargeC:nominal,integratedC:integrated,referenceChargeC:qTotal,maxAnalyticResidualC:maxAnalytic,maxNativeResidualC:maxNative,maxKclA:maxKcl,maxOhmA:maxOhm,maxStep,initialV:first[6],finalV:last[6],toleranceC:tol};
   rec.checks={noErrors:errors.length===0,model:data.xml.includes('csCv='),timing:minStep>0&&maxStep<=b.dt*1.001&&last[0]-first[0]>=9.9e-6,
    source:Math.abs(first[1]-b.initialV)<.001&&Math.abs(last[1]-b.driveV)<.001,settled:Math.abs(first[6]-b.initialV)<.01&&Math.abs(last[6]-b.driveV)<.01,
    charge:maxAnalytic<=tol&&Math.abs(qTotal)>=nominal*.99,native:maxNative<=nominal*1e-6,kcl:maxKcl<=currentTol&&maxOhm<=currentTol};
   rec.pass=Object.values(rec.checks).every(Boolean);
  }catch(e){rec.error=String(e.message??e);}finally{await page.close();}
  rec.errors=errors;rows.push(rec);console.log(JSON.stringify(rec));
 }
}catch(e){fatal=String(e.message??e);console.error(e);}
finally{
 if(browser)await browser.close();
 const expected=models.length*6,passed=rows.filter(r=>r.pass).length,pass=!fatal&&rows.length===expected&&passed===expected;
 await writeFile(root+'/report.json',JSON.stringify({pass,scope:'isolated source-based overlap and reverse-depletion charge components',expected,observed:rows.length,passed,failed:rows.length-passed,fatal,rows},null,2));
 console.log(JSON.stringify({chargePass:pass,expected,observed:rows.length,passed,failed:rows.length-passed,fatal}));
 if(!pass)process.exitCode=1;
}
