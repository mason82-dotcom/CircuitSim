// SPDX-License-Identifier: GPL-2.0-or-later
import {MAX_ORIGINAL,makeOriginal,addOriginal,listOriginals,removeOriginal,decodeBase64,encodeBase64,safeFilename} from './originals.mjs';
export function setupOriginals({nativeHost,nativeRequest,report}){
 const $=id=>document.getElementById(id);
 let files=[],busy=false;
 function status(s){$('original-status').textContent=s;}
 function render(){
  const q=$('original-query').value.toLocaleLowerCase('de');
  const filtered=files.filter(x=>[x.name,x.source,x.format,x.hash].join(' ').toLocaleLowerCase('de').includes(q));
  $('original-count').textContent=filtered.length+' von '+files.length+' Originaldateien (Herkunft nicht automatisch verifiziert)';
  $('original-list').replaceChildren(...filtered.map(x=>{
    const article=document.createElement('article');article.className='gallery-card';
    const title=document.createElement('strong');title.textContent=x.name;
    const meta=document.createElement('small');meta.textContent=x.format+' · '+x.size+' Bytes · '+x.added;
    const hash=document.createElement('small');hash.textContent='SHA-256: '+x.hash;
    const origin=document.createElement('small');origin.textContent=x.source?'Quellangabe: '+x.source:'Keine Quellangabe';
    const note=document.createElement('small');note.textContent='Originalbytes archiviert; Konvertierung und elektrische Kompatibilität nicht geprüft.';
    const row=document.createElement('div');row.className='toolrow';
    const save=document.createElement('button');save.className='original-export';save.textContent='Original exportieren';save.onclick=()=>{
      try{
       if(nativeHost){nativeRequest({action:'exportOriginal',name:safeFilename(x.name),data:encodeBase64(new Uint8Array(x.data))},'originalExport');return;}
       const url=URL.createObjectURL(new Blob([x.data],{type:'application/octet-stream'}));const a=document.createElement('a');a.href=url;a.download=safeFilename(x.name);a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
      }catch(e){report(e);}
    };
    const del=document.createElement('button');del.textContent='Löschen';del.onclick=async()=>{if(!confirm('Diese archivierte Datei löschen?'))return;try{await removeOriginal(x.hash);await refresh();status('Originaldatei gelöscht');}catch(e){report(e);}};
    row.append(save,del);article.append(title,meta,hash,origin,note,row);return article;
  }));
 }
 async function refresh(){files=(await listOriginals()).sort((a,b)=>a.name.localeCompare(b.name));render();}
 async function add(name,bytes){
   if(busy)throw Error('Archivierung läuft bereits');
   busy=true;$('original-import').disabled=true;
   try{const entry=await makeOriginal(name,bytes,$('original-source').value);await addOriginal(entry);await refresh();status('Originaldatei archiviert');}
   catch(e){status('Archivierung fehlgeschlagen');throw e;}
   finally{busy=false;$('original-import').disabled=false;}
 }
 $('original-query').oninput=render;
 $('original-import').onclick=()=>{if(nativeHost)nativeRequest({action:'importOriginal'},'original');else $('original-file').click();};
 $('original-file').onchange=async()=>{const f=$('original-file').files[0];$('original-file').value='';if(!f)return;try{if(f.size>MAX_ORIGINAL)throw Error('Datei größer als 2 MiB');await add(f.name,new Uint8Array(await f.arrayBuffer()));}catch(e){status('Archivierung fehlgeschlagen');report(e);}};
 refresh().then(()=>status('Originalarchiv bereit')).catch(e=>{status('Originalarchiv nicht verfügbar');report(e);});
 return {acceptNative:async payload=>{const data=JSON.parse(payload);await add(data.name,decodeBase64(data.base64));}};
}
