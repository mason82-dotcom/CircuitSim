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
    """Bounded top-level layout preview; common symbols and true XML wire routes."""
    import math
    text = raw.decode("utf-8-sig").strip()
    rows = []
    if text.startswith("<"):
        root = ET.fromstring(text)
        for e in root:
            if e.tag in {"x", "o", "h", "ccm"}:
                continue
            rows.append((e.tag, (e.get("x") or "").split(), e.text if e.tag == "rw" else None))
    else:
        for line in text.splitlines():
            p = line.split()
            if len(p) >= 6 and p[0] not in {"$", "o", "h", "%", "?", "!", "#", "&", "B", "x"}:
                rows.append((p[0], p[1:5], None))
    segments = []
    for kind, coords, route in rows:
        if len(coords) != 4:
            continue
        try:
            a,b,c,d = map(int, coords)
        except ValueError:
            continue
        points = [(a,b),(c,d)]
        if route:
            try:
                routed = [tuple(map(int, x.split(","))) for x in route.strip().split(";")]
                if 2 <= len(routed) <= 128 and all(len(p)==2 for p in routed):
                    points = routed
            except ValueError:
                pass
        if any(abs(v)>1000000 for p in points for v in p):
            continue
        segments.append((kind,points))
    if not segments:
        return {"wires":"","parts":"","count":0,"truncated":False,"symbols":0}
    xs = [x for _,points in segments for x,y in points]
    ys = [y for _,points in segments for x,y in points]
    xmin,xmax,ymin,ymax = min(xs),max(xs),min(ys),max(ys)
    scale = min(216/max(xmax-xmin,1),96/max(ymax-ymin,1),1)
    ox = (240-(xmax-xmin)*scale)/2
    oy = (120-(ymax-ymin)*scale)/2
    def transform(p):
        return ((p[0]-xmin)*scale+ox,(p[1]-ymin)*scale+oy)
    def path(points, close=False):
        return "".join(("M" if i==0 else "L")+f"{x:.2f} {y:.2f}" for i,(x,y) in enumerate(points))+("z" if close else "")
    wire, part = [], []
    symbols = 0
    for kind,points in segments[:400]:
        pts = list(map(transform,points))
        if kind in {"w","rw","WireElm"}:
            wire.append(path(pts))
            continue
        (a,b),(c,d) = pts[0],pts[-1]
        length = math.hypot(c-a,d-b)
        if length < 8:
            part.append(path(pts))
            continue
        ux,uy=(c-a)/length,(d-b)/length
        half=min(9,length*.32)
        height=min(3.5,half*.48)
        mx,my=(a+c)/2,(b+d)/2
        def at(x,y=0):
            return (mx+x*ux-y*uy,my+x*uy+y*ux)
        def local(points,close=False):
            return path([at(x,y) for x,y in points],close)
        if kind=="r":
            part.extend([path([(a,b),at(-half)]),local([(-half,-height),(half,-height),(half,height),(-half,height)],True),path([at(half),(c,d)])])
        elif kind=="c":
            gap=min(2,half*.35)
            part.extend([path([(a,b),at(-gap)]),local([(-gap,-height*1.5),(-gap,height*1.5)]),local([(gap,-height*1.5),(gap,height*1.5)]),path([at(gap),(c,d)])])
        elif kind=="l":
            coil=[(-half+2*half*i/32,-height*abs(math.sin(4*math.pi*i/32))) for i in range(33)]
            part.extend([path([(a,b),at(-half)]),local(coil),path([at(half),(c,d)])])
        elif kind=="d":
            part.extend([path([(a,b),at(-half)]),local([(-half,-height),(half,0),(-half,height)],True),local([(half,-height),(half,height)]),path([at(half),(c,d)])])
        elif kind=="v":
            ring=[(half*math.cos(2*math.pi*i/24),half*math.sin(2*math.pi*i/24)) for i in range(24)]
            part.extend([path([(a,b),at(-half)]),local(ring,True),path([at(half),(c,d)])])
        elif kind=="g":
            part.extend([path([(a,b),(c,d)]),path([(c-height*uy,d+height*ux),(c+height*uy,d-height*ux)])])
        else:
            part.append(path(pts))
            part.append(f"M{mx-2:.2f} {my-2:.2f}h4v4h-4z")
            continue
        symbols += 1
    return {"wires":"".join(wire),"parts":"".join(part),"count":len(segments),"truncated":len(segments)>400,"symbols":symbols}


