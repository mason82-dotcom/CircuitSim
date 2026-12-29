// SPDX-License-Identifier: GPL-2.0-or-later
// Observe the actual native draw calls and solver readings after XML roundtrip.
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=createRequire(new URL('../.engine/ts/package.json',import.meta.url))('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080',origin=new URL(base).origin;
const browser=await chromium.launch({headless:true}),context=await browser.newContext({serviceWorkers:'block'}),rows=[],blocked=[];
await context.route('**/*',r=>{const url=r.request().url();if(new URL(url).origin===origin||/^(data:|blob:|about:)/.test(url))return r.continue();blocked.push(url);return r.abort();});
const lookup='0=IDLE\n0b1=RUN\n0x2-0x7=VALUE {a*2}\n0x8=HIGH & <OK>';
const cases=[
 {id:'TextElm',name:'multiline',attrs:{x:'96 96 160 96',f:4,si:18,te:'CircuitSim\\nTest & <OK>',co:'#43a047'},lines:['CircuitSim','Test & <OK>']},
 {id:'TextElm',name:'overbar',attrs:{x:'96 96 160 96',f:6,si:26,te:'ACTIVE',co:'#2962ff'},lines:['ACTIVE']},
 {id:'BoxElm',name:'rectangle',attrs:{x:'96 96 320 240',f:0,th:2,ls:1,co:'#43a047',op:0,cr:0}},
 {id:'BoxElm',name:'rounded-filled',attrs:{x:'96 96 320 240',f:0,th:4,ls:0,co:'#2962ff',op:35,cr:16}},
 {id:'LineElm',name:'solid',attrs:{x:'96 96 320 160',f:0,th:2,ls:0,co:'#43a047',ar:0}},
 {id:'LineElm',name:'arrows',attrs:{x:'96 96 320 160',f:0,th:4,ls:4,co:'#2962ff',ar:3}},
 {id:'InstructionDisplayElm',name:'decode',attrs:{bw:4,th:2.5},lookup,hi:5,lo:.4},
 {id:'InstructionDisplayElm',name:'equality',attrs:{bw:4,th:3.3},lookup,hi:3.3,lo:.4}
];
const defaults={f:0,ls:0,th:1,op:0,cr:0,ar:0};
function expectedText(word){if(word===0)return 'IDLE';if(word===1)return 'RUN';if(word>=2&&word<=7)return 'VALUE '+word*2;if(word===8)return 'HIGH & <OK>';return String(word);}
try{
 for(const c of cases){
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{errors.push(d.message());d.dismiss().catch(()=>{});});
  try{
   await page.goto(base+'/circuitjs.html?uitest');
   await page.waitForFunction(()=>window.__app&&typeof window.CircuitJS1?.csConstructPreview==='function');
   const setup=await page.evaluate(async c=>{
    const w=window,s=w.CircuitJS1;s.setSimRunning(false);
    const p=await s.csConstructPreview(c.id),parse=x=>new DOMParser().parseFromString(x,'application/xml'),doc=parse(p.xml),e=doc.documentElement.querySelector(p.tag);
    const instruction=c.id==='InstructionDisplayElm';
    if(!e||p.posts!==(instruction?4:0))throw Error('Native graphics geometry mismatch');
    for(const [k,v] of Object.entries(c.attrs))e.setAttribute(k,String(v));
    if(instruction){
     e.textContent=c.lookup;
     const src=await s.csConstructPreview('BusLogicInputElm'),srcEl=parse(src.xml).documentElement.querySelector(src.tag),bus=p.coordinates[0];
     if(!srcEl||!bus)throw Error('Native bus preview missing');
     for(const [k,v] of Object.entries({x:[bus.x,bus.y,bus.x-64,bus.y].join(' '),bw:4,va:0,hi:c.hi,lo:c.lo}))srcEl.setAttribute(k,String(v));
     doc.documentElement.appendChild(doc.importNode(srcEl,true));
    }
    const label=(x,y,nm)=>'<ln x="'+[x,y,x+32,y].join(' ')+'" f="0" te="'+nm+'"/>';
    const parts=['<R x="640 64 640 32" f="0" wf="0" maxv="6"/>',label(640,64,'SUP'),'<r x="640 128 704 128" f="0" r="1000"/>',label(640,128,'SUP'),label(704,128,'OUT'),'<r x="640 224 704 224" f="0" r="1000"/>',label(640,224,'OUT'),label(704,224,'REF'),'<g x="960 400 960 416" f="0"/>',label(960,400,'REF')];
    await s.importCircuit(new XMLSerializer().serializeToString(doc).replace('</cir>',parts.join('')+'</cir>'),false);
    const saved=s.exportCircuit(),param=parse(saved).documentElement.querySelector(p.tag);
    if(!param)throw Error('Missing native graphics export');
    const params=Object.fromEntries([...param.attributes].map(a=>[a.name,a.value])),table=param.textContent;
    await s.importCircuit(saved,false);
    const dut=w.__app.elmList.find(x=>x.getClassName()===c.id),src=w.__app.elmList.find(x=>x.getClassName()==='BusLogicInputElm'),rs=s.getElements().filter(x=>x.getType()==='ResistorElm');
    if(!dut||rs.length!==2||(instruction&&!src))throw Error('Native graphics import mismatch');
    // Capture only canvas operations emitted by this native element's own
    // draw method. Forward every operation to the actual canvas.
    const original=dut.draw;
    w.__graphicFixture={dut,src,rs,frame:null};
    dut.draw=function(g){
     const ctx=g.context;
     if(!(ctx instanceof CanvasRenderingContext2D))return original.call(this,g);
     const events=[],methods=['fillText','stroke','fill','strokeRect','arc','moveTo','lineTo'];
     const restore=[];
     try{
      for(const name of methods){
       const own=Object.prototype.hasOwnProperty.call(ctx,name),fn=ctx[name];
       restore.push(()=>{if(own)ctx[name]=fn;else delete ctx[name];});
       ctx[name]=function(...args){
        events.push({op:name,args,fill:this.fillStyle,stroke:this.strokeStyle,width:this.lineWidth,alpha:this.globalAlpha,dash:this.getLineDash(),font:this.font});
        return fn.apply(this,args);
       };
      }
      const result=original.call(this,g);
      if(events.length)w.__graphicFixture.frame=events;
      return result;
     }finally{restore.reverse().forEach(fn=>fn());}
    };
    return {params,table,restoredText:c.id==='TextElm'?dut.text:null,posts:dut.getPostCount(),graphic:dut.isGraphicElm(),nativeType:dut.getClassName()};
   },c);
   const measurements=[],words=c.id==='InstructionDisplayElm'?Array.from({length:16},(_,i)=>i):[0];
   for(const word of words){
    await page.evaluate(({c,word})=>{
     const w=window,s=w.CircuitJS1,q=w.__graphicFixture;
     s.setSimRunning(false);q.frame=null;
     if(q.src){q.src.setEditValue(1,{value:word});w.__app.needAnalyze();}
     const state={sample:null,error:null},start=s.getTime();w.__graphicRun=state;
     s.ontimestep=()=>{
      if(s.getTime()-start<.001)return;
      try{
       const d=q.dut;
       state.sample={out:s.getNodeVoltage('OUT'),ref:s.getNodeVoltage('REF'),sup:s.getNodeVoltage('SUP'),currents:q.rs.map(x=>x.getCurrent()),posts:d.getPostCount(),text:q.src?d.getDisplayText():null,word:q.src?d.readInputValue():null,bits:q.src?Array.from({length:4},(_,i)=>d.nodes[i].v):[],busCurrents:q.src?Array.from({length:4},(_,i)=>q.src.getCurrentIntoNode(i)):[]};
      }catch(e){state.error=String(e.message??e);}
     };s.setSimRunning(true);w.__app.repaint();
    },{c,word});
    await page.waitForFunction(()=>window.__graphicRun?.error||window.__graphicRun?.sample&&window.__graphicFixture?.frame?.length,null,{timeout:30000});
    // Let a frame render the settled bus value, not the pre-analysis value.
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const v=await page.evaluate(()=>{const w=window,s=w.CircuitJS1;s.setSimRunning(false);s.ontimestep=null;return {...w.__graphicRun,events:w.__graphicFixture.frame};});
    if(v.error||!v.sample||!v.events)throw Error('Native graphics sample missing: '+v.error);
    const near=(a,b,t)=>Number.isFinite(a)&&Math.abs(a-b)<=t,z=v.sample,ev=v.events,find=op=>ev.filter(x=>x.op===op),texts=find('fillText');
    const noLoading=near(z.sup,6,1e-8)&&near(z.out,3,1e-8)&&near(z.ref,0,1e-8)&&z.currents.every(i=>near(i,.003,1e-8));
    let render=false;
    if(c.id==='TextElm'){
     render=c.lines.every(line=>texts.some(x=>x.args[0]===line&&x.font.includes(c.attrs.si+'px')&&String(x.fill).toLowerCase()===c.attrs.co))&&find('stroke').length===((c.attrs.f&2)?c.lines.length:0);
    }else if(c.id==='BoxElm'){
     render=!!ev.find(x=>['stroke','strokeRect'].includes(x.op)&&x.width===c.attrs.th&&String(x.stroke).toLowerCase()===c.attrs.co)&&(c.attrs.cr?find('arc').length===8&&find('fill').some(x=>near(x.alpha,.35,1e-8)):find('strokeRect').length===1&&find('fill').length===0&&find('strokeRect')[0].dash.length===2);
    }else if(c.id==='LineElm'){
     render=find('stroke').some(x=>x.width===c.attrs.th&&String(x.stroke).toLowerCase()===c.attrs.co&&x.dash.length===(c.attrs.ls===4?4:0))&&find('fill').length===(c.attrs.ar===3?2:0);
    }else{
     const decoded=c.hi>c.attrs.th?word:0,t=expectedText(decoded);
     render=z.word===decoded&&z.text===t&&texts.some(x=>x.args[0]===t)&&z.bits.every((x,i)=>near(x,(word>>i)&1?c.hi:c.lo,1e-8))&&z.busCurrents.every(x=>near(x,0,1e-8));
    }
    measurements.push({word,pass:noLoading&&render,sample:z,events:ev});
   }
   // CircuitJS deliberately escapes string attributes before XMLSerializer does
   // its own escaping. Verify that native representation and the decoded text
   // independently; do not compare a DOM attribute directly with plain text.
   const encodeText=v=>String(v).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/'/g,'&apos;').replace(/</g,'&lt;');
   const params=Object.entries(c.attrs).every(([k,v])=>k==='x'?String(setup.params.x??'').split(' ').slice(0,2).join(' ')===v.split(' ').slice(0,2).join(' '):String(setup.params[k]??(k==='ls'&&c.id==='BoxElm'?1:(k==='th'&&c.id==='InstructionDisplayElm'?2.5:defaults[k]??'')))===(k==='te'?encodeText(v):String(v)));
   const checks={errors:errors.length===0,params,textRoundtrip:c.id!=='TextElm'||setup.restoredText===c.attrs.te,table:c.lookup===undefined||setup.table===c.lookup,geometry:setup.posts===(c.lookup===undefined?0:4)&&setup.graphic===(c.lookup===undefined),coverage:measurements.length===words.length,render:measurements.every(x=>x.pass)};
   rows.push({id:c.id,name:c.name,checks,evidence:{setup,measurements},pass:Object.values(checks).every(Boolean)});
  }catch(e){rows.push({id:c.id,name:c.name,pass:false,error:String(e.message??e),errors});}finally{await page.close();}
  console.log(JSON.stringify({id:c.id,name:c.name,pass:rows.at(-1).pass,checks:rows.at(-1).checks,error:rows.at(-1).error}));
 }
}finally{
 const pass=rows.length===cases.length&&rows.every(r=>r.pass)&&blocked.length===0;
 await mkdir('test-results',{recursive:true});await writeFile('test-results/native-graphic-instruction.json',JSON.stringify({pass,rows,blocked},null,2));await browser.close();
 if(!pass)process.exitCode=1;
}
