#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-2.0-or-later
"""Docked scopes: value and name labels get their own band above the plot instead of lying on the traces."""
from pathlib import Path
root=Path('.engine/ts')
def once(s,old,new):
    if s.count(old)!=1:
        raise SystemExit('Scope label patch anchor mismatch: '+old[:100])
    return s.replace(old,new,1)

p=root/'ScopeOverlays.ts'
s=p.read_text()
if 'headerHeight' not in s:
    s=once(s,"    textY: number = 0;\n",
"""    textY: number = 0;
    // CircuitSim: height of the label band above the plot while drawing (0 = labels on the plot)
    headerHeight: number = 0;
    // label lines the last frame asked for; the layout sizes the band from it
    lines: number = 0;

    // y below which no further label line is started
    private textLimit(): number {
        return this.headerHeight > 0 ? this.headerHeight + 3 : this.scope.rect.height;
    }
""")
    s=once(s,"        return this.textY + 15 * (lines - 1) <= (this.scope.rect.height*3/4);",
             "        if (this.headerHeight > 0)\n            return true;\n        return this.textY + 15 * (lines - 1) <= (this.scope.rect.height*3/4);")
    s=once(s,"    drawInfoText(g: Graphics, text: string): void {\n        if (this.scope.rect.height <= this.textY + 5)",
"""    // CircuitSim: a label wider than the scope is first set smaller (down to 10 px), then
    // wrapped at spaces; a single word that still does not fit ends in an ellipsis
    private static readonly LABEL_SIZE = 12;
    private static readonly LABEL_MIN = 10;
    private wrapLabel(g: Graphics, text: string): string[] {
        const room = this.scope.rect.width - 4;
        const shrink = ScopeOverlays.LABEL_MIN / ScopeOverlays.LABEL_SIZE;
        if (g.measureWidth(text) * shrink <= room)
            return [text];
        const out: string[] = [];
        let line = "";
        for (const word of text.split(" ")) {
            const next = line === "" ? word : line + " " + word;
            if (line !== "" && g.measureWidth(next) > room) {
                out.push(line);
                line = word;
            } else
                line = next;
        }
        out.push(line);
        return out;
    }
    private drawLabelLine(g: Graphics, text: string): void {
        this.lines++;
        if (this.textLimit() <= this.textY + 5)
            return;
        const room = this.scope.rect.width - 4;
        const w = g.measureWidth(text);
        if (w > room) {
            const size = Math.max(ScopeOverlays.LABEL_MIN, Math.floor(ScopeOverlays.LABEL_SIZE * room / w));
            g.setFont(new Font("SansSerif", 0, size));
            let t = text;
            while (t.length > 2 && g.measureWidth(t) > room)
                t = t.slice(0, -2) + "\\u2026";
            g.drawString(t, 0, this.textY);
            g.setFont(CircuitElm.unitsFont);
        } else
            g.drawString(text, 0, this.textY);
        this.textY += 15;
    }

    drawInfoText(g: Graphics, text: string): void {
        if (this.headerHeight > 0) {
            for (const line of this.wrapLabel(g, text))
                this.drawLabelLine(g, line);
            return;
        }
        this.lines++;
        if (this.scope.rect.height <= this.textY + 5)""")
    if 'import { Font }' not in s:
        s=once(s,'import type { Scope } from "./Scope";','import type { Scope } from "./Scope";\nimport { Font } from "./Font";')
    s=once(s,"    drawScale(g: Graphics): void {\n        if (this.scope.rect.height <= this.textY + 5)\n            return;",
             "    drawScale(g: Graphics): void {\n        if (this.textLimit() <= this.textY + 5) {\n            this.lines++;\n            return;\n        }")
    s=once(s,"        let x = 0;\n        g.drawString(hs, 0, this.textY);","        let x = 0;\n        this.lines++;\n        g.drawString(hs, 0, this.textY);")
    s=once(s,"                this.textY += 15;\n                if (this.scope.rect.height <= this.textY + 5)\n                    return;",
             "                this.textY += 15;\n                this.lines++;\n                if (this.textLimit() <= this.textY + 5)\n                    return;")
    s=once(s,"        for (const i of order) {\n            if (this.scope.rect.height <= this.textY + 5)\n                return;",
             "        for (const i of order) {\n            this.lines++;\n            if (this.textLimit() <= this.textY + 5)\n                continue;")
    s=once(s,"        this.textY = 10;\n        if (this.scope.visiblePlots.length === 0) {",
             "        this.textY = 10;\n        this.lines = 0;\n        if (this.scope.visiblePlots.length === 0) {")
    s=once(s,"""            const ym = this.scope.rect.height - 5;
            g.drawString("Min=" + plot.getUnitText(this.scope.minValue), 0, ym);""",
"""            if (this.headerHeight > 0)
                this.drawInfoText(g, "Min=" + plot.getUnitText(this.scope.minValue));
            else {
                const ym = this.scope.rect.height - 5;
                g.drawString("Min=" + plot.getUnitText(this.scope.minValue), 0, ym);
            }""")
    p.write_text(s)