# Preserve the original hierarchy for provenance and add German display labels.
CATEGORY_DE = {
    "Basics":"Grundschaltungen", "A/C Circuits":"Wechselstromtechnik",
    "Passive Filters":"Passive Filter", "Other Passive Circuits":"Weitere passive Schaltungen",
    "Series/Parallel":"Reihen- und Parallelschaltung", "Transformers":"Transformatoren",
    "Saturable Core":"Sättigbare Kerne", "Relays":"Relais", "Coupled LC's":"Gekoppelte LC-Kreise",
    "Diodes":"Dioden", "Zener Diodes":"Z-Dioden", "Voltage Multipliers":"Spannungsvervielfacher",
    "Op-Amps":"Operationsverstärker", "Amplifiers":"Verstärker", "Oscillators":"Oszillatoren",
    "Chaotic Circuits":"Chaotische Schaltungen", "Transistors":"Bipolartransistoren",
    "Multivibrators":"Multivibratoren", "Differential Amplifiers":"Differenzverstärker",
    "Push-Pull Follower":"Gegentaktstufen", "MOSFETs":"MOSFETs", "555 Timer Chip":"NE555-Timer",
    "Active Filters":"Aktive Filter", "Logic Families":"Logikfamilien", "Ternary":"Ternäre Logik",
    "Combinational Logic":"Kombinatorische Logik", "Sequential Logic":"Sequenzielle Logik",
    "Flip-Flops":"Flipflops", "Counters":"Zähler", "Shift Registers":"Schieberegister",
    "TD4 CPU":"TD4-Prozessor", "Analog/Digital":"Analog-/Digitaltechnik", "Power Converters":"Leistungswandler",
    "Phase-Locked Loops":"Phasenregelkreise (PLL)", "Transmission Lines":"Übertragungsleitungen",
    "Controlled Sources":"Gesteuerte Quellen", "Subcircuits":"Teilschaltungen",
    "Misc Devices":"Spezielle Bauelemente", "JFETs":"JFETs", "Tunnel Diodes":"Tunneldioden",
    "Memristors":"Memristoren", "Triodes":"Trioden", "Silicon-Controlled Rectifiers":"Thyristoren",
    "Current Conveyor":"Stromförderer", "Spark Gap":"Funkenstrecke",
    "Operational Transconductance Amplifier (OTA)":"Transkonduktanzverstärker (OTA)",
    "Light Bulb":"Glühlampe", "Varactor":"Kapazitätsdiode", "Norton Amplifier":"Norton-Verstärker",
    "2-D Scope":"XY-Oszilloskop", "Technical / unlisted":"Technische Beispiele", "Other":"Sonstige",
}
# Authored notes refer to the pinned source file, not to VoltSim originals.
NOTES = {
    "ohms.txt": ("Ohmsches Gesetz", "Zwei Widerstände (100 Ω und 1 kΩ) an derselben variablen Spannungsquelle. Bei gleicher Spannung ist der Strom im 100-Ω-Zweig zehnmal größer.", "U = R · I; I₁/I₂ = 10 (bei U ≠ 0)."),
    "voltdivide.txt": ("Spannungsteiler", "Eine 10-V-Quelle speist zwei parallele Zweige mit je zwei bzw. vier 10-kΩ-Widerständen in Reihe.", "Je Widerstand 5 V bzw. 2,5 V; Zweigströme 0,5 mA und 0,25 mA."),
    "wheatstone.txt": ("Wheatstone-Brücke", "5 V Versorgung. Die beiden Teiler bestehen aus 200 Ω / 100 Ω und 400 Ω / 200 Ω. Das Verhältnis ist auf beiden Seiten gleich.", "Brückenspannung ideal 0 V; Teilspannungen 3,333 V und 1,667 V."),
    "filt-lopass.txt": ("RC-Tiefpass", "R = 187 Ω, C = 10 µF. Ausgang am Kondensator; eine gewobbelte Quelle variiert die Frequenz.", "τ = 1,87 ms; f₉ = 1/(2πRC) ≈ 85,1 Hz (Grenzfrequenz)."),
    "filt-hipass.txt": ("RC-Hochpass", "C = 10 µF in Reihe, R = 35 Ω gegen Masse. Ausgang über R; die Quellfrequenz wird variiert.", "τ = 0,35 ms; f_g ≈ 454,7 Hz."),
    "bandpass.txt": ("RLC-Bandpass", "Ein 250-Ω-Serienwiderstand speist einen LC-Parallelschwingkreis (0,5 H und 31,7 µF).", "Ideale Resonanzfrequenz 1/(2π√LC) ≈ 40,0 Hz."),
    "amp-invert.txt": ("Invertierender OPV", "Eingangswiderstand 1 kΩ, Rückkopplung 3 kΩ. Die Quelle erzeugt einen Sinus.", "Ideale lineare Verstärkung −3; Aussteuergrenzen beachten."),
    "amp-noninvert.txt": ("Nichtinvertierender OPV", "Rückkopplung 2 kΩ, Widerstand gegen Masse 1 kΩ. Sinus am nichtinvertierenden Eingang.", "Ideale lineare Verstärkung +3; Aussteuergrenzen beachten."),
    "555square.txt": ("NE555-Rechteckgenerator", "Timer mit 300-nF-Kondensator und Widerstandsnetzwerk. Beobachte Ausgang und Kondensatorspannung gemeinsam.", "Die Topologie ist nicht die klassische Zweier-Widerstands-Astabilschaltung; keine Standardformel ungeprüft anwenden."),
    "555pulsemod.txt": ("NE555-Pulsweitenmodulation", "Steuerspannung und Timer-RC-Netzwerk beeinflussen die Pulsdauer. Ausgang und Steuereingang sind im Beispiel als Messsignale vorgesehen.", "Tastgrad D = t_ein/T; die genaue Kennlinie ist modellabhängig."),
    "samplenhold.txt": ("Sample-and-Hold", "MOSFET-Schalter, Speicherkondensator und OPV-Puffer. Der Schalter koppelt das Eingangssignal zeitweise an den Kondensator.", "Haltephase: Spannung am Kondensator beobachten; Leckstrom und Schaltermodell bestimmen die Abweichung."),
    "deccounter.txt": ("Dezimalzähler", "Flipflops und Logik bilden einen Zähler mit Anzeige. Beobachte den Zustandswechsel beim Takt.", "Dezimaler Zählzyklus: Zustandsfolge 0 bis 9."),
    "local:dc-divider.txt": ("DC-Spannungsteiler", "10 V an zwei 1-kΩ-Widerständen in Reihe.", "5 V und 5 mA je Widerstand."),
    "local:rc-charge.txt": ("RC-Ladevorgang", "5 V laden einen 100-µF-Kondensator über 1 kΩ.", "τ = 100 ms; U_C(τ) ≈ 3,161 V."),
    "local:ac-rms.txt": ("AC-Sinus 50 Hz", "Ein Sinus mit 10 V Spitzenspannung liegt an 1 kΩ.", "U_eff ≈ 7,071 V; I_eff ≈ 7,071 mA; P = 50 mW."),
}
ELEMENT_DE = {"r":"Widerstand","c":"Kondensator","l":"Spule","d":"Diode","v":"Spannungsquelle",
              "w":"Leitung","rw":"Geroutete Leitung","g":"Masse","s":"Schalter","a":"Operationsverstärker",
              "f":"MOSFET","t":"Bipolartransistor","j":"JFET","R":"Spannungsschiene","165":"NE555",
              "172":"Variable Spannungsquelle","170":"Wobbelquelle"}
