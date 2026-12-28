// SPDX-License-Identifier: GPL-2.0-or-later
import {readdir,readFile,mkdir,copyFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {constants} from 'node:fs';
import {shards,validateShardReports} from './browser-acceptance-plan.mjs';
const input=resolve(process.argv[2]??'acceptance-shards'),output=resolve(process.argv[3]??'test-results');
await mkdir(output,{recursive:true});
const reports={},collectionErrors=[];
async function copy(src,dst){
 for(const e of await readdir(src,{withFileTypes:true})){
  const a=join(src,e.name),b=join(dst,e.name);
  if(e.isDirectory()){await mkdir(b,{recursive:true});await copy(a,b);}
  else if(e.isFile()){
   try{await copyFile(a,b,constants.COPYFILE_EXCL);}
   catch(err){collectionErrors.push('Cannot collect '+e.name+': '+String(err.code??err.message));}
  }else collectionErrors.push('Unsupported artifact entry '+e.name);
 }
}
for(const name of Object.keys(shards)){
 const dir=join(input,'CircuitSim-acceptance-'+name);
 try{reports[name]=JSON.parse(await readFile(join(dir,'shard-status-'+name+'.json'),'utf8'));}
 catch(e){collectionErrors.push(name+': '+String(e.code??e.message));}
 try{await copy(dir,output);}catch(e){collectionErrors.push(name+': '+String(e.code??e.message));}
}
const result=validateShardReports(reports);
result.collectionErrors=collectionErrors;
result.pass=result.pass&&collectionErrors.length===0;
await writeFile(join(output,'browser-acceptance.json'),JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify({pass:result.pass,expected:result.expected,observed:result.observed,passed:result.passed,errors:result.errors,collectionErrors}));
if(!result.pass)process.exitCode=1;
