#!/usr/bin/env python3
"""Force a new nonlinear solve when the native analog switch changes state."""
from pathlib import Path
p=Path('.engine/ts/AnalogSwitchElm.ts')
s=p.read_text()
marker='// CircuitSim: switching changes the stamped matrix'
if marker not in s:
    old='''        const sim = SimulationManager.theSim;
        this.open = (this.nodes[2].v < this.threshold);
        if (this.hasFlag(this.FLAG_INVERT))
            this.open = !this.open;
        if (!(this.needsPulldown() && this.open)) {'''
    new='''        const sim = SimulationManager.theSim;
        const previousOpen = this.open;
        this.open = (this.nodes[2].v < this.threshold);
        if (this.hasFlag(this.FLAG_INVERT))
            this.open = !this.open;
        // CircuitSim: switching changes the stamped matrix
        // A converged nonlinear iteration otherwise skips matrix solution.
        if (this.open !== previousOpen) sim.converged = false;
        if (!(this.needsPulldown() && this.open)) {'''
    if s.count(old)!=1:
        raise SystemExit('Analog switch patch anchor mismatch')
    p.write_text(s.replace(old,new,1))
print('Analog switch convergence patch ready')