def load_german_catalog(src):
    """Use exactly the pinned native locale plus our reviewed overrides."""
    path = src / "locale/locale_de.txt"
    locale = {}
    if path.is_file():
        for line in path.read_text(encoding="utf-8").splitlines():
            match = re.fullmatch(r'"([^"]+)"="(.*)"', line)
            if match:
                locale[match[1]] = match[2]
    locale.update(json.loads((ROOT / "scripts/german-overrides.json").read_text(encoding="utf-8")))
    return locale

def describe(item, locale=None):
    note = NOTES.get(item["id"])
    locale = locale or {}
    cat = [CATEGORY_DE.get(x, locale.get(x,x)) for x in item["category"]]
    title = note[0] if note else locale.get(item["title"], item["title"])
    parts = [{"label":label,"count":item["recordCounts"][code]} for code,label in ELEMENT_DE.items() if code in item["recordCounts"]]
    return {"categoryDE":cat,"titleDE":title,
            "descriptionDE":note[1] if note else "Beispiel aus der Kategorie " + " / ".join(cat) + ": " + title + ".",
            "expectedDE":note[2] if note else "",
            "noteKind":"specific" if note else "category",
            "recordInventory":parts,
            "inventoryScope":"XML-Datensätze einschließlich Modellinhalten" if item["format"]=="xml" else "Text-Datensätze, keine vollständige Bauteilliste"}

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
    locale = load_german_catalog(src)
    for item in items:
        item.update(describe(item, locale))
        for entry in item["menuEntries"]:
            entry["titleDE"] = locale.get(entry["title"], entry["title"])
            entry["categoryDE"] = [CATEGORY_DE.get(x, locale.get(x,x)) for x in entry["category"]]
    if (src / "locale/locale_de.txt").is_file():
        missing = [item["title"] for item in items if item["id"] not in NOTES and item["title"] not in locale]
        missing += [entry["title"] for item in items for entry in item["menuEntries"] if entry["title"] not in locale]
        if missing:
            raise ValueError("Fehlende deutsche Beispieltitel: " + ", ".join(sorted(set(missing))))
    return {"version": 1, "upstreamCommit": revision, "upstreamFiles": len(files),
            "upstreamMenuEntries": sum(map(len, menu.values())), "upstreamListedFiles": len(menu),
            "unlistedFiles": sorted(names - set(menu)), "items": items}

if __name__ == "__main__":
    dist = ROOT / "dist"
    result = generate(ROOT / ".engine/ts/public", dist, (ROOT / "upstream.lock").read_text().strip())
    (dist / "example-catalog.json").write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Catalog: {result['upstreamFiles']} upstream files, {result['upstreamMenuEntries']} menu entries, {len(result['items'])} total")
