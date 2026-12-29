// SPDX-License-Identifier: GPL-2.0-or-later
// Private local model preflight: does not fetch, execute or publish vendor data.
import {createHash} from 'node:crypto';
import {readFile,stat} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {parseSpiceModel} from '../web/transistor-library.mjs';
import {parseSubcircuit} from '../web/transistor-subckt.mjs';
const need=(v,msg)=>{if(!v)throw Error(msg);};
export function auditModelBytes(bytes,{manufacturer='',part='',source='',revision='',aspectRatio=1}={}){
 need(bytes instanceof Uint8Array&&bytes.length>0&&bytes.length<=256000,'Modell-Dateigröße ungültig');
 need([manufacturer,part,source,revision].every(x=>typeof x==='string'&&x.length<=1000),'Metadaten ungültig');
 if(source)need(new URL(source).protocol==='https:','Quell-URL muss HTTPS sein');
 const report={format:'circuitsim-transistor-source-audit',version:1,sha256:createHash('sha256').update(bytes).digest('hex'),size:bytes.length,manufacturer,part,source,revision,provenanceVerified:false,redistributionVerified:false,electricalVerified:false,aspectRatio};
 let text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{return {...report,status:'REJECTED',reason:'INVALID_UTF8'};}
 if(text.includes('\0'))return {...report,status:'REJECTED',reason:'BINARY_DATA'};
 const statements=text.split(/\r?\n/).map(x=>x.trim()).filter(x=>x&&!x.startsWith('*'));
 const cards=statements.filter(x=>/^\.model\b/i.test(x)).length,subcircuits=statements.filter(x=>/^\.subckt\b/i.test(x)).length;
 const summary={...report,cards,subcircuits};
 if(subcircuits){try{const sub=parseSubcircuit(text);return {...summary,status:'SUBCKT_CANDIDATE',modelName:sub.name,externalPins:sub.pins,elementCount:sub.elements.length,modelCount:sub.models.length,pinMappingVerified:false};}catch(e){return {...summary,status:'REJECTED',reason:String(e.message??e).slice(0,200)};}}
 if(cards!==1)return {...summary,status:'REJECTED',reason:'EXACTLY_ONE_MODEL_REQUIRED'};
 try{
  const m=parseSpiceModel(text,{aspectRatio});
  return {...summary,status:'CONVERSION_CANDIDATE',modelName:m.name,family:m.id,parameterCount:Object.keys(m.parameters).length,notes:m.notes};
 }catch(e){return {...summary,status:'REJECTED',reason:String(e.message??e).slice(0,200)};}
}
async function main(){
 const [path,...args]=process.argv.slice(2);
 need(path,'Usage: node scripts/audit-transistor-model.mjs PATH [--manufacturer NAME --part PART --source HTTPS_URL --revision REV --aspectRatio N]');
 const options={};const allowed=new Set(['manufacturer','part','source','revision','aspectRatio']);
 need(args.length%2===0,'Option ohne Wert');
 for(let i=0;i<args.length;i+=2){const k=args[i].slice(2);need(args[i].startsWith('--')&&allowed.has(k)&&!Object.hasOwn(options,k),'Unbekannte oder doppelte Option');options[k]=k==='aspectRatio'?Number(args[i+1]):args[i+1];}
 const st=await stat(path);need(st.isFile()&&st.size>0&&st.size<=256000,'Nur lokale Dateien bis 256 kB');
 const report=auditModelBytes(await readFile(path),options);
 console.log(JSON.stringify(report,null,2));if(!['CONVERSION_CANDIDATE','SUBCKT_CANDIDATE'].includes(report.status))process.exitCode=2;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)main().catch(e=>{console.error(e.message);process.exitCode=1;});
