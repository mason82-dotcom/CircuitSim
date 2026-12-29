#!/usr/bin/env python3
"""Expose the pinned engine's own component and model registries, no copies."""
from pathlib import Path
import re
import json
root=Path('.engine/ts')
reg=(root/'registerElements.ts').read_text()
names=sorted(set(re.findall(r'(?:registerClass|register)\("([A-Za-z0-9_]+)"',reg)+re.findall(r'registerLazy\(\{\s*name:\s*"([A-Za-z0-9_]+)"',reg)))
if len(names)<100:
    raise SystemExit('Unexpected upstream registration count')
p=root/'JSInterface.ts'
s=p.read_text()
marker='// CircuitSim native catalog bridge v1'
if marker not in s:
    anchor='export class JSInterface {'
    if s.count(anchor)!=1:
        raise SystemExit('JSInterface class anchor changed')
    s=s.replace(anchor,'''import { CommandPaletteRegistry } from "./CommandPaletteRegistry";
import { Locale } from "./Locale";
import { ElementFactory } from "./ElementFactory";
import { CirSim } from "./CirSim";
import { ModelRegistry } from "./ModelRegistry";
import { Graphics } from "./Graphics";
import { allModelTypes, isUserModel, dumpModelLibrary, withDependencies } from "./ModelTypes";

// CircuitSim native catalog bridge v1
const circuitSimRegisteredClasses: string[] = '''+json.dumps(names)+''';

'''+anchor,1)
    anchor='            getElements:    () => that.getJSElements(),'
    if s.count(anchor)!=1:
        raise SystemExit('JSInterface API anchor changed')
    s=s.replace(anchor,anchor+'''
            csCatalog: () => ({
                registered: [...circuitSimRegisteredClasses],
                tools: CommandPaletteRegistry.componentCommands.filter(c => c.item === "SelectPosts").map(c => ({id:c.item,label:c.label})),
                components: CommandPaletteRegistry.componentCommands.filter(c => c.item !== "SelectPosts").map(c => ({
                    id: c.item, classId: c.item ? (circuitSimRegisteredClasses.includes(c.item.split(":")[0]) ? c.item.split(":")[0] : CirSim.classAliases[c.item] ?? c.item) : null, label: c.label, category: c.hint ?? c.category, categoryLabel: Locale.LS(c.hint ?? c.category),
                    keywords: c.keywords
                }))
            }),
            csPrepareComponent: async (id: string) => {
                if (id === "SelectPosts" || !CommandPaletteRegistry.componentCommands.some(c => c.item === id))
                    throw Error(Locale.LS("Unknown native component"));
                if (that.app.ui.isReadOnly()) throw Error(Locale.LS("Editing disabled"));
                const base = id.split(":")[0];
                const cls = circuitSimRegisteredClasses.includes(base) ? base : CirSim.classAliases[base];
                if (!cls) throw Error(Locale.LS("Native component unavailable: ") + id);
                await ElementFactory.ensureLoaded([cls]);
                CirSim.preloadClass(id);
                const deadline = Date.now()+10000;
                while (!CirSim.isClassLoaded(id)) {
                    if(Date.now()>deadline) throw Error(Locale.LS("Native component loading timeout: ") + id);
                    await new Promise(resolve=>setTimeout(resolve,25));
                }
                that.app.commands.menuPerformed("main", id);
                return that.app.ui.mouseModeStr === id;
            },
            // Diagnostic construction in an isolated CI editor; never insert into the
            // active circuit. Return native XML, with any model definitions dumped by
            // the element itself. The test subsequently imports it in that editor.
            csConstructPreview: async (id: string, describe = false) => {
                if (id === "SelectPosts" || !CommandPaletteRegistry.componentCommands.some(c => c.item === id))
                    throw Error(Locale.LS("Unknown native component"));
                CirSim.preloadClass(id);
                const deadline=Date.now()+10000;
                while(!CirSim.isClassLoaded(id)){
                    if(Date.now()>deadline)throw Error(Locale.LS("Construction loading timeout: ")+id);
                    await new Promise(resolve=>setTimeout(resolve,25));
                }
                // The native UJT setup enables adaptive stepping. A temporary
                // construction must not leave that option changed in the host.
                const oldAdjustTimeStep=that.app.sim.adjustTimeStep;
                let elm: any=null;
                try{
                    elm=CirSim.constructElement(id,96,96);
                    if(!elm)throw Error(Locale.LS("Native constructor returned null"));
                    elm.drag(160,96);
                    elm.setPoints();
                    ModelRegistry.clearAllDumpedFlags();
                    const doc=document.implementation.createDocument(null,"cir",null);
                    doc.documentElement.setAttribute("f","1");
                    doc.documentElement.setAttribute("ts","0.0000025");
                    const tag=elm.getXmlDumpType(),node=doc.createElement(tag);
                    elm.dumpXml(doc,node);
                    doc.documentElement.appendChild(node);
                    const result = {tag,xml:new XMLSerializer().serializeToString(doc),posts:elm.getPostCount(),
                        coordinates:Array.from({length:elm.getPostCount()},(_,i)=>{const p=elm.getPost(i);return p?{x:p.x,y:p.y}:null;})};
                    if(!describe)return result;
                    // Read the original editor fields, without calling any setter or
                    // activating a button, file input or other custom widget.
                    const fields: object[]=[];
                    let fieldError: string | null=null;
                    try{
                        for(let i=0;i<128;i++){
                            const e=elm.getEditInfo(i);
                            if(e==null)break;
                            const kind=e.checkbox?"checkbox":e.choice?"choice":e.button||e.widget||e.loadFile||e.textArea?"native-control":e.text!==null?"text":"number";
                            fields.push({index:i,name:Locale.LS(e.name||e.checkbox?.name||Locale.LS("Field")+" "+i),kind,
                                value:e.checkbox?e.checkbox.getState():e.choice?e.choice.getSelectedIndex():kind==="text"?e.text:kind==="number"&&Number.isFinite(e.value)?e.value:null,
                                choices:e.choice?Array.from({length:e.choice.getItemCount()},(_,j)=>e.choice.getItem(j)):[],
                                disabled:e.disabled,integer:e.integer,positive:e.positive,nonNegative:e.nonNegative,min:e.minVal,max:e.maxVal});
                            if(i===127)fieldError=Locale.LS("Field enumeration limit");
                        }
                    }catch(e){fieldError=String(e);}
                    let png: string | null=null,drawError: string | null=null;
                    try{
                        // Draw native symbol onto an independent transparent canvas.
                        // Crop alpha pixels; never execute arbitrary SVG or HTML.
                        const canvas=document.createElement("canvas");
                        canvas.width=1024;canvas.height=768;
                        const ctx=canvas.getContext("2d")!;
                        ctx.translate(256,192);
                        elm.draw(new Graphics(ctx));
                        const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
                        let x0=canvas.width,y0=canvas.height,x1=-1,y1=-1;
                        for(let y=0;y<canvas.height;y++)for(let x=0;x<canvas.width;x++){
                            if(!pixels[(y*canvas.width+x)*4+3])continue;
                            x0=Math.min(x,x0);x1=Math.max(x,x1);y0=Math.min(y,y0);y1=Math.max(y,y1);
                        }
                        if(x1<0||x0===0||y0===0||x1===canvas.width-1||y1===canvas.height-1)throw Error(Locale.LS("Empty or clipped native drawing"));
                        const crop=document.createElement("canvas");
                        const w=x1-x0+1,h=y1-y0+1;
                        const scale=Math.min(2,440/w,280/h);
                        crop.width=Math.ceil(w*scale)+24;crop.height=Math.ceil(h*scale)+24;
                        const c=crop.getContext("2d")!;
                        c.fillStyle=that.app.menus.printableCheckItem.getState()?"#ffffff":"#101923";
                        c.fillRect(0,0,crop.width,crop.height);
                        c.drawImage(canvas,x0,y0,w,h,12,12,w*scale,h*scale);
                        png=crop.toDataURL("image/png");
                    }catch(e){drawError=String(e);}
                    return {...result,fields,fieldError,png,drawError};
                }finally{
                    try{if(elm)elm.delete();}
                    finally{
                        that.app.sim.adjustTimeStep=oldAdjustTimeStep;
                        ModelRegistry.clearAllDumpedFlags();
                    }
                }
            },
            csAuditComponents: async () => {
                const names = circuitSimRegisteredClasses;
                await ElementFactory.ensureLoaded(names);
                return names.map(id => ({id, loaded: ElementFactory.hasClass(id)}));
            },
            csModels: () => allModelTypes().map(type => ({
                tag: type.tag, models: type.registry.allModels().map(m => ({
                    name: m.name, type: type.typeName(m),
                    scope: type.registry.scope(m), typeLabel: Locale.LS(type.typeName(m)), scopeLabel: Locale.LS(type.registry.scope(m)), user: isUserModel(m),
                    shadowed: type.registry.isShadowed(m)
                }))
            })),
            csOpenModelManager: () => that.app.commands.menuPerformed("tools", "modelmanager"),
            csExportUserModels: () => {
                const selected = allModelTypes().flatMap(type => type.registry.allModels()
                    .filter(m => isUserModel(m) && !type.registry.isShadowed(m))
                    .map(model => ({type, model})));
                return dumpModelLibrary(withDependencies(selected));
            },''',1)
    p.write_text(s)
print('CircuitJS registered element classes:',len(names))
