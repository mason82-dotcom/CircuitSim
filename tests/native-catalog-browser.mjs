// SPDX-License-Identifier: GPL-2.0-or-later
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {catalogCoverage} from '../web/native-catalog.mjs';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),blocked=[],errors=[];
const evidence={pass:false,checks:{},placement:[]};
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
try{
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{errors.push(d.message());d.dismiss().catch(()=>{});});
 await page.goto(base+'/');await page.waitForFunction(()=>!document.querySelector('#run')?.disabled&&typeof document.querySelector('#frame')?.contentWindow?.CircuitJS1?.csCatalog==='function');
 const source=await readFile('.engine/ts/registerElements.ts','utf8');
 const expected=[...new Set([...source.matchAll(/(?:registerClass|register)\("([A-Za-z0-9_]+)"/g),...source.matchAll(/registerLazy\(\{\s*name:\s*"([A-Za-z0-9_]+)"/g)].map(m=>m[1]))].sort();
 const read=()=>page.locator('#frame').evaluate(f=>{const s=f.contentWindow.CircuitJS1;return {catalog:s.csCatalog(),models:s.csModels(),circuit:s.exportCircuit()};});
 const before=await read(),coverage=catalogCoverage(before.catalog);evidence.coverage=coverage;evidence.modelGroups=before.models.map(g=>({tag:g.tag,count:g.models.length,models:g.models}));
 const {auditVspNativeMappings}=await import('../web/vsp-analysis.mjs');
 evidence.vspMapping=auditVspNativeMappings(before.catalog);
 evidence.checks.vspTargets=evidence.vspMapping.missing.length===0&&evidence.vspMapping.electricalEquivalenceVerified===0;
 console.log(JSON.stringify({vspSourceTypes:evidence.vspMapping.sourceTypes,registeredCandidates:evidence.vspMapping.registeredCandidates,unresolved:evidence.vspMapping.unresolved,metadata:evidence.vspMapping.metadata,missing:evidence.vspMapping.missing}));
 evidence.checks.registry=JSON.stringify([...before.catalog.registered].sort())===JSON.stringify(expected);
 evidence.checks.menu=coverage.placeable===150&&coverage.missing.length===0;
 evidence.checks.selectionTool=before.catalog.tools.some(t=>t.id==='SelectPosts')&&!before.catalog.components.some(c=>c.id==='SelectPosts');
 evidence.checks.models=['ccm','dm','tm','mm','rlm','clm','plm'].every(t=>before.models.some(g=>g.tag===t))&&['dm','tm','mm','rlm'].every(t=>before.models.some(g=>g.tag===t&&g.models.length>0));
 const classes=await page.locator('#frame').evaluate(f=>f.contentWindow.CircuitJS1.csAuditComponents());
 evidence.checks.lazy=classes.length===expected.length&&classes.every(x=>x.loaded);evidence.classes=classes;
 // Exercise original placement command for each menu entry, including
 // built-in subcircuit aliases, without drawing or replacing a circuit.
 for(const row of before.catalog.components){
  try{const pass=await page.locator('#frame').evaluate((f,id)=>f.contentWindow.CircuitJS1.csPrepareComponent(id),row.id);evidence.placement.push({id:row.id,pass});}
  catch(e){evidence.placement.push({id:row.id,pass:false,error:String(e.message??e)});}
 }
 evidence.checks.placement=evidence.placement.every(x=>x.pass)&&evidence.placement.length===coverage.placeable;
 console.log(JSON.stringify({coverage,models:evidence.modelGroups.map(({tag,count})=>({tag,count})),checks:evidence.checks,failed:evidence.placement.filter(x=>!x.pass)},null,2));
 await page.locator('#native-catalog-jump').click();await page.locator('#native-catalog-refresh').click();
 evidence.checks.ui=await page.locator('#native-component-list option').count()===coverage.placeable;
 await page.locator('#native-component-query').fill('resistor');
 evidence.checks.search=await page.locator('#native-component-list option').count()>0;
 evidence.checks.germanCategory=before.catalog.components.find(c=>c.id==='ResistorElm')?.categoryLabel==='Grundbauteile';
 evidence.checks.germanLabel=before.catalog.components.find(c=>c.id==='ResistorElm')?.label.includes('Widerstand')===true;
 evidence.checks.germanSearch=await page.locator('#native-component-query').fill('Widerstand').then(()=>page.locator('#native-component-list option').count()).then(n=>n>0);
 evidence.checks.germanDocument=await page.locator('#frame').evaluate(f=>f.contentDocument.documentElement.lang)==='de';
 const lib=await page.locator('#frame').evaluate(f=>f.contentWindow.CircuitJS1.csExportUserModels());
 evidence.checks.export=/<cir\b[^>]*\blib="1"/.test(lib);
 const after=await read();evidence.checks.circuitUnchanged=before.circuit===after.circuit;
 // Add one synthetic native model through the wrapper's library-only path.
 const testName='CircuitSimCatalogAuditNPN';
 const synthetic='<cir lib="1"><tm nm="'+testName+'" f="0" is="1e-14" bf="123"/></cir>';
 await page.locator('#native-model-text').fill(synthetic);
 await page.locator('#native-model-import').click();
 await page.waitForFunction(n=>document.querySelector('#frame').contentWindow.CircuitJS1.csModels().some(g=>g.tag==='tm'&&g.models.some(m=>m.name===n&&m.user)),testName);
 const imported=await read();
 const exported=await page.locator('#frame').evaluate(f=>f.contentWindow.CircuitJS1.csExportUserModels());
 evidence.checks.libraryImport=imported.models.some(g=>g.tag==='tm'&&g.models.some(m=>m.name===testName))&&exported.includes(testName);
 evidence.checks.libraryRetainsCircuit=after.circuit===imported.circuit;
 const invalid=await page.evaluate(async()=>{const {validateNativeLibrary}=await import('./native-catalog.mjs');try{validateNativeLibrary('<cir lib="1"><r x="0 0 64 0" r="1000"/></cir>');return false;}catch{return true;}});
 evidence.checks.rejectNonLibrary=invalid;
 evidence.checks.noExternal=blocked.length===0;evidence.checks.noErrors=errors.length===0;
 evidence.pass=Object.values(evidence.checks).every(Boolean);
 console.log(JSON.stringify({coverage,models:evidence.modelGroups.map(({tag,count})=>({tag,count})),checks:evidence.checks,failed:evidence.placement.filter(x=>!x.pass)},null,2));
 assert.ok(evidence.pass,'Native inventory/placement acceptance failed');
}catch(e){console.error(e);evidence.error=String(e.message??e);process.exitCode=1;}
finally{evidence.errors=errors;evidence.blocked=blocked;await mkdir('test-results',{recursive:true});await writeFile('test-results/native-catalog.json',JSON.stringify(evidence,null,2));await browser.close();}
