// SPDX-License-Identifier: GPL-2.0-or-later
// Independent DC comparison of the *reduced* models, not vendor validation.
import {createRequire} from 'node:module';
import {spawnSync} from 'node:child_process';
import {mkdir,mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {commercialModels} from '../web/commercial-models.mjs';
import {makeTransistorBench} from '../web/transistor-models.mjs';

const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const models=commercialModels(),rows=[];
const temp=await mkdtemp(join(tmpdir(),'circuitsim-ngspice-'));
const outDir='test-results/commercial-spice-dc';
await mkdir(outDir,{recursive:true});
let browser;
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const version=spawnSync('ngspice',['--version'],{encoding:'utf8',timeout:10000});
const referenceVersion=(version.stdout??'').trim();
const checks=(a,b,abs,rel)=>finite(a)&&finite(b)&&Math.abs(a-b)<=Math.max(abs,rel*Math.max(Math.abs(a),Math.abs(b)));
function deck(bench){
 const p=bench.parameters,f=bench.family,s=f.polarity;
 const lines=['CircuitSim reduced commercial model DC reference','.temp 26.85','Vsup sup 0 '+bench.supplyV,'Vdrive drive 0 '+bench.driveV,
  'Rload sup out '+bench.loadOhm,'Rdrive drive ctrl '+bench.driveOhm];
 const series=(name,a,b,r)=>{if(r>0){lines.push('R'+name+' '+a+' '+b+' '+r);return b;}return a;};
 if(f.kind==='bjt'){
  const c=series('c','out','ci',p.RC),b=series('b','ctrl','bi',p.RB),e=series('e','0','ei',p.RE);
  const fields='BF IS BR NF NR ISE NE ISC NC IKF IKR VAF VAR CJE VJE MJE CJC VJC MJC TF TR'.split(' ');
  // Zero reciprocal effects are disabled in CircuitJS; leave these at
  // ngspice's disabled default rather than pass a division-by-zero value.
  const parameters=fields.filter(k=>!['IKF','IKR','VAF','VAR'].includes(k)||p[k]!==0).map(k=>k+'='+p[k]).join(' ');
  lines.push('Qdut '+c+' '+b+' '+e+' DUT','.model DUT '+(s===1?'NPN':'PNP')+' ('+parameters+')');
 }else{
  const d=series('d','out','di',p.RD),g='ctrl',source=series('s','0','si',p.RS);
  if(f.kind==='jfet'){
   lines.push('Jdut '+d+' '+g+' '+source+' DUT','.model DUT '+(s===1?'NJF':'PJF')+' (VTO='+s*p.VT+' BETA='+p.BETA/2+' LAMBDA='+p.LAMBDA+' CGS='+p.CGS+' CGD='+p.CGD+')');
  }else{
   lines.push('Mdut '+d+' '+g+' '+source+' '+source+' DUT W=1u L=1u','.model DUT '+(s===1?'NMOS':'PMOS')+' (LEVEL=1 VTO='+s*p.VT+' KP='+p.BETA+' LAMBDA='+p.LAMBDA+' GAMMA=0)');
  }
 }
 lines.push('.control','set numdgt=15','op','print v(out) v(ctrl)','quit','.endc','.end');
 return lines.join('\n')+'\n';
}
async function runReference(name,netlist){
 const file=join(temp,name+'.cir');
 await writeFile(file,netlist);
 await writeFile(join(outDir,name+'.cir'),netlist);
 const r=spawnSync('ngspice',['-b',file],{encoding:'utf8',timeout:20000,maxBuffer:1024*1024});
 const log=(r.stdout??'')+'\n'+(r.stderr??'');
 await writeFile(join(outDir,name+'.log'),log);
 if(r.status!==0||r.error||/^\s*(?:fatal error|error:)/im.test(log))throw Error('ngspice failure: '+name);
 const voltage=node=>{const m=log.match(new RegExp('^\\s*v\\('+node+'\\)\\s*=\\s*([+-]?[\\d.]+(?:e[+-]?\\d+)?)','im'));const v=m?Number(m[1]):NaN;if(!finite(v))throw Error('Missing ngspice voltage '+node);return v;};
 return {outV:voltage('out'),ctrlV:voltage('ctrl')};
}
let control=null,fatal=null;
try{
 if(version.status!==0||!referenceVersion)throw Error('ngspice unavailable');
 control=await runReference('reference-control','Independent resistor divider\nVsup sup 0 5\nR1 sup out 1000\nR2 out 0 1000\nVctrl ctrl 0 1\n.control\nset numdgt=15\nop\nprint v(out) v(ctrl)\nquit\n.endc\n.end\n');
 if(Math.abs(control.outV-2.5)>1e-8||Math.abs(control.ctrlV-1)>1e-8)throw Error('Independent reference positive control failed');
 const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
 browser=await chromium.launch({headless:true});
 const context=await browser.newContext({serviceWorkers:'block'});
 await context.route('**/*',r=>new URL(r.request().url()).origin===origin||/^(data:|blob:|about:)/.test(r.request().url())?r.continue():r.abort());
 for(const model of models){
  const off=makeTransistorBench(model.id,model.parameters,model.options,'off',null,model.name);
  const on=makeTransistorBench(model.id,model.parameters,model.options,'on',null,model.name);
  const transition=makeTransistorBench(model.id,model.parameters,model.options,'on',{driveV:model.id==='npn'||model.id==='pnp'?0.72:model.id==='njfet'||model.id==='pjfet'?model.parameters.VT/2:model.parameters.VT+.35,supplyV:5,loadOhm:1000,driveOhm:off.driveOhm},model.name);
  for(const [state,bench] of [['off',off],['transition',transition],['on',on]]){
   const rec={part:model.part,state,scope:'reduced-model-dc-only',driveV:bench.driveV,supplyV:bench.supplyV,loadOhm:bench.loadOhm,driveOhm:bench.driveOhm,requestedTimeStep:bench.timeStep,sourceRevision:model.sourceRevision,pass:false};
   let page=null;
   const errors=[];
   try{
    const ref=await runReference(model.part+'-'+state,deck(bench));
    const s=bench.family.polarity;
    rec.reference={...ref,outputA:s*(bench.supplyV-ref.outV)/bench.loadOhm,controlA:s*(bench.driveV-ref.ctrlV)/bench.driveOhm,terminalV:s*ref.outV,controlV:s*ref.ctrlV};
    page=await context.newPage();
    page.on('pageerror',e=>errors.push(e.message));
    page.on('dialog',d=>{errors.push(d.message());d.dismiss().catch(()=>{});});
    await page.goto(base+'/');
    await page.waitForFunction(()=>typeof document.querySelector('#frame')?.contentWindow?.CircuitJS1?.getElements==='function'&&!document.querySelector('#run')?.disabled,null,{timeout:30000});
    const result=await page.evaluate(async bench=>{
     const sim=document.querySelector('#frame').contentWindow.CircuitJS1;
     const {acquirePoint}=await import('./transistor-curves.mjs');
     const row=await acquirePoint(sim,{bench,index:0,series:0,mode:'transfer'},{timeoutMs:30000});
     return {row,modelPresent:sim.exportCircuit().includes(bench.name)};
    },bench);
    rec.engine=result.row;
    rec.errors=errors;
    rec.deltas={outputA:result.row.outputA-rec.reference.outputA,controlA:result.row.controlA-rec.reference.controlA,terminalV:result.row.terminalV-rec.reference.terminalV,controlV:result.row.controlV-rec.reference.controlV};
    rec.checks={settled:result.row.status==='PASS',fineStep:bench.timeStep===1.25e-6&&result.row.checks.step===true&&result.row.timeStepEvidence.max<=1.25e-6*1.001,modelPresent:result.modelPresent,noErrors:errors.length===0,
     outputCurrent:checks(result.row.outputA,rec.reference.outputA,20e-6,.05),
     controlCurrent:checks(result.row.controlA,rec.reference.controlA,5e-6,.1),
     terminalVoltage:checks(result.row.terminalV,rec.reference.terminalV,.02,.05),
     controlVoltage:checks(result.row.controlV,rec.reference.controlV,.02,.05)};
    rec.pass=Object.values(rec.checks).every(Boolean);
   }catch(e){rec.error=String(e.message??e);}
   finally{if(page)await page.close();}
   rows.push(rec);console.log(JSON.stringify(rec));
  }
 }
}catch(e){fatal=String(e.message??e);console.error(e);}
finally{
 if(browser)await browser.close();
 await rm(temp,{recursive:true,force:true});
 const expected=models.length*3,passed=rows.filter(r=>r.pass).length;
 const pass=!fatal&&rows.length===expected&&passed===expected;
 const report={pass,scope:'Mapped reduced model DC comparison; no manufacturer equivalence',referenceVersion,referenceControl:control,fatal,expected,observed:rows.length,passed,failed:rows.length-passed,tolerances:{outputCurrentAbsA:20e-6,outputCurrentRelative:.05,controlCurrentAbsA:5e-6,controlCurrentRelative:.1,voltageAbsV:.02,voltageRelative:.05},rows};
 await writeFile(join(outDir,'report.json'),JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({pass,expected,observed:rows.length,passed,failed:rows.length-passed,fatal}));
 if(!pass)process.exitCode=1;
}
