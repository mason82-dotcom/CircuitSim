#!/usr/bin/env python3
"""Translate only display text in bundled examples; never edit electrical data."""
from pathlib import Path
import collections
import hashlib
import json
import re
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
RULES = json.loads((ROOT / "scripts/example-annotations-de.json").read_text(encoding="utf-8"))
TRANSLATIONS = RULES["translations"]
KEEP = set(RULES["technical"])
ESCAPES = {"n":"\n","r":"\r","s":" ","p":"+","q":"=","h":"#","a":"&","\\":"\\"}
NUM = re.compile(r"[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?\Z")
ATTRS = {"x": {"te"}, "o": {"x"}, "adj": {"st"}, "174": {"sl"}, "172": {"st"}, "clm":{"if"}}
# Only display attributes above. In particular adj.en is an unlocalized
# parameter lookup key, ln.te is a net name, and model IDs are not text.
PREFIX = {"x":7, "&":5, "38":5, "174":8, "172":12}

def decode(s):
    if s == r"\0":
        return ""
    return re.sub(r"\\(.)", lambda m: ESCAPES.get(m[1], m[1]), s)

def encode(s):
    rev = {v:"\\"+k for k,v in ESCAPES.items()}
    return "".join(rev.get(c,c) for c in s) if s else r"\0"

def sha(raw):
    return hashlib.sha256(raw).hexdigest()

def translate(s, report, kind):
    if s in TRANSLATIONS:
        result = TRANSLATIONS[s]
    elif s in KEEP or not s:
        result = s
    else:
        raise ValueError(f"Unreviewed example display text ({kind}): {s!r}")
    report["reviewed"] += 1
    if result != s:
        report["changed"] += 1
        report["kinds"][kind] += 1
    return result

def xml_parser():
    return ET.XMLParser(target=ET.TreeBuilder(insert_comments=True, insert_pis=True))

def instruction(text, report):
    # The ALU display has human-readable Boolean words; the TD4 tables use
    # conventional assembly mnemonics. Preserve lookup keys and expressions.
    if not text:
        return text
    parts=[]
    for line in text.splitlines(keepends=True):
        key, sep, body = line.partition("=")
        if sep:
            if "{" not in body and body.lstrip().startswith("F = "):
                result=re.sub(r"\b(or|xor|and)\b",lambda m:{"or":"ODER","xor":"XOR","and":"UND"}[m[0]],body)
            else:
                result=body
            report["reviewed"] += 1
            if result!=body:
                report["changed"]+=1
                report["kinds"]["instruction"]+=1
            parts.append(key+sep+result)
        else:
            parts.append(line)
    return "".join(parts)

def xml_localize(raw, report):
    root=ET.fromstring(raw, parser=xml_parser())
    for e in root.iter():
        for k in ATTRS.get(e.tag, set()):
            if k in e.attrib:
                old=e.attrib[k]
                e.attrib[k]=translate(old,report,e.tag+"."+k)
        if e.tag=="ins":
            e.text=instruction(e.text,report)
    if not report["changed"]:
        return raw
    # ET preserves all element/attribute values outside the selected display
    # fields. Reparse and compare the entire semantic XML tree, including
    # model contents, ROMs, wire routes, and numeric attributes.
    out=ET.tostring(root, encoding="utf-8", xml_declaration=raw.lstrip().startswith(b"<?xml"))
    if raw.endswith(b"\n"):
        out+=b"\n"
    check=ET.fromstring(out, parser=xml_parser())
    if ET.tostring(check)!=ET.tostring(root):
        raise ValueError("Localized XML roundtrip differs from intended tree")
    return out

