#!/usr/bin/env python3
"""Opt-in paired capacitor charge-domain extension, applied after nonlinear C(V)."""
from pathlib import Path
root=Path('.engine/ts')
p=root/'CapacitorElm.ts'
s=p.read_text()
def once(s,old,new):
    if s.count(old)!=1:
        raise SystemExit('Dynamic trimmer patch anchor mismatch: '+old[:100])
    return s.replace(old,new,1)
if 'private csTrim:' not in s:
    s=once(s,'    private csTrial = NaN;', '''    private csTrial = NaN;
    // The accepted capacitance and voltage define the previous charge.
    // Pending position is held across Newton iterations and timestep retries.
    private csTrim: {group:string,branch:number,max:number,min:number,position:number} | null = null;
    private csPendingPosition: number | null = null;
    private csTrimC(position:number): number {
        const a=this.csTrim!;
        return Math.max(a.max*(a.branch===0?position:1-position),a.min);
    }
    csTrimmerInfo() {
        return this.csTrim ? {...this.csTrim,pending:this.csPendingPosition,capacitance:this.capacitance,charge:this.capacitance*this.voltdiff} : null;
    }
    csQueueTrimmerPosition(position:number):void {
        if(!this.csTrim||!Number.isFinite(position)||position<0||position>1)throw Error("Invalid trimmer position");
        this.csPendingPosition=position;
    }
    private csReadTrimmer(raw:string):void {
        const parts=raw.split(":");
        if(parts.length!==5||!/^[-A-Za-z0-9_]{1,48}$/.test(parts[0])||parts.slice(1).some(x=>x.trim()===""))
            throw Error("Invalid CircuitSim trimmer metadata");
        const [branch,max,min,position]=parts.slice(1).map(Number);
        if(this.getClassName()!=="CapacitorElm"||this.csCurve||![branch,max,min,position].every(Number.isFinite)||
           ![0,1].includes(branch)||max<1e-15||max>1e-3||min<1e-15||min>max||position<0||position>1)
            throw Error("Invalid CircuitSim trimmer parameters");
        this.csTrim={group:parts[0],branch,max,min,position};
        const c=this.csTrimC(position);
        if(Math.abs(this.capacitance-c)>c*1e-10)throw Error("Inconsistent CircuitSim trimmer capacitance");
        this.capacitance=c;
        this.csPendingPosition=null;
    }''')
    s=once(s,'nonLinear(): boolean { return this.csCurve!==null; }','nonLinear(): boolean { return this.csCurve!==null||this.csTrim!==null; }')
    s=once(s,'return !this.csCurve && (this.flags','return !this.csCurve && !this.csTrim && (this.flags')
    s=once(s,'    reset(): void {\n        super.reset();','    reset(): void {\n        super.reset();\n        this.csPendingPosition=null;')
    s=once(s,'    shorted(): void {\n        super.reset();','    shorted(): void {\n        super.reset();\n        this.csPendingPosition=null;')
    s=once(s,'        // PolarCapacitorElm uses mv','''        if(this.csTrim){
            const a=this.csTrim;
            CircuitXMLSerializer.dumpAttr(elem,"csTrim",[a.group,a.branch,a.max,a.min,a.position].join(":"));
        }
        // PolarCapacitorElm uses mv''')
    s=once(s,'        if(cv!==null) this.csReadCurve(cv);','''        if(cv!==null) this.csReadCurve(cv);
        const trim=xml.parseStringAttr("csTrim",null);
        if(trim!==null)this.csReadTrimmer(trim);''')
    s=once(s,'        if(this.csCurve){\n            CircuitElm.sim.stampNonLinear','        if(this.csCurve||this.csTrim){\n            CircuitElm.sim.stampNonLinear')
    s=once(s,'        if(this.csCurve){this.csTrial=NaN;return;}','        if(this.csCurve||this.csTrim){this.csTrial=NaN;return;}')
    s=once(s,'        if(this.csCurve && !this.doDcAnalysis()){','''        if(this.csTrim && !this.doDcAnalysis()){
            const v=this.nodes[0].v-this.nodes[this.capNode2].v;
            const position=this.csPendingPosition??this.csTrim.position;
            const c=this.csTrimC(position);
            this.current=(c*v-this.capacitance*this.voltdiff)/CircuitElm.sim.timeStep;
            this.voltdiff=v;
            this.capacitance=c;
            this.csTrim.position=position;
            this.csPendingPosition=null;
            return;
        }
        if(this.csCurve && !this.doDcAnalysis()){''')
    s=once(s,'        if(this.csCurve)return; // committed current','        if(this.csCurve||this.csTrim)return; // committed current')
    s=once(s,'        if(this.csCurve){\n            const sim=CircuitElm.sim;','''        if(this.csTrim){
            const sim=CircuitElm.sim;
            const c=this.csTrimC(this.csPendingPosition??this.csTrim.position);
            const g=c/sim.timeStep;
            sim.stampConductance(this.nodes[0],this.nodes[this.capNode2],g);
            sim.stampCurrentSource(this.nodes[0],this.nodes[this.capNode2],-this.capacitance*this.voltdiff/sim.timeStep);
            return;
        }
        if(this.csCurve){
            const sim=CircuitElm.sim;''')
    s=once(s,'arr[0] = this.csCurve ?','arr[0] = this.csTrim ? "CircuitSim variable trimmer section" : this.csCurve ?')
    s=once(s,'if(this.csCurve)return null; // table','if(this.csCurve||this.csTrim)return null; // table')
    s=once(s,'setCapacitance(c: number): void { this.capacitance = c; }','setCapacitance(c: number): void { if(this.csTrim)throw Error("Use paired trimmer position"); this.capacitance = c; }')
    p.write_text(s)
p=root/'JSInterface.ts'
s=p.read_text()
if 'csSetTrimmerPosition:' not in s:
    anchor='            getElements:    () => that.getJSElements(),'
    s=once(s,anchor,anchor+'''
            csTrimmers: () => that.app.elmList.flatMap((e:any)=>{
                const info=e.csTrimmerInfo?.();
                return info?[info]:[];
            }),
            csSetTrimmerPosition: (group:string,position:number) => {
                if(that.app.ui.isReadOnly())throw Error("Editing disabled");
                if(!Number.isFinite(position)||position<0||position>1)throw Error("Invalid trimmer position");
                const pair=that.app.elmList.filter((e:any)=>e.csTrimmerInfo?.()?.group===group);
                if(pair.length!==2)throw Error("Expected exactly two trimmer sections");
                const a=pair[0].csTrimmerInfo(),b=pair[1].csTrimmerInfo();
                if(a.branch===b.branch||a.max!==b.max||a.min!==b.min||a.position!==b.position||a.pending!==b.pending)
                    throw Error("Inconsistent trimmer pair");
                // Validate both before modifying either. JS runs this call atomically
                // between accepted steps, not inside the solver's Newton loop.
                for(const e of pair)e.csQueueTrimmerPosition(position);
                return {group,position,pending:true};
            },
''')
    p.write_text(s)
print('Applied native dynamic trimmer extension')
