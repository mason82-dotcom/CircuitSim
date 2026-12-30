#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-2.0-or-later
"""Narrow screens: scrollable toolbar, side panel handle below it, wider docked scopes."""
from pathlib import Path
root=Path('.engine/ts')
def once(s,old,new):
    if s.count(old)!=1:
        raise SystemExit('Mobile layout patch anchor mismatch: '+old[:100])
    return s.replace(old,new,1)

# Toolbar: 25 buttons do not fit a phone. The buttons swallow touch moves for
# drag-and-drop, so a mostly horizontal swipe scrolls the bar by hand instead.
p=root/'Toolbar.ts'
s=p.read_text()
if 'addSwipeScroll' not in s:
    s=once(s,"        style.overflow = 'hidden';\n        style.boxSizing = 'border-box';",
"""        style.overflowX = 'auto';
        style.overflowY = 'hidden';
        (style as any).scrollbarWidth = 'none';
        style.boxSizing = 'border-box';
        this.addSwipeScroll();""")
    s=once(s,"        style.touchAction = 'none';\n","        style.touchAction = 'none';\n        style.flexShrink = '0';\n")
    s=once(s,"        this.styleModeLabel(this.modeLabel);","        this.styleModeLabel(this.modeLabel);\n        this.modeLabel.className = 'toolbarModeLabel';")
    s=once(s,"    setModeLabel(text: string): void {",
"""    // Sideways swipe on an overflowing toolbar scrolls it; pulling a button down
    // towards the canvas still starts the drag-and-drop. Runs in the capture phase,
    // ahead of the buttons' own touch handling.
    private addSwipeScroll(): void {
        const bar = this.element;
        const THRESHOLD = 6;
        let startX = 0, startY = 0, startScroll = 0;
        let scroll: boolean | null = null;
        let target: EventTarget | null = null;
        // the buttons open their variant popup and highlight on touchstart; undo that
        const unhover = () => target?.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, cancelable: true }));
        const scrollable = () => bar.scrollWidth > bar.clientWidth;
        bar.addEventListener('touchstart', (e: TouchEvent) => {
            scroll = e.touches.length === 1 ? null : false;
            startX = e.touches[0].clientX;
            startY = e.touches[0].clientY;
            startScroll = bar.scrollLeft;
            target = e.target;
        }, { capture: true, passive: true });
        bar.addEventListener('touchmove', (e: TouchEvent) => {
            if (scroll === false || !scrollable())
                return;
            const dx = e.touches[0].clientX - startX, dy = e.touches[0].clientY - startY;
            if (scroll === null && dx*dx + dy*dy > THRESHOLD*THRESHOLD) {
                scroll = Math.abs(dx) > Math.abs(dy);
                if (scroll)
                    unhover();
            }
            if (scroll === false)
                return;
            // undecided or scrolling: keep the move away from the button
            e.preventDefault();
            e.stopPropagation();
            if (scroll)
                bar.scrollLeft = startScroll - dx;
        }, { capture: true, passive: false });
        const end = (e: TouchEvent) => {
            if (!scroll)
                return;
            scroll = null;
            // no click, and release the drag the button armed on touchstart
            if (e.cancelable)
                e.preventDefault();
            e.stopPropagation();
            const t = e.changedTouches[0];
            document.dispatchEvent(new MouseEvent('mouseup', { clientX: t.clientX, clientY: t.clientY, bubbles: true, cancelable: true }));
            unhover();
            UIManager.theUI.updateToolbar();
        };
        bar.addEventListener('touchend', end, { capture: true, passive: false });
        bar.addEventListener('touchcancel', end, { capture: true, passive: false });
    }

    setModeLabel(text: string): void {""")
    p.write_text(s)
p=root/'UIManager.ts'
s=p.read_text()
if "this.toolbar.element.style.overflowX = 'auto';" not in s:
    s=once(s,"        this.toolbar.element.style.overflow = 'hidden';","        this.toolbar.element.style.overflowX = 'auto';\n        this.toolbar.element.style.overflowY = 'hidden';")
    p.write_text(s)

# The side panel handle sat on top of the last toolbar button.
p=root/'style.css'
s=p.read_text()
if 'circuitsim-mobile-layout' not in s:
    s+="""
/* circuitsim-mobile-layout: handle below the toolbar instead of on top of it */
@media only screen and (max-width: 600px) {
    .triggerLabel { top: 78px; }
    /* hover help; on a phone it only stretched the scrolling bar */
    .toolbarModeLabel { display: none; }
    .mainToolbar::-webkit-scrollbar { display: none; }
}
"""
    p.write_text(s)

# Docked scopes: the info column took 240 of 450 px and left ~60 px per scope,
# cutting off the value labels. On narrow canvases it gets 30 %.
p=root/'ScopeManager.ts'
s=p.read_text()
if 'narrow canvas' not in s:
    s=once(s,"        if (colct <= 2)\n            iw = Math.trunc(iw * 3 / 2);\n",
"""        if (ui.canvasWidth < 600) // narrow canvas: most of the width goes to the scopes
            iw = Math.max(120, Math.trunc(ui.canvasWidth * 0.3));
        else if (colct <= 2)
            iw = Math.trunc(iw * 3 / 2);
""")
    p.write_text(s)
# Read-only view of the docked scope rectangles, for the layout test.
p=root/'JSInterface.ts'
s=p.read_text()
if 'csScopeLayout' not in s:
    s=once(s,"            getCircuitAsSVG: () => that.doExportAsSVGFromAPI(),",
"""            csScopeLayout: () => ({
                canvasWidth: that.app.ui.canvasWidth,
                scopes: that.app.scopeManager.scopes.slice(0, that.app.scopeManager.scopeCount)
                    .map((s: any) => ({ x: s.rect.x, y: s.rect.y, width: s.rect.width, height: s.rect.height }))
            }),
            getCircuitAsSVG: () => that.doExportAsSVGFromAPI(),""")
    p.write_text(s)
print('Applied narrow-screen toolbar, handle and scope layout')
