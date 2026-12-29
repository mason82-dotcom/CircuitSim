#!/usr/bin/env python3
"""Apply a bounded, reproducible extension to the pinned CircuitJS capacitor."""
from pathlib import Path
import sys
p=Path(sys.argv[1] if len(sys.argv)>1 else '.engine/ts/CapacitorElm.ts')
s=p.read_text()
marker='// CircuitSim charge-domain extension v1'
if marker in s:
    print('Nonlinear capacitor patch already present')
    sys.exit(0)
def replace(old,new):
    global s
    if s.count(old)!=1:
        raise SystemExit('Nonlinear capacitor patch anchor mismatch: '+old[:100])
    s=s.replace(old,new,1)
replace('    capacitance: number;', '''    // CircuitSim charge-domain extension v1
    private csCurve: number[][] | null = null;
    private csTrial = NaN;
    // The table is differential capacitance C(V). Constant endpoint
    // extension is explicit; Q is continuous and referenced to zero volts.
    private csReadCurve(raw: string): void {
        if (raw.length > 20000) throw Error("CircuitSim C(V) table too large");
        const rows = raw.split(";").map(r => r.split(",").map(Number));
        if (rows.length < 2 || rows.length > 256 ||
            rows.some((r,i)=>r.length!==2 || !r.every(Number.isFinite) ||
            Math.abs(r[0])>1e4 || r[1]<1e-15 || r[1]>1e-3 ||
            (i>0 && r[0]<=rows[i-1][0])) ||
            rows[0][0]>0 || rows[rows.length-1][0]<0)
            throw Error("Invalid CircuitSim C(V) table");
        this.csCurve=rows;
        this.capacitance=this.csC(0);
    }
    private csC(v: number): number {
        const p=this.csCurve!;
        if(v<=p[0][0])return p[0][1];
        for(let i=1;i<p.length;i++){
            const [a,c]=p[i-1], [b,d]=p[i];
            if(v<=b)return c+(d-c)*(v-a)/(b-a);
        }
        return p[p.length-1][1];
    }
    private csIntegral(v: number): number {
        const p=this.csCurve!;
        if(v<=p[0][0])return (v-p[0][0])*p[0][1];
        let q=0;
        for(let i=1;i<p.length;i++){
            const [a,c]=p[i-1],[b,d]=p[i],u=Math.min(v,b)-a;
            q+=c*u+(d-c)*u*u/(2*(b-a));
            if(v<=b)return q;
        }
        const [a,c]=p[p.length-1];
        return q+(v-a)*c;
    }
    private csQ(v: number): number { return this.csIntegral(v)-this.csIntegral(0); }
    // Committed dielectric voltage, not the terminal voltage if native
    // ideal-capacitor loop validation inserted a series resistance.
    csCapacitanceInfo() {
        return this.csCurve ? {
            voltage:this.voltdiff,charge:this.csQ(this.voltdiff),
            seriesResistance:this.seriesResistance,current:this.current
        } : null;
    }
    nonLinear(): boolean { return this.csCurve!==null; }
    capacitance: number;''')
replace('    isTrapezoidal(): boolean { return (this.flags & CapacitorElm.FLAG_BACK_EULER) === 0; }',
'''    isTrapezoidal(): boolean { return !this.csCurve && (this.flags & CapacitorElm.FLAG_BACK_EULER) === 0; }''')
replace('        // PolarCapacitorElm uses mv','''        if(this.csCurve) CircuitXMLSerializer.dumpAttr(elem, "csCv", this.csCurve.map(p=>p.join(",")).join(";"));
        // PolarCapacitorElm uses mv''')
replace('        this.voltdiff = xml.parseDoubleAttr("vd", this.voltdiff);','''        this.voltdiff = xml.parseDoubleAttr("vd", this.voltdiff);
        const cv=xml.parseStringAttr("csCv",null);
        if(cv!==null) this.csReadCurve(cv);''')
replace('        // capacitor companion model using trapezoidal approximation','''        if(this.csCurve){
            CircuitElm.sim.stampNonLinear(this.nodes[0]);
            CircuitElm.sim.stampNonLinear(this.nodes[this.capNode2]);
            if(this.seriesResistance>0)
                CircuitElm.sim.stampResistor(this.nodes[1],this.nodes[2],this.seriesResistance);
            return;
        }

        // capacitor companion model using trapezoidal approximation''')
replace('    startIteration(): void {','''    startIteration(): void {
        if(this.csCurve){this.csTrial=NaN;return;}''')
replace('    stepFinished(): void {','''    stepFinished(): void {
        if(this.csCurve && !this.doDcAnalysis()){
            const v=this.nodes[0].v-this.nodes[this.capNode2].v;
            this.current=(this.csQ(v)-this.csQ(this.voltdiff))/CircuitElm.sim.timeStep;
            this.voltdiff=v;
            return;
        }''')
replace('        // we check compResistance because this might get called','''        if(this.csCurve)return; // committed current is updated only in stepFinished
        // we check compResistance because this might get called''')
replace('        CircuitElm.sim.stampCurrentSource(this.nodes[0], this.nodes[this.capNode2], this.curSourceValue);','''        if(this.csCurve){
            const sim=CircuitElm.sim;
            const v=this.nodes[0].v-this.nodes[this.capNode2].v;
            if(!Number.isFinite(this.csTrial) || Math.abs(v-this.csTrial)>1e-9+Math.abs(v)*1e-8)
                sim.converged=false;
            this.csTrial=v;
            // Newton tangent of I=(Q(V)-Q(Vprevious))/dt.
            const g=this.csC(v)/sim.timeStep;
            const i=(this.csQ(v)-this.csQ(this.voltdiff))/sim.timeStep-g*v;
            sim.stampConductance(this.nodes[0],this.nodes[this.capNode2],g);
            sim.stampCurrentSource(this.nodes[0],this.nodes[this.capNode2],i);
            return;
        }
        CircuitElm.sim.stampCurrentSource(this.nodes[0], this.nodes[this.capNode2], this.curSourceValue);''')
replace('        arr[0] = "capacitor";','''        arr[0] = this.csCurve ? "CircuitSim nonlinear capacitor" : "capacitor";''')
replace('CircuitElm.getUnitText(this.capacitance * this.voltdiff, "C")','CircuitElm.getUnitText(this.csCurve ? this.csQ(this.voltdiff) : this.capacitance * this.voltdiff, "C")')
replace('            return this.capacitance * this.voltdiff;','            return this.csCurve ? this.csQ(this.voltdiff) : this.capacitance * this.voltdiff;')
replace('    getEditInfo(n: number): EditInfo | null {','''    getEditInfo(n: number): EditInfo | null {
        if(this.csCurve)return null; // table edited in CircuitSim reference lab''')
p.write_text(s)
print('Applied CircuitSim nonlinear capacitor extension')
