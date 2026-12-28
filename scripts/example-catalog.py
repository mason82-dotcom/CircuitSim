#!/usr/bin/env python3
"""Inventory every pinned CircuitJS example, preserve menu aliases, verify built files."""
import collections
import hashlib
import json
import re
from pathlib import Path
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.-]*\.txt\Z")
# These are functional analogues, not copied VoltSim designs or exact port claims.
REFERENCE = {
    "deccounter.txt": ["Digitalzähler mit Anzeige"],
    "bandpass.txt": ["Bandpassfilter"],
    "555pulsemod.txt": ["Pulsweitenmodulation mit 555"],
    "samplenhold.txt": ["Sample-and-Hold"],
    "555square.txt": ["555-Timer astabil"],
}

def parse_menu(text):
    stack, entries = [], collections.defaultdict(list)
    for n, line in enumerate(text.splitlines(), 1):
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("+"):
            if not line[1:].strip():
                raise ValueError(f"Empty category at line {n}")
            stack.append(line[1:].strip())
            continue
        if line == "-":
            if not stack:
                raise ValueError(f"Unmatched category end at line {n}")
            stack.pop()
            continue
        marked = line.startswith(">")
        name, sep, title = line.removeprefix(">").partition(" ")
        if not NAME.fullmatch(name) or not sep or not title.strip():
            raise ValueError(f"Unrecognized menu line {n}: {line}")
        entries[name].append({"title": title.strip(), "category": list(stack) or ["Other"], "default": marked})
    if stack:
        raise ValueError("Unclosed menu groups")
    return dict(entries)

def inspect(raw):
    text = raw.decode("utf-8-sig")
    if not text.strip():
        raise ValueError("Empty example")
    # Report format and record-code frequencies, not a guessed exact element count.
    if text.lstrip().startswith("<"):
        root = ET.fromstring(text)
        return {"format": "xml", "recordCounts": dict(sorted(collections.Counter(e.tag for e in root.iter()).items())),
                "lines": len(text.splitlines())}
    counts = collections.Counter(line.split()[0] for line in text.splitlines() if line.strip() and not line.lstrip().startswith("#"))
    return {"format": "legacy-text", "recordCounts": dict(sorted(counts.items())),
            "lines": len(text.splitlines())}


def preview_geometry(raw):
    """Simplified top-level geometry, not an electrical schematic renderer."""
    text = raw.decode("utf-8-sig").strip()
    rows = []
    if text.startswith("<"):
        root = ET.fromstring(text)
        rows = [(e.tag, (e.get("x") or "").split()) for e in root]
    else:
        for line in text.splitlines():
            p = line.split()
            # Header, scope, model and hint records do not describe geometry.
            if len(p) >= 6 and p[0] not in {"$", "o", "h", "%", "?", "!", "#", "&", "B", "x"}:
                rows.append((p[0], p[1:5]))
    segments = []
    for kind, coords in rows:
        if len(coords) != 4:
            continue
        try:
            a,b,c,d = map(int, coords)
        except ValueError:
            continue
        if max(map(abs, (a,b,c,d))) > 1000000:
            continue
        segments.append((kind,a,b,c,d))
    if not segments:
        return {"wires":"","parts":"","count":0,"truncated":False}
    xs = [v for _,a,b,c,d in segments for v in (a,c)]
    ys = [v for _,a,b,c,d in segments for v in (b,d)]
    xmin,xmax,ymin,ymax = min(xs),max(xs),min(ys),max(ys)
    scale = min(224/max(xmax-xmin,1),104/max(ymax-ymin,1),1)
    ox = (240-(xmax-xmin)*scale)/2
    oy = (120-(ymax-ymin)*scale)/2
    def point(x,y):
        return f"{(x-xmin)*scale+ox:.1f} {(y-ymin)*scale+oy:.1f}"
    wire, part = [], []
    for k,a,b,c,d in segments[:400]:
        if k in {"w","WireElm"}:
            wire.append(f"M{point(a,b)}L{point(c,d)}")
        else:
            # Generic element marker: separate from wires; no implied symbol.
            part.append(f"M{point(a,b)}L{point(c,d)}")
            mx,my=(a+c)/2,(b+d)/2
            px,py=(mx-xmin)*scale+ox,(my-ymin)*scale+oy
            part.append(f"M{px-2:.1f} {py-2:.1f}h4v4h-4z")
    return {"wires":"".join(wire),"parts":"".join(part),"count":len(segments),"truncated":len(segments)>400}

def generate(src, dist, revision):
    menu = parse_menu((src / "setuplist.txt").read_text(encoding="utf-8-sig"))
    files = sorted((src / "circuits").glob("*.txt"))
    names = {p.name for p in files}
    if set(menu) - names:
        raise ValueError(f"Missing menu circuits: {sorted(set(menu)-names)}")
    if set(REFERENCE) - names:
        raise ValueError("Reference mapping no longer available")
    if not files:
        raise ValueError("No examples")
    items = []
    for p in files:
        if not NAME.fullmatch(p.name):
            raise ValueError(f"Unsafe circuit name: {p.name}")
        raw = p.read_bytes()
        dest = dist / "circuitjs" / "circuits" / p.name
        if not dest.is_file() or dest.read_bytes() != raw:
            raise ValueError(f"Missing or changed build resource: {p.name}")
        labels = menu.get(p.name, [])
        items.append({"id": p.name, "path": "circuitjs/circuits/" + p.name, "title": labels[0]["title"] if labels else p.stem,
                      "category": labels[0]["category"] if labels else ["Technical / unlisted"],
                      "menuEntries": labels, "listed": bool(labels), "source": "CircuitJS1",
                      "sha256": hashlib.sha256(raw).hexdigest(), "bytes": len(raw),
                      "voltSimAnalogues": REFERENCE.get(p.name, []), "preview": preview_geometry(raw), **inspect(raw)})
    # Keep independently authored reference circuits alongside the full upstream inventory.
    titles = {"dc-divider": "DC-Spannungsteiler", "rc-charge": "RC-Ladevorgang", "ac-rms": "AC-Sinus 50 Hz"}
    for p in sorted((dist / "examples").glob("*.txt")):
        raw = p.read_bytes()
        items.append({"id": "local:" + p.name, "path": "examples/" + p.name, "title": titles.get(p.stem, p.stem),
                      "category": ["CircuitSim-Referenztests"], "menuEntries": [], "listed": True,
                      "source": "CircuitSim", "sha256": hashlib.sha256(raw).hexdigest(), "bytes": len(raw),
                      "voltSimAnalogues": [], "preview": preview_geometry(raw), **inspect(raw)})
    return {"version": 1, "upstreamCommit": revision, "upstreamFiles": len(files),
            "upstreamMenuEntries": sum(map(len, menu.values())), "upstreamListedFiles": len(menu),
            "unlistedFiles": sorted(names - set(menu)), "items": items}

if __name__ == "__main__":
    dist = ROOT / "dist"
    result = generate(ROOT / ".engine/ts/public", dist, (ROOT / "upstream.lock").read_text().strip())
    (dist / "example-catalog.json").write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Catalog: {result['upstreamFiles']} upstream files, {result['upstreamMenuEntries']} menu entries, {len(result['items'])} total")
