// SPDX-License-Identifier: GPL-2.0-or-later
// Phone width inside the engine frame: toolbar scrolls, panel handle clears it, docked scopes get room and a label band.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir,writeFile} from 'node:fs/promises';
const require=createRequire(new URL('../.engine/ts/package.json',import.meta.url));
const {chromium}=require('playwright');
const base=process.env.CIRCUITSIM_URL||'http://127.0.0.1:8080';
const b=await chromium.launch({headless:true}),errors=[],done=[],evidence={};let pass=false;
const ok=name=>{done.push(name);console.log('PASS',name);};
// Diode clipper with two docked scopes, as on the phone that showed the problem.
const clipper=`<cir f="1" ts="0.000005" ic="10.2" cb="50" pb="50" vr="5" mts="5e-11">
  <v x="96 320 96 160" f="0" wf="1" fr="40" maxv="5"/>
  <r x="96 160 240 160" f="0" r="110"/>
  <d x="192 224 192 320" f="2" model="default"/>
  <d x="288 320 288 224" f="2" model="default"/>
  <w x="240 160 240 224" f="0"/>
  <w x="192 224 240 224" f="0"/>
  <w x="240 224 288 224" f="0"/>
  <w x="96 320 192 320" f="0"/>
  <w x="192 320 288 320" f="0"/>
  <O x="240 160 336 160" f="0"/>
  <o en="0" sp="64" f="x3" p="0"><p v="0"/></o>
  <o en="9" sp="64" f="x3" p="1"><p v="0"/></o>
</cir>
`;
try{
 const ctx=await b.newContext({viewport:{width:450,height:900},deviceScaleFactor:2,hasTouch:true,isMobile:true});
 const p=await ctx.newPage();
 p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());
 const ready=()=>p.waitForFunction(()=>!document.querySelector('#run').disabled&&document.querySelector('#frame').contentWindow.CircuitJS1.getElements().length>0);
 await p.goto(base+'/');await ready();
 const frame=p.frame({url:/circuitjs\.html/});
 const el=await p.locator('#frame').boundingBox();
 const cdp=await ctx.newCDPSession(p);
 const touch=async(type,x,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:el.x+x,y:el.y+y}]});
 const swipe=async(x0,y0,x1,y1)=>{await touch('touchStart',x0,y0);for(let i=1;i<=8;i++){await touch('touchMove',x0+(x1-x0)*i/8,y0+(y1-y0)*i/8);await p.waitForTimeout(16);}await touch('touchEnd');await p.waitForTimeout(150);};
 const bar=()=>frame.evaluate(()=>{const t=document.querySelector('.mainToolbar'),r=t.getBoundingClientRect(),h=document.querySelector('.triggerLabel').getBoundingClientRect();
  const kids=[...t.children].filter(k=>k.getBoundingClientRect().width>0),last=kids.filter(k=>k.title).at(-1).getBoundingClientRect();
  return {width:innerWidth,client:t.clientWidth,scroll:t.scrollWidth,left:t.scrollLeft,top:r.top,bottom:r.bottom,handleTop:h.top,handleLeft:h.left,lastRight:last.right,buttons:kids.length};});
 const count=()=>frame.evaluate(()=>CircuitJS1.getElements().length);

 const before=await bar();evidence.toolbar=before;
 assert.ok(before.scroll>before.client,'the toolbar needs more room than the phone has');
 assert.ok(before.lastRight>before.width,'last button starts outside the screen');
 assert.ok(before.handleTop>=before.bottom,`handle ${before.handleTop} must sit below the toolbar ${before.bottom}`);
 ok('side panel handle no longer covers the toolbar');

 const elements=await count(),y=(before.top+before.bottom)/2;
 const floating=()=>frame.evaluate(()=>[...document.body.children].filter(e=>{const r=e.getBoundingClientRect(),c=getComputedStyle(e);return c.position==='absolute'&&c.display!=='none'&&r.width>0&&r.height>0&&!e.classList.contains('layoutPanel');}).length);
 const stuck=()=>frame.evaluate(()=>[...document.querySelectorAll('.mainToolbar *')].filter(e=>e.style.color==='rgb(0, 123, 255)').length);
 const calm=[await floating(),await stuck()];
 await swipe(380,y,60,y+3);
 const mid=await bar();
 // a swipe that starts on a button set must not leave its variant popup or highlight behind
 await swipe(300,y,200,y+2);await swipe(250,y,150,y+2);await swipe(350,y,250,y-2);
 evidence.afterSwipes=[await floating(),await stuck()];
 assert.deepEqual(evidence.afterSwipes,calm,'no popup or highlight left after scrolling');
 assert.ok(mid.left>250,`swipe scrolls the toolbar, got ${mid.left}`);
 assert.equal(await count(),elements,'scrolling must not place a component');
 for(let i=0;i<5&&(await bar()).left<(await bar()).scroll-(await bar()).client-1;i++)await swipe(380,y,60,y-3);
 const end=await bar();evidence.scrolled=end;
 assert.ok(end.lastRight<=end.width+1&&end.lastRight>40,`last button reachable, right edge ${end.lastRight}`);
 assert.equal(end.scroll,before.scroll,'bar keeps its length while scrolling');
 assert.equal(await count(),elements);
 await swipe(60,y,380,y+2);await swipe(60,y,380,y);await swipe(60,y,380,y);await swipe(60,y,380,y);
 assert.equal((await bar()).left,0,'swiping back returns to the start');
 ok('sideways swipe scrolls the toolbar to the last button and back without placing anything');

 // Pulling a component button down onto the canvas still creates it (resistor is on the first screen).
 const res=await frame.evaluate(()=>{const k=[...document.querySelector('.mainToolbar').children].find(k=>/Widerstand|Resistor/.test(k.title));if(!k)return null;const r=k.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2,visible:r.right<=innerWidth};});
 evidence.resistor=res;
 if(res&&!res.visible){await swipe(380,y,380-(res.x-200),y);}
 const res2=await frame.evaluate(()=>{const r=[...document.querySelector('.mainToolbar').children].find(k=>/Widerstand|Resistor/.test(k.title)).getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};});
 await swipe(res2.x,res2.y,res2.x+4,res2.y+330);
 evidence.afterDrag=await count();
 assert.equal(evidence.afterDrag,elements+1,'vertical drag from the toolbar places one component');
 ok('pulling a button down onto the canvas still places the component');

 await p.locator('#file').setInputFiles({name:'clipper.xml',mimeType:'text/xml',buffer:Buffer.from(clipper)});await ready();
 await p.waitForFunction(()=>document.querySelector('#frame').contentWindow.CircuitJS1.csScopeLayout().scopes.filter(s=>s.width>20).length===2);
 const lay=await frame.evaluate(()=>CircuitJS1.csScopeLayout());evidence.scopes=lay;
 assert.equal(lay.canvasWidth,450);
 for(const s of lay.scopes)assert.ok(s.width>=140,`scope ${s.width} px wide, expected at least 140`);
 const right=Math.max(...lay.scopes.map(s=>s.x+s.width));
 assert.ok(lay.canvasWidth-right-20>=110,`info text keeps ${lay.canvasWidth-right-20} px`);
 ok('two docked scopes are at least 140 px wide and leave room for the info text');
 // Labels sit in their own band above the plot; no trace runs under them.
 await p.locator('#run').click();
 await p.waitForFunction(()=>document.querySelector('#frame').contentWindow.CircuitJS1.getTime()>0.06);
 const band=await frame.evaluate(()=>{const l=CircuitJS1.csScopeLayout(),cv=document.querySelector('.canvasWrapper canvas'),k=cv.width/cv.getBoundingClientRect().width,g=cv.getContext('2d');
  const green=(x,y,w,h)=>{const d=g.getImageData(Math.round(x*k),Math.round(y*k),Math.round(w*k),Math.round(h*k)).data;let n=0;for(let i=0;i<d.length;i+=4)if(d[i+1]>180&&d[i]<110&&d[i+2]<110)n++;return n;};
  const lit=(x,y,w,h)=>{const d=g.getImageData(Math.round(x*k),Math.round(y*k),Math.round(w*k),Math.round(h*k)).data;let n=0;for(let i=0;i<d.length;i+=4)if(d[i]>200&&d[i+1]>200&&d[i+2]>200)n++;return n;};
  return {canvasHeight:cv.getBoundingClientRect().height,scopes:l.scopes.map(s=>({...s,traceInBand:green(s.x,s.y-s.header,s.width,s.header),traceInPlot:green(s.x,s.y,s.width,s.height),textInBand:lit(s.x,s.y-s.header,s.width,s.header)}))};});
 evidence.band=band;
 for(const s of band.scopes){
  assert.equal(s.lines,2,'maximum and name');assert.equal(s.header,33);
  assert.equal(s.y+s.height,band.canvasHeight,'plot ends at the bottom edge');
  assert.ok(s.height>=100,`plot keeps ${s.height} px`);
  assert.equal(s.traceInBand,0,'no trace under the labels');
  assert.ok(s.traceInPlot>200,'trace is drawn in the plot');assert.ok(s.textInBand>100,'labels are drawn in the band');
 }
 ok('labels of docked scopes sit in a band above the plot, clear of the traces');
 // Pointing at the band selects the scope, as pointing at the plot does.
 const point=async(x,y)=>{await p.mouse.move(el.x+x,el.y+y);await p.mouse.move(el.x+x+1,el.y+y);await p.waitForTimeout(120);return frame.evaluate(()=>CircuitJS1.csScopeLayout().selected);};
 const top=await frame.evaluate(()=>document.querySelector('.canvasWrapper').getBoundingClientRect().top);
 const s2=band.scopes[1],sel={};
 sel.circuit=await point(300,top+40);
 sel.band=await point(s2.x+s2.width/2,top+s2.y-s2.header/2);
 sel.plot=await point(s2.x+s2.width/2,top+s2.y+s2.height/2);
 sel.firstBand=await point(band.scopes[0].x+20,top+band.scopes[0].y-10);
 sel.info=await point(400,top+s2.y-s2.header/2);
 evidence.selected=sel;
 assert.deepEqual(sel,{circuit:-1,band:1,plot:1,firstBand:0,info:-1});
 ok('pointing at the label band selects that scope');

 // Three and four scopes side by side: every label fits its scope (set smaller, long ones wrapped), nothing is cut off at the edge.
 const more=n=>clipper.replace('</cir>',[['1','2'],['2','3']].slice(0,n-2).map(([e,c])=>`  <o en="${e}" sp="64" f="x3" p="${c}"><p v="0"/></o>\n`).join('')+'</cir>');
 const labels=async n=>{
  await p.locator('#file').setInputFiles({name:'scopes.xml',mimeType:'text/xml',buffer:Buffer.from(more(n))});await ready();
  await p.waitForFunction(n=>{const l=document.querySelector('#frame').contentWindow.CircuitJS1.csScopeLayout();return l.scopes.length===n&&l.scopes.every(s=>s.width>20&&s.header>0);},n);
  await frame.evaluate(()=>CircuitJS1.setSimRunning(true));
  await p.waitForFunction(()=>document.querySelector('#frame').contentWindow.CircuitJS1.getTime()>0.06);
  await p.waitForTimeout(300);
  return frame.evaluate(()=>{const l=CircuitJS1.csScopeLayout(),cv=document.querySelector('.canvasWrapper canvas'),k=cv.width/cv.getBoundingClientRect().width,g=cv.getContext('2d');
   const lit=(x,y,w,h)=>{const d=g.getImageData(Math.round(x*k),Math.round(y*k),Math.max(1,Math.round(w*k)),Math.round(h*k)).data;let n=0;for(let i=0;i<d.length;i+=4)if(d[i]>150&&d[i+1]>150&&d[i+2]>150)n++;return n;};
   return l.scopes.map(s=>({width:s.width,height:s.height,header:s.header,lines:s.lines,text:lit(s.x,s.y-s.header,s.width,s.header),atEdge:lit(s.x+s.width-1.5,s.y-s.header,1.5,s.header),beyond:lit(s.x+s.width,s.y-s.header,9,s.header)}));});
 };
 for(const n of [3,4]){
  const fit=await labels(n);evidence['scopes'+n]=fit;
  assert.equal(fit.length,n);
  for(const s of fit){
   assert.ok(s.width<110,'narrow columns: '+s.width);
   assert.ok(s.text>100,'labels drawn');assert.equal(s.atEdge,0,'label ends before the right edge');assert.equal(s.beyond,0,'nothing between the scopes');
   assert.equal(s.header,Math.max(...fit.map(x=>x.lines))*15+3,'band as tall as the longest label beside it');assert.ok(s.height>=60,`plot keeps ${s.height} px`);
  }
  assert.equal(new Set(fit.map(s=>s.height)).size,1,'plots side by side are equally high');
  if(n===3)assert.ok(fit.every(s=>s.lines===2),'95 px: set smaller, still two lines');
  else{assert.ok(fit.filter(s=>s.lines===3).length>=2,'68 px: long labels take a further line');assert.ok(fit.some(s=>s.lines===2),'one scope needs fewer lines than its neighbours');}
 }
 ok('with three and four docked scopes every label fits and the plots are equally high');

 // Columns stacked differently: the top row starts its plots at the same height in every column.
 {
  const tall=await (await b.newContext({viewport:{width:450,height:1400},deviceScaleFactor:2,hasTouch:true,isMobile:true})).newPage();
  tall.on('pageerror',e=>errors.push(e.message));tall.on('dialog',d=>d.accept());
  const stacked=clipper.replace(/  <o [^]*<\/o>\n/,'')
   .replace('</cir>',[['0','0'],['9','1'],['1','1'],['2','2'],['3','3']].map(([e,c])=>`  <o en="${e}" sp="64" f="x3" p="${c}"><p v="0"/></o>\n`).join('')+'</cir>');
  const live=()=>tall.waitForFunction(()=>!document.querySelector('#run').disabled&&document.querySelector('#frame').contentWindow.CircuitJS1.getElements().length>0);
  await tall.goto(base+'/');await live();
  await tall.locator('#file').setInputFiles({name:'stacked.xml',mimeType:'text/xml',buffer:Buffer.from(stacked)});await live();
  const tf=tall.frame({url:/circuitjs\.html/});
  await tf.evaluate(()=>CircuitJS1.setSimRunning(true));
  await tall.waitForFunction(()=>{const l=document.querySelector('#frame').contentWindow.CircuitJS1.csScopeLayout();return l.scopes.length===5&&l.scopes.every(s=>s.width>20&&s.header>0);});
  await tall.waitForFunction(()=>document.querySelector('#frame').contentWindow.CircuitJS1.getTime()>0.06);
  await tall.waitForTimeout(300);
  const st=await tf.evaluate(()=>CircuitJS1.csScopeLayout().scopes.map(s=>({x:s.x,y:s.y,height:s.height,header:s.header,lines:s.lines})));
  evidence.stacked=st;
  const cols=[...new Set(st.map(s=>s.x))].map(x=>st.filter(s=>s.x===x));
  assert.deepEqual(cols.map(c=>c.length),[1,2,1,1],'second column holds two stacked scopes');
  const tops=cols.map(c=>c[0]);
  assert.ok(new Set(tops.map(s=>s.lines)).size>1,'top row needs different numbers of lines: '+tops.map(s=>s.lines));
  assert.equal(new Set(tops.map(s=>s.header)).size,1,'one band height in the top row: '+tops.map(s=>s.header));
  assert.equal(new Set(tops.map(s=>s.y)).size,1,'plots of the top row start at the same height');
  // four lines are wanted (63 px); the half-height scope in the stacked column allows three
  assert.equal(Math.max(...tops.map(s=>s.lines)),4);assert.equal(tops[0].header,48);
  assert.ok(cols[1].every(s=>s.height>=60),'stacked plots keep '+cols[1].map(s=>s.height));
  assert.equal(new Set([tops[0],cols[1][1],tops[2],tops[3]].map(s=>s.y+s.height)).size,1,'all columns end at the bottom edge');
  await tall.close();
  ok('differently stacked columns start the plots of their top row at the same height');
 }

 const wide=await (await b.newContext({viewport:{width:1280,height:900}})).newPage();
 wide.on('pageerror',e=>errors.push(e.message));
 await wide.goto(base+'/');await wide.waitForFunction(()=>!document.querySelector('#run').disabled&&document.querySelector('#frame').contentWindow.CircuitJS1.getElements().length>0);
 await wide.locator('#file').setInputFiles({name:'clipper.xml',mimeType:'text/xml',buffer:Buffer.from(clipper)});
 await wide.waitForFunction(()=>document.querySelector('#frame').contentWindow.CircuitJS1.csScopeLayout().scopes.filter(s=>s.width>20).length===2);
 const w=await wide.frame({url:/circuitjs\.html/}).evaluate(()=>CircuitJS1.csScopeLayout());evidence.desktop=w;
 assert.equal(w.scopes[0].width,Math.trunc((w.canvasWidth-240)/2)-10,'desktop layout unchanged');
 ok('desktop scope layout is unchanged');
 assert.deepEqual(errors,[]);pass=true;
}catch(e){evidence.failure=String(e&&e.stack||e);console.error(e);process.exitCode=1;}
finally{await mkdir('test-results',{recursive:true});await writeFile('test-results/mobile-engine-browser.json',JSON.stringify({pass,done,errors,evidence},null,1));await b.close();}
