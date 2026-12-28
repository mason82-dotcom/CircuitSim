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
                      "voltSimAnalogues": REFERENCE.get(p.name, []), **inspect(raw)})
    # Keep independently authored reference circuits alongside the full upstream inventory.
    titles = {"dc-divider": "DC-Spannungsteiler", "rc-charge": "RC-Ladevorgang", "ac-rms": "AC-Sinus 50 Hz"}
    for p in sorted((dist / "examples").glob("*.txt")):
        raw = p.read_bytes()
        items.append({"id": "local:" + p.name, "path": "examples/" + p.name, "title": titles.get(p.stem, p.stem),
                      "category": ["CircuitSim-Referenztests"], "menuEntries": [], "listed": True,
                      "source": "CircuitSim", "sha256": hashlib.sha256(raw).hexdigest(), "bytes": len(raw),
                      "voltSimAnalogues": [], **inspect(raw)})
    return {"version": 1, "upstreamCommit": revision, "upstreamFiles": len(files),
            "upstreamMenuEntries": sum(map(len, menu.values())), "upstreamListedFiles": len(menu),
            "unlistedFiles": sorted(names - set(menu)), "items": items}

if __name__ == "__main__":
    dist = ROOT / "dist"
    result = generate(ROOT / ".engine/ts/public", dist, (ROOT / "upstream.lock").read_text().strip())
    (dist / "example-catalog.json").write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Catalog: {result['upstreamFiles']} upstream files, {result['upstreamMenuEntries']} menu entries, {len(result['items'])} total")
