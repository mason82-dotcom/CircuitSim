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
import { ElementFactory } from "./ElementFactory";
import { CirSim } from "./CirSim";
import { ModelRegistry } from "./ModelRegistry";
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
                components: CommandPaletteRegistry.componentCommands.map(c => ({
                    id: c.item, classId: c.item ? (circuitSimRegisteredClasses.includes(c.item.split(":")[0]) ? c.item.split(":")[0] : CirSim.classAliases[c.item] ?? c.item) : null, label: c.label, category: c.hint ?? c.category,
                    keywords: c.keywords
                }))
            }),
            csPrepareComponent: async (id: string) => {
                if (!CommandPaletteRegistry.componentCommands.some(c => c.item === id))
                    throw Error("Unknown native component");
                if (that.app.ui.isReadOnly()) throw Error("Editing disabled");
                const base = id.split(":")[0];
                const cls = circuitSimRegisteredClasses.includes(base) ? base : CirSim.classAliases[base];
                if (!cls) throw Error("Native component unavailable: " + id);
                await ElementFactory.ensureLoaded([cls]);
                CirSim.preloadClass(id);
                const deadline = Date.now()+10000;
                while (!CirSim.isClassLoaded(id)) {
                    if(Date.now()>deadline) throw Error("Native component loading timeout: " + id);
                    await new Promise(resolve=>setTimeout(resolve,25));
                }
                that.app.commands.menuPerformed("main", id);
                return that.app.ui.mouseModeStr === id;
            },
            // Diagnostic construction in an isolated CI editor; never insert into the
            // active circuit. Return native XML, with any model definitions dumped by
            // the element itself. The test subsequently imports it in that editor.
            csConstructPreview: async (id: string) => {
                if (!CommandPaletteRegistry.componentCommands.some(c => c.item === id))
                    throw Error("Unknown native component");
                CirSim.preloadClass(id);
                const deadline=Date.now()+10000;
                while(!CirSim.isClassLoaded(id)){
                    if(Date.now()>deadline)throw Error("Construction loading timeout: "+id);
                    await new Promise(resolve=>setTimeout(resolve,25));
                }
                const elm=CirSim.constructElement(id,96,96);
                if(!elm)throw Error("Native constructor returned null");
                try{
                    elm.drag(160,96);
                    elm.setPoints();
                    ModelRegistry.clearAllDumpedFlags();
                    const doc=document.implementation.createDocument(null,"cir",null);
                    doc.documentElement.setAttribute("f","1");
                    doc.documentElement.setAttribute("ts","0.0000025");
                    const tag=elm.getXmlDumpType(),node=doc.createElement(tag);
                    elm.dumpXml(doc,node);
                    doc.documentElement.appendChild(node);
                    return {tag,xml:new XMLSerializer().serializeToString(doc),posts:elm.getPostCount()};
                }finally{elm.delete();ModelRegistry.clearAllDumpedFlags();}
            },
            csAuditComponents: async () => {
                const names = circuitSimRegisteredClasses;
                await ElementFactory.ensureLoaded(names);
                return names.map(id => ({id, loaded: ElementFactory.hasClass(id)}));
            },
            csModels: () => allModelTypes().map(type => ({
                tag: type.tag, models: type.registry.allModels().map(m => ({
                    name: m.name, type: type.typeName(m),
                    scope: type.registry.scope(m), user: isUserModel(m),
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
