#!/usr/bin/env python3
"""Read-only accepted state of nonlinear capacitor branches for electrical evidence."""
from pathlib import Path
# Also migrate already-patched local checkouts: the original nonlinear
# patch deliberately exits early when its marker exists.
cap=Path('.engine/ts/CapacitorElm.ts')
c=cap.read_text()
if 'csCapacitanceInfo()' not in c:
    q='    private csQ(v: number): number { return this.csIntegral(v)-this.csIntegral(0); }'
    if c.count(q)!=1:
        raise SystemExit('Nonlinear capacitor state observation anchor mismatch')
    cap.write_text(c.replace(q,q+'''
    csCapacitanceInfo() {
        return this.csCurve ? {
            voltage:this.voltdiff,charge:this.csQ(this.voltdiff),
            seriesResistance:this.seriesResistance,current:this.current
        } : null;
    }''',1))
p=Path('.engine/ts/JSInterface.ts')
s=p.read_text()
anchor='            getElements:    () => that.getJSElements(),'
if 'csNonlinearCapacitors:' not in s:
    if s.count(anchor)!=1:
        raise SystemExit('Nonlinear capacitor observation anchor mismatch')
    p.write_text(s.replace(anchor,anchor+'''
            csNonlinearCapacitors: () => that.app.elmList.flatMap((e:any)=>{
                const info=e.csCapacitanceInfo?.();
                return info?[info]:[];
            }),
''',1))
print('Applied nonlinear capacitor accepted-state observation')
