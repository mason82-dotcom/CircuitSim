#!/usr/bin/env python3
"""Patch native Probe/Ammeter display aggregation; preserve electrical stamps."""
from pathlib import Path
import shutil
root=Path('.engine/ts')
shutil.copyfile('scripts/native-meter-window.ts',root/'CircuitSimMeterWindow.ts')
def once(s,old,new):
    if s.count(old)!=1:
        raise SystemExit('Native meter patch anchor mismatch: '+old[:100])
    return s.replace(old,new,1)
for name in ['ProbeElm','AmmeterElm']:
    p=root/(name+'.ts')
    s=p.read_text()
    if 'private csWindow = new CircuitSimMeterWindow();' in s:
        continue
    anchor='import { CircuitElm } from "./CircuitElm";'
    s=once(s,anchor,anchor+'\nimport { CircuitSimMeterWindow } from "./CircuitSimMeterWindow";')
    anchor='    stepFinished(): void {'
    begin=s.index(anchor)
    # next class method after stepFinished, verified for the pinned upstream.
    end=s.index('\n    calculateCurrent(): void {' if name=='ProbeElm' else '\n    readonly circleSize = 12;',begin)
    if name=='ProbeElm':
        body='''    private csWindow = new CircuitSimMeterWindow();
    stepFinished(): void {
        this.csWindow.sample(CircuitElm.sim.t,this.getVoltageDiff());
        const m=this.csWindow;
        this.rmsV=m.rms;this.avgV=m.mean;this.lastMinV=m.min;this.lastMaxV=m.max;
        this.period=m.period;this.frequency=m.frequency;
        this.pulseWidth=m.pulseWidth;this.dutyCycle=m.dutyCycle;
        this.binaryLevel=this.getVoltageDiff()<2.5?0:1;
    }
'''
        s=s[:begin]+body+s[end:]
        s=once(s,'        super.reset();\n        this.zerocount = 0;','        super.reset();\n        this.csWindow.reset();\n        this.frequency=0;\n        this.zerocount = 0;')
        s=once(s,'case ProbeElm.TP_PER: break;','case ProbeElm.TP_PER: s = CircuitElm.getUnitText(this.period, "s"); break;')
        s=s.replace('        // frequency is left out here because it isn\'t actually computed anywhere (see getMeterLine);','        // Frequency is shown when selected; keep the other info lines bounded.')
    else:
        body='''    private csWindow = new CircuitSimMeterWindow();
    reset(): void {
        super.reset();
        this.csWindow.reset();
        this.rmsI=this.selectedValue=0;
    }
    stepFinished(): void {
        this.csWindow.sample(CircuitElm.sim.t,this.current);
        this.rmsI=this.csWindow.rms;
        this.selectedValue=this.meter===AmmeterElm.AM_RMS?this.rmsI:this.current;
    }
'''
        s=s[:begin]+body+s[end:]
    p.write_text(s)
# Read-only numeric values used by native draw/getInfo, not a second calculation.
p=root/'JSInterface.ts'
s=p.read_text()
if 'csMeterReadings:' not in s:
    anchor='            getElements:    () => that.getJSElements(),'
    s=once(s,anchor,anchor+'''
            csMeterReadings: () => that.app.elmList.flatMap((e: any) => {
                const type=e.getClassName();
                if(type==="ProbeElm")return [{type,mode:e.meter,rms:e.rmsV,mean:e.avgV,min:e.lastMinV,max:e.lastMaxV,frequency:e.frequency,period:e.period,pulseWidth:e.pulseWidth,dutyCycle:e.dutyCycle,info:e.getInfoJS()}];
                if(type==="AmmeterElm")return [{type,mode:e.meter,rms:e.rmsI,selected:e.selectedValue,info:e.getInfoJS()}];
                if(type==="WattmeterTrueElm")return [{type,mode:e.meter,instant:e.getPower(),mean:e.getAveragePower(),selected:e.getMeterPower(),info:e.getInfoJS()}];
                return [];
            }),
''')
    p.write_text(s)
print('Native time-weighted probe/ammeter patch ready')
