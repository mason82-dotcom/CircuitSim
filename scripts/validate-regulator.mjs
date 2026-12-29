// SPDX-License-Identifier: GPL-2.0-or-later
// Run locally with a trusted, unpacked CircuitSim web build. No project upload.
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {readFile,realpath,stat,mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {parseArgs} from 'node:util';
import {sweepPlan,inspectCandidate,compareRefinement} from './regulator-validation.mjs';
import {measureRegulator} from './measure-regulator.mjs';
import {makeLoadStepCase,measureLoadStep,compareLoadStepRefinement} from './regulator-load-step.mjs';
const {values:a}=parseArgs({options:{dist:{type:'string'},circuit:{type:'string'},report:{type:'string'},out:{type:'string'},dynamic:{type:'boolean'},help:{type:'boolean'}}});
if(a.help||!a.dist||!a.circuit||!a.report||!a.out){console.log('node scripts/validate-regulator.mjs --dist DIST --circuit FILE.txt --report REPORT.json --out NEW_DIRECTORY [--dynamic]');process.exit(a.help?0:1);}
const root=await realpath(a.dist),raw=await readFile(a.circuit),reportRaw=await readFile(a.report),report=JSON.parse(reportRaw.toString('utf8')),text=raw.toString('utf8');
const candidate=inspectCandidate(text,report),cases=a.dynamic?[1,.5].map(stepFactor=>makeLoadStepCase(text,report,{stepFactor})):sweepPlan(text,report);
const engineCommit=(await readFile(path.join(root,'upstream-commit.txt'),'utf8')).trim();
if(!/^[a-f0-9]{40}$/.test(engineCommit))throw Error('Fehlende Engine-Commitkennung');
const digest=b=>createHash('sha256').update(b).digest('hex');
const hash={candidateSha256:digest(raw),reportSha256:digest(reportRaw),sourceHash:report.sourceHash??null,upstreamCommit:engineCommit};
let playwright;
try{playwright=createRequire(import.meta.url)('playwright');}catch{playwright=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');}
await mkdir(a.out,{recursive:false}); // never overwrite an old measurement
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.json':'application/json','.css':'text/css','.svg':'image/svg+xml','.wasm':'application/wasm','.png':'image/png','.txt':'text/plain; charset=utf-8'};
const server=createServer(async(req,res)=>{
 try{
  if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405).end();return;}
  const pathname=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);
  const target=await realpath(path.resolve(root,'.'+(pathname==='/'?'/index.html':pathname)));
  if(!target.startsWith(root+path.sep)||!(await stat(target)).isFile()){res.writeHead(404).end();return;}
  const b=await readFile(target);res.writeHead(200,{'Content-Type':mime[path.extname(target)]||'application/octet-stream','Cache-Control':'no-store','Content-Length':b.length});res.end(req.method==='HEAD'?undefined:b);
 }catch{res.writeHead(404).end();}
});
await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok);});
const origin='http://127.0.0.1:'+server.address().port,results=[];
let browser,context,blocked=0;
try{
 browser=await playwright.chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
 context=await browser.newContext({serviceWorkers:'block'});
 await context.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===origin||['data:','blob:','about:'].includes(u.protocol))return r.continue();blocked++;return r.abort();});
 for(const test of cases){
  const page=await context.newPage();
  const {circuit,expected,...meta}=test;
  try{
   const result=await (a.dynamic?measureLoadStep:measureRegulator)(page,origin+'/',test);
   const {samples,...summary}=result;
   await writeFile(path.join(a.out,test.id+'.csv'),('time_s,input_V,output_V,ground_V,added_load_A'+(a.dynamic?',control_V':'')+'\n')+samples.map(s=>s.map(v=>v??'').join(',')).join('\n')+'\n',{flag:'wx'});
   results.push({...meta,...summary});console.log(test.id,summary.measurementStatus,summary.targetStatus,summary.meanV);
  }catch(e){results.push({...meta,measurementStatus:'ERROR',targetStatus:'NOT_EVALUATED',error:String(e.message??e)});console.error(test.id,e.message);}
  finally{await page.close();}
 }
}finally{
 await browser?.close();
 await new Promise(ok=>server.close(ok));
 const coarse=results.find(x=>x.inputV===candidate.originalV&&x.loadOhm===1000&&x.stepFactor===1),fine=results.find(x=>x.stepFactor===.5),refinement=a.dynamic?compareLoadStepRefinement(results.find(x=>x.stepFactor===1),fine):compareRefinement(coarse,fine);
 const measurementComplete=results.length===cases.length&&results.every(x=>x.measurementStatus==='PASS');
 const targetStatus=!measurementComplete?'NOT_EVALUATED':results.every(x=>x.targetStatus==='PASS')&&refinement.status==='PASS'?'PASS':'FAIL';
 const output={format:a.dynamic?'circuitsim-load-step-validation':'circuitsim-discrete-validation',version:1,createdAt:new Date().toISOString(),hash,criteria:a.dynamic?{loadOhm:[1000,100,1000],onS:.06,offS:.08,transientRangeV:[4.5,5.5],steadyRangeV:[4.75,5.25],maxRecoveryS:.01,maxRefinementPeakDeltaV:.05,maxRefinementMeanDeltaV:.01,maxRefinementRecoveryDeltaS:.001}:{inputToleranceV:.01,outputRangeV:[4.75,5.25],maxPeakToPeakV:.05,maxDriftV:.01,maxRefinementMeanDeltaV:.01,maxRefinementRippleDeltaV:.02,settleS:.05,windowS:.02},originalSupplyV:candidate.originalV,blockedExternalRequests:blocked,measurementComplete,targetStatus,refinement,results,originalEquivalence:'NOT_TESTED'};
 await writeFile(path.join(a.out,'summary.json'),JSON.stringify(output,null,2)+'\n',{flag:'wx'});
 console.log('Report:',path.join(a.out,'summary.json'),targetStatus);
 if(!measurementComplete)process.exitCode=1;else if(targetStatus!=='PASS')process.exitCode=2;
}
