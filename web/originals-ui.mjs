// SPDX-License-Identifier: GPL-2.0-or-later
import {MAX_ORIGINAL,makeOriginal,addOriginal,listOriginals,removeOriginal,decodeBase64,encodeBase64,safeFilename} from './originals.mjs';
import {inspectOriginal} from './original-inspect.mjs';
import {decodeVsp,convertDecoded} from './vsp.mjs';
import {convertRegulator} from './vsp-regulator.mjs';
import {convertPWM} from './vsp-pwm.mjs';
import {convertProject,conversionReport} from './vsp-convert.mjs';
export function setupOriginals({nativeHost,nativeRequest,report,download,replaceCircuit,configureScope}){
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
    const analysis=document.createElement('details');const summary=document.createElement('summary');summary.textContent='Dateianalyse';analysis.append(summary);
    const output=document.createElement('pre');output.style.whiteSpace='pre-wrap';output.style.overflowWrap='anywhere';output.style.fontSize='12px';analysis.append(output);
    analysis.ontoggle=()=>{if(!analysis.open||output.textContent)return;try{
      const data=inspectOriginal(x.data);
      if(data.kind==='vsp'){
        output.textContent='VSP · Schema '+data.version+' · Serialisierung '+data.serialization+'\nNutzdaten: '+data.payloadBytes+' Bytes\n'+(data.supported?'AES-CBC/GZIP/JSON-Format aus einem Originalexport nachgewiesen. Autorisierter Schlüssel erforderlich.':'Schema nicht unterstützt');
        if(data.supported){
          const key=document.createElement('input');key.type='password';key.placeholder='32-Byte-Schlüssel (64 Hexzeichen)';key.autocomplete='off';key.setAttribute('aria-label','Autorisierter VSP-Schlüssel');
          const decode=document.createElement('button');decode.textContent='Lokal entschlüsseln';decode.onclick=async()=>{const value=key.value;key.value='';decode.disabled=true;try{const bytes=await decodeVsp(x.data,value);const entry=await makeOriginal(x.name+'.json',bytes,x.source);await addOriginal(entry);await refresh();status('VSP-JSON archiviert');}catch(e){report(e);}finally{decode.disabled=false;}};
          analysis.append(key,decode);
        }
      }else if(data.kind==='voltsim-json'){
        const a=data.analysis;
        output.textContent=['VoltSim-Projekt: '+data.name,'Elementdatensätze: '+data.records,'Leitungen: '+a.wires.length+' · geroutet: '+a.routedWires+' · Segmente: '+a.segmentCount,'Geometrische Gruppen: '+a.candidateNets.length,'Benannte Netzkandidaten: '+a.namedGroups.length,...a.namedGroups.map(n=>n.name+' · '+n.instances.length+' Instanzen / '+n.geometryGroupCount+' geometrische Gruppen'),'Scope-Zuordnungen: '+a.scope.length,'','Bauteiltypen:',...Object.entries(a.counts).map(([k,v])=>k+' × '+v),'','Modellzuordnung (Kandidaten):',...a.records.filter((r,i,all)=>all.findIndex(x=>x.name===r.name)===i).map(r=>r.name+' → '+(r.engine||'—')+' · '+r.status),'',...a.warnings].join('\n');
        const saveAnalysis=document.createElement('button');saveAnalysis.textContent='Analyse exportieren';saveAnalysis.className='original-analysis-export';
        saveAnalysis.onclick=()=>download('vsp-analyse.json',JSON.stringify(a,null,2),'text/plain');analysis.append(saveAnalysis);
        const direct=document.createElement('button');direct.className='original-direct';direct.textContent='Konvertieren und im Editor öffnen (experimentell)';
        direct.onclick=async()=>{direct.disabled=true;try{
          const c=convertProject(x.data);
          output.textContent='Adapter: '+c.adapter+'\nScope-Zuordnungen: '+c.scope.filter(s=>s.status==='target-identified').length+' von '+c.scope.length+' Zielreferenzen erkannt\n'+c.scope.map(s=>'CH '+String(s.channelId)+' · '+(s.sourceLabel||s.sourceType||'unbekannt')+' · '+(s.quantity==='voltage'?'Spannung [V]':s.quantity==='current'?'Strom [A]':'Code '+String(s.property)+' unbekannt')+' · '+s.status).join('\n')+'\n'+c.warnings.join('\n');
          if(!confirm('Experimentelle Konvertierung mit Modellannahmen. Aktuelle Schaltung ersetzen?'))return;
          await replaceCircuit(c.circuit);
          try{const p=configureScope(c);output.textContent+='\nScope: '+p.channels.length+' zugeordnet, '+p.skipped.length+' offen\n'+p.skipped.map(s=>'CH '+s.channelId+': '+s.reason).join('\n');}
          catch(e){output.textContent+='\nScope-Zuordnung fehlgeschlagen: '+e.message;}
          status('VSP-Prüfkandidat geladen');
        }catch(e){status('VSP-Konvertierung abgelehnt');report(e);}finally{direct.disabled=false;}};
        const audit=document.createElement('button');audit.className='original-conversion-report';audit.textContent='Konvertierungsbericht exportieren';
        audit.onclick=()=>{try{download('vsp-konvertierung.json',JSON.stringify(conversionReport(convertProject(x.data),x.hash),null,2),'text/plain');}catch(e){report(e);}};
        analysis.append(direct,audit);
        const convert=document.createElement('button');convert.className='original-convert';convert.textContent='CircuitJS-Datei erzeugen';
        convert.onclick=()=>{try{const c=convertDecoded(x.data);output.textContent='Konvertiert: '+c.converted+' elektrische Elemente, '+c.groundCount+' Massebezüge\n'+c.warnings.join('\n');download('voltsim-konvertiert.txt',c.circuit,'text/plain');}catch(e){output.textContent='Konvertierung abgelehnt: '+e.message;report(e);}};
        analysis.append(convert);
        if(a.counts.IC555&&a.counts.MosfetN&&a.counts.DCMotor){
          const pwm=document.createElement('button');pwm.className='original-pwm';pwm.textContent='555-PWM-Motor (experimentell) exportieren';
          pwm.onclick=()=>{try{const result=convertPWM(x.data);output.textContent='PWM-Kandidat: '+result.netCount+' Knoten · '+result.wireSegments+' Originalsegmente\n'+result.warnings.join('\n');if(confirm('Experimentelle Pin-/Modellzuordnung verstanden? Schaltung vor Verwendung prüfen.'))download('voltsim-pwm-kandidat.txt',result.circuit,'text/plain');}catch(e){output.textContent='PWM-Konvertierung abgelehnt: '+e.message;report(e);}};
          analysis.append(pwm);
        }
        if(a.counts.Opamp&&a.counts.NTransistor&&a.counts.ZenerDiode){
          const reg=document.createElement('button');reg.className='original-regulator';reg.textContent='OPV-Regler (experimentell) exportieren';
          reg.onclick=()=>{try{const result=convertRegulator(x.data);output.textContent='Regler-Kandidat: '+result.netCount+' Knoten · '+result.elementCount+' Elemente\n'+result.warnings.join('\n');if(confirm('Experimentelle Pin-/Modellzuordnung verstanden? Schaltung vor Verwendung prüfen.'))download('voltsim-regler-kandidat.txt',result.circuit,'text/plain');}catch(e){output.textContent='Regler-Konvertierung abgelehnt: '+e.message;report(e);}};
          analysis.append(reg);
        }
      }else if(data.kind==='kicad'){
        const lines=['KiCad-Version: '+(data.version||'unbekannt'),'Generator: '+(data.generator||'unbekannt'),'Symbole: '+data.symbols.length,'Leitungen: '+data.wires.length,'Knoten: '+data.junctions.length,'Labels: '+data.labels.length,'','Bauteile (max. 100 angezeigt):',...data.symbols.slice(0,100).map(s=>[s.reference,s.value,s.libId].filter(Boolean).join(' · ')),'',...data.warnings];
        output.textContent=lines.join('\n');
      }else if(data.kind==='json')output.textContent='JSON-Wurzel: '+data.root+'\n'+(data.root==='array'?'Einträge: '+data.length:'Felder: '+data.keys.join(', '))+'\nKeine Formatzuordnung oder Ausführung.';
      else output.textContent='Dateikopf (Hex): '+data.header+'\nFormat nicht für Simulation freigegeben.';
    }catch(e){output.textContent='Analyse fehlgeschlagen: '+e.message;}};
    row.append(save,del);article.append(title,meta,hash,origin,note,analysis,row);return article;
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
