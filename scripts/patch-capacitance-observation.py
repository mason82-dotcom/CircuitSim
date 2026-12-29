#!/usr/bin/env python3
"""Read-only accepted state of nonlinear capacitor branches for electrical evidence."""
from pathlib import Path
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
