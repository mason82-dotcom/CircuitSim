// SPDX-License-Identifier: GPL-2.0-or-later
import {spawnSync} from 'node:child_process';
import {mkdir,writeFile,rename} from 'node:fs/promises';
import {shards} from './browser-acceptance-plan.mjs';
const shard=process.argv[2];
if(!Object.hasOwn(shards,shard))throw Error('Unknown browser acceptance shard');
const results=[],file='test-results/shard-status-'+shard+'.json';
await mkdir('test-results',{recursive:true});
async function save(){
 await writeFile(file+'.tmp',JSON.stringify({shard,expected:shards[shard].length,results},null,2)+'\n');
 await rename(file+'.tmp',file);
}
await save();
for(const suite of shards[shard]){
 console.log('=== '+suite+' ===');
 const r=spawnSync('timeout',['--kill-after=10s','600s',process.execPath,suite],{stdio:'inherit'});
 const row={suite,status:r.status??null,signal:r.signal??null,error:r.error?String(r.error.message??r.error):null};
 results.push(row);await save();
 console.log((row.status===0&&!row.error&&!row.signal?'PASS ':'FAIL ')+suite);
}
if(results.some(r=>r.status!==0||r.signal!==null||r.error!==null))process.exitCode=1;