def legacy_localize(raw, report):
    text=raw.decode("utf-8-sig")
    out=[]
    for line in text.splitlines(keepends=True):
        body=line.rstrip("\r\n")
        ending=line[len(body):]
        tokens=body.split()
        if not tokens:
            out.append(line)
            continue
        code=tokens[0]
        if code=="!":
            # CustomLogicModel: name, flags, input list, output list,
            # info text, rules. The name, pins and truth table are untouched.
            fields=list(re.finditer(r"\S+",body))
            if len(fields)!=7:
                raise ValueError("Unexpected custom logic model record")
            match=fields[5]
            old=decode(match[0])
            new=translate(old,report,"custom-logic-info")
            out.append(body[:match.start()]+(encode(new) if new!=old else match[0])+body[match.end():]+ending)
            continue
        if code=="o":
            # Pinned legacy ScopeSerializer: display text follows numeric
            # settings/plot tuples. The first seven fields are mandatory.
            # Only replace an exact reviewed text suffix, never a plot tuple.
            if len(tokens)<8:
                out.append(line)
                continue
            idx=next((i for i in range(7,len(tokens)) if not NUM.fullmatch(tokens[i])),None)
            if idx is None:
                out.append(line)
                continue
            if not all(NUM.fullmatch(t) for t in tokens[1:idx]):
                raise ValueError("Unrecognized legacy scope numeric prefix")
            n=idx
        elif code in PREFIX:
            n=PREFIX[code]
            if len(tokens)<=n:
                out.append(line)
                continue
            if not all(NUM.fullmatch(t) for t in tokens[1:n]):
                raise ValueError("Unrecognized display record numeric prefix")
        else:
            out.append(line)
            continue
        fields=list(re.finditer(r"\S+",body))
        start=fields[n].start()
        suffix=body[start:]
        escaped=code in {"o","38","&"} or (code=="x" and int(tokens[5])&4)
        old=decode(suffix) if escaped else re.sub(r"%2[bB]","+",suffix)
        new=translate(old,report,"legacy-"+code)
        if new==old:
            out.append(line)
            continue
        replacement=encode(new) if escaped else new.replace("+","%2b")
        out.append(body[:start]+replacement+ending)
    result="".join(out).encode("utf-8")
    if raw.startswith(b"\xef\xbb\xbf"):
        result=b"\xef\xbb\xbf"+result
    return result

def localize(raw):
    report={"reviewed":0,"changed":0,"kinds":collections.Counter()}
    result=xml_localize(raw,report) if raw.decode("utf-8-sig").lstrip().startswith("<") else legacy_localize(raw,report)
    # No changes are permitted to files without a translated display field.
    if (result!=raw) != bool(report["changed"]):
        raise ValueError("Unexpected example mutation")
    return result,report

def main():
    dist=ROOT/"dist"
    src=ROOT/".engine/ts/public"
    path=dist/"example-catalog.json"
    catalog=json.loads(path.read_text(encoding="utf-8"))
    results=[]
    for item in catalog["items"]:
        dest=dist/item["path"]
        raw=dest.read_bytes()
        if sha(raw)!=item["sha256"]:
            raise ValueError("Source hash mismatch: "+item["id"])
        if item["source"]=="CircuitJS1" and (src/"circuits"/item["id"]).read_bytes()!=raw:
            raise ValueError("Pinned example differs: "+item["id"])
        try:
            localized,report=localize(raw)
        except ValueError as exc:
            raise ValueError(item["id"]+": "+str(exc)) from exc
        item["originalSha256"]=item["sha256"]
        item["originalBytes"]=item["bytes"]
        item["sha256"]=sha(localized)
        item["bytes"]=len(localized)
        item["annotationLanguage"]="de"
        item["annotationReview"]=dict(report)
        dest.write_bytes(localized)
        results.append({"id":item["id"],"originalSha256":sha(raw),"localizedSha256":sha(localized),**report})
    catalog["annotationLocalization"]={"language":"de","files":len(results),"changedFiles":sum(r["changed"]>0 for r in results),"reviewed":sum(r["reviewed"] for r in results),"changed":sum(r["changed"] for r in results)}
    path.write_text(json.dumps(catalog,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print("German example localization: "+json.dumps(catalog["annotationLocalization"],ensure_ascii=False))

if __name__=="__main__":
    main()
