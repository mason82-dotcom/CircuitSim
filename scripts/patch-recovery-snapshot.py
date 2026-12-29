#!/usr/bin/env python3
"""Expose the full circuit and the native changed flag for the automatic safety copy."""
from pathlib import Path
p=Path('.engine/ts/JSInterface.ts')
s=p.read_text()
if 'csRecoverySnapshot:' not in s:
    anchor='            exportCircuit:  () => that.dumpCircuit(),\n'
    if s.count(anchor)!=1:
        raise SystemExit('JSInterface export anchor changed')
    # While a subcircuit is edited in place, exportCircuit only holds its contents.
    # Same rule as the native UndoManager.writeRecoveryToStorage().
    s=s.replace(anchor,anchor+'''            csRecoverySnapshot: () => ({
                circuit: that.app.contextStack.length > 0 ? that.app.contextStack[0].circuitDump : that.dumpCircuit(),
                changed: that.app.unsavedChanges
            }),
''',1)
    p.write_text(s)
print('Applied recovery snapshot bridge')
