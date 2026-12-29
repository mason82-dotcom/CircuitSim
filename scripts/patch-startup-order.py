#!/usr/bin/env python3
"""Await the initial native example before publishing CircuitJS1 readiness."""
from pathlib import Path
root=Path('.engine/ts')
def once(s,old,new):
    if s.count(old)!=1:
        raise SystemExit('Startup order patch anchor mismatch: '+old[:100])
    return s.replace(old,new,1)
p=root/'Menus.ts'
s=p.read_text()
if 'async processSetupList(' not in s:
    s=once(s,'    getSetupList(openDefault: boolean): void {','    getSetupList(openDefault: boolean): Promise<void> {')
    s=once(s,"        fetch(url)\n            .then(r => {\n                if (!r.ok) {\n                    CirSim.console(\"Can't load circuit list!\");","        return fetch(url)\n            .then(r => {\n                if (!r.ok) {\n                    CirSim.console(\"Can't load circuit list!\");")
    s=once(s,'            .then(text => { if (text) this.processSetupList(text, openDefault); })','            .then(async text => { if (text) await this.processSetupList(text, openDefault); })')
    s=once(s,'    processSetupList(text: string, openDefault: boolean): void {','    async processSetupList(text: string, openDefault: boolean): Promise<void> {')
    s=once(s,'                            this.readSetupFile(app.startCircuit, app.startLabel);','                            await this.readSetupFile(app.startCircuit, app.startLabel);')
    s=once(s,'    readSetupFile(str: string, title: string | null): void {','    async readSetupFile(str: string, title: string | null): Promise<void> {')
    s=once(s,'        (this.app as any).loader?.loadFileFromURL(url);','        const loading = (this.app as any).loader?.loadFileFromURL(url);')
    s=once(s,'        this.app.savedFlag = true;\n    }\n\n    // ---- Private helpers ----','        this.app.savedFlag = true;\n        await loading;\n    }\n\n    // ---- Private helpers ----')
    p.write_text(s)
p=root/'CirSim.ts'
s=p.read_text()
if 'await this.menus.getSetupList(true);' not in s:
    s=once(s,'                this.loader.readCircuit("");\n                if (this.stopMessage == null && this.startCircuit != null) {','                await this.loader.readCircuit("");\n                if (this.stopMessage == null && this.startCircuit != null) {')
    s=once(s,'                    this.menus.readSetupFile(this.startCircuit, this.startLabel);\n                } else\n                    this.menus.getSetupList(true);','                    await this.menus.readSetupFile(this.startCircuit, this.startLabel);\n                } else\n                    await this.menus.getSetupList(true);')
    p.write_text(s)
print('Applied native initial example readiness ordering')
