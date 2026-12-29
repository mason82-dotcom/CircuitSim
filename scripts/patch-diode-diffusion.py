#!/usr/bin/env python3
"""Opt-in forward diffusion charge for ordinary native diodes, not a full charge-control recovery law."""
from pathlib import Path
root=Path('.engine/ts')
p=root/'DiodeElm.ts'
s=p.read_text()
def once(s,old,new):
    if s.count(old)!=1:
        raise SystemExit('Diode diffusion patch anchor mismatch: '+old[:100])
    return s.replace(old,new,1)
if 'private csDiffusionTau' not in s:
    s=once(s,'    diode: Diode;', '''    diode: Diode;
    private csDiffusionTau=0;
    private csDiffusionQ=0;
    private csDiffusionTrial=NaN;
    private csDiffusionCharge(v:number):number {
        return this.csDiffusionTau*this.diode.leakage*Math.expm1(Math.max(0,v)*this.diode.vdcoef);
    }
    csDiffusionInfo() {
        return this.csDiffusionTau>0 ? {
            tau:this.csDiffusionTau,charge:this.csDiffusionQ,model:this.modelName,
            junctionVoltage:this.nodes[0]&&this.nodes[this.diodeEndNode]?this.nodes[0].v-this.nodes[this.diodeEndNode].v:null,
            current:this.current
        } : null;
    }
    startIteration():void {
        this.csDiffusionTrial=NaN;
    }''')
    s=once(s,'        CircuitXMLSerializer.dumpAttr(elem, "mo", this.modelName);','''        CircuitXMLSerializer.dumpAttr(elem, "mo", this.modelName);
        if(this.csDiffusionTau>0)CircuitXMLSerializer.dumpAttr(elem,"csTau",this.csDiffusionTau);
    }
    dumpXmlState(doc:Document,elem:Element):void {
        super.dumpXmlState(doc,elem);
        if(this.csDiffusionTau>0)CircuitXMLSerializer.dumpAttr(elem,"csQd",this.csDiffusionQ);''')
    s=once(s,'        this.modelName = xml.parseStringAttr("mo", this.modelName);\n        this.setup();','''        this.modelName = xml.parseStringAttr("mo", this.modelName);
        this.setup();
        const raw=xml.parseStringAttr("csTau",null),rawQ=xml.parseStringAttr("csQd",null);
        if(raw===null&&rawQ!==null)throw Error("Diffusion charge state without transit time");
        if(raw!==null){
            const tau=Number(raw),q=rawQ===null?0:Number(rawQ);
            if(raw.trim()===""||(rawQ!==null&&rawQ.trim()==="")||
               this.getClassName()!=="DiodeElm"||this.diode.zvoltage!==0||
               !Number.isFinite(tau)||tau<1e-12||tau>1e-3||!Number.isFinite(q)||q<0||q>1)
                throw Error("Invalid CircuitSim diode diffusion parameters");
            this.csDiffusionTau=tau;
            this.csDiffusionQ=q;
        }''')
    s=once(s,'        this.diode.reset();\n        this.curcount = 0;','''        this.diode.reset();
        this.csDiffusionQ=0;
        this.csDiffusionTrial=NaN;
        this.curcount = 0;''')
    s=once(s,'        this.diode.doStep(this.nodes[0].v - this.nodes[this.diodeEndNode].v);','''        const v=this.nodes[0].v-this.nodes[this.diodeEndNode].v;
        this.diode.doStep(v);
        if(this.csDiffusionTau===0||this.doDcAnalysis())return;
        const sim=CircuitElm.sim,x=this.diode.lastvoltdiff;
        if(!Number.isFinite(this.csDiffusionTrial)||Math.abs(v-x)>1e-9||
           Math.abs(x-this.csDiffusionTrial)>1e-9+Math.abs(x)*1e-8)sim.converged=false;
        this.csDiffusionTrial=x;
        const q=this.csDiffusionCharge(x);
        const cd=x>0?this.csDiffusionTau*this.diode.leakage*this.diode.vdcoef*Math.exp(x*this.diode.vdcoef):0;
        const g=cd/sim.timeStep;
        sim.stampConductance(this.nodes[0],this.nodes[this.diodeEndNode],g);
        sim.stampCurrentSource(this.nodes[0],this.nodes[this.diodeEndNode],(q-this.csDiffusionQ)/sim.timeStep-g*x);''')
    s=once(s,'        this.current = this.diode.calculateCurrent(this.nodes[0].v - this.nodes[this.diodeEndNode].v);','''        const v=this.nodes[0].v-this.nodes[this.diodeEndNode].v;
        this.current=this.diode.calculateCurrent(v);
        if(this.csDiffusionTau>0&&!this.doDcAnalysis())
            this.current+=(this.csDiffusionCharge(v)-this.csDiffusionQ)/CircuitElm.sim.timeStep;''')
    s=once(s,'        if (this.model.oldStyle)\n            arr[0] = "diode";','''        if(this.csDiffusionTau>0)arr[0]="CircuitSim diffusion diode ("+this.modelName+")";
        else if (this.model.oldStyle)'''.replace('else if (this.model.oldStyle)','else if (this.model.oldStyle)\n            arr[0] = "diode";'))
    s=once(s,'        if (n === 0) {\n            const ei = new EditInfo("Model"','''        if(this.csDiffusionTau>0)return null;
        if (n === 0) {
            const ei = new EditInfo("Model"''')
    s=once(s,'    stepFinished(): void {\n        // stop','''    stepFinished(): void {
        if(this.csDiffusionTau>0){
            this.calculateCurrent();
            this.csDiffusionQ=this.csDiffusionCharge(this.nodes[0].v-this.nodes[this.diodeEndNode].v);
        }
        // stop''')
    p.write_text(s)
p=root/'JSInterface.ts'
s=p.read_text()
if 'csDiffusionDiodes:' not in s:
    anchor='            getElements:    () => that.getJSElements(),'
    s=once(s,anchor,anchor+'''
            csDiffusionDiodes: () => that.app.elmList.flatMap((e:any)=>{
                const info=e.csDiffusionInfo?.();
                return info?[info]:[];
            }),
''')
    p.write_text(s)
print('Applied native diode diffusion-charge extension')