p=root/'Scope.ts'
s=p.read_text()
if 'headerHeight' not in s:
    s=once(s,"    overlays: ScopeOverlays;\n","    overlays: ScopeOverlays;\n    // CircuitSim: band above rect reserved for the labels of a docked scope\n    headerHeight: number = 0;\n")
    s=once(s,"        this.overlays.draw(g);\n\n        g.restore();",
"""        if (this.headerHeight > 0 && !forExport) {
            // labels go into the band above the plot, outside the plot's clip
            g.restore();
            g.context.save();
            g.context.translate(this.rect.x, this.rect.y - this.headerHeight);
            g.clipRect(0, 0, this.rect.width, this.headerHeight);
            this.overlays.headerHeight = this.headerHeight;
            this.overlays.draw(g);
            this.overlays.headerHeight = 0;
        } else
            this.overlays.draw(g);

        g.restore();""")
    p.write_text(s)
if 'containsWithBand' not in s:
    s=once(s,"    selectScope(mouseX: number, mouseY: number): void {",
"""    // CircuitSim: plot or its label band; pointing at the band selects the scope like the plot does
    containsWithBand(x: number, y: number): boolean {
        return this.rect.contains(x, y) || (this.headerHeight > 0 &&
            x >= this.rect.x && x < this.rect.x + this.rect.width &&
            y >= this.rect.y - this.headerHeight && y < this.rect.y);
    }

    selectScope(mouseX: number, mouseY: number): void {""")
    p.write_text(s)

p=root/'MouseManager.ts'
s=p.read_text()
if 'containsWithBand' not in s:
    s=once(s,"\t\tif (s.rect.contains(sx, sy)) {\n\t\t    newMouseElm = s.getElm();","\t\tif (s.containsWithBand(sx, sy)) {\n\t\t    newMouseElm = s.getElm();")
    p.write_text(s)

p=root/'ScopeManager.ts'
s=p.read_text()
if 'headerHeight' not in s:
    s=once(s,"            const r = new Rectangle(pos * w, ui.canvasHeight - h + colh * row, w - marg, colh);",
"""            // CircuitSim: label band, shared with the scopes beside this one
            const band = s.plot2d.enabled ? 0 : sharedBand.get(bandKey(this.scopeColCount[pos], row));
            s.headerHeight = band >= 18 ? band : 0;
            const r = new Rectangle(pos * w, ui.canvasHeight - h + colh * row + s.headerHeight, w - marg, colh - s.headerHeight);""")
    s=once(s,"        pos = -1;\n        let colh = 0;",
"""        // CircuitSim: band for as many label lines as the last frame asked for, at most 45 % of
        // the scope. Scopes side by side share the tallest band wanted among them, limited to
        // what the lowest of them allows, so their plots start at the same height: the top row
        // across all columns, further rows across columns that are divided equally often.
        const bandKey = (n: number, r: number) => r === 0 ? "top" : n + ":" + r;
        const bandWant = new Map<string, number>(), bandCap = new Map<string, number>();
        const sharedBand = { get: (key: string) => Math.min(bandWant.get(key) ?? 0, bandCap.get(key) ?? 0) };
        {
            let p = -1, r = 0;
            for (i = 0; i !== this.scopeCount; i++) {
                const s = this.scopes[i];
                if (s.position > p) {
                    p = s.position;
                    r = 0;
                }
                const n = this.scopeColCount[p];
                const key = bandKey(n, r);
                const cap = Math.trunc(Math.trunc(h / n) * 0.45 / 15) * 15 + 3;
                const want = s.plot2d.enabled ? 0 : s.overlays.lines * 15 + 3;
                bandWant.set(key, Math.max(bandWant.get(key) ?? 0, s.overlays.lines === 0 ? 0 : want));
                bandCap.set(key, Math.min(bandCap.get(key) ?? cap, cap));
                r++;
            }
        }
        pos = -1;
        let colh = 0;""")
    p.write_text(s)

p=root/'JSInterface.ts'
s=p.read_text()
if 'selected: that.app.scopeManager.scopeSelected' not in s:
    s=once(s,"                canvasWidth: that.app.ui.canvasWidth,\n","                canvasWidth: that.app.ui.canvasWidth,\n                selected: that.app.scopeManager.scopeSelected,\n")
    p.write_text(s)
if 'header: s.headerHeight' not in s:
    s=once(s,".map((s: any) => ({ x: s.rect.x, y: s.rect.y, width: s.rect.width, height: s.rect.height }))",
             ".map((s: any) => ({ x: s.rect.x, y: s.rect.y, width: s.rect.width, height: s.rect.height, header: s.headerHeight, lines: s.overlays.lines }))")
    p.write_text(s)
print('Applied label band above docked scopes')
