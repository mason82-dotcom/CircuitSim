#!/usr/bin/env python3
"""Generate a content-addressed, complete static offline cache for this build."""
import hashlib
import json
from pathlib import Path
from urllib.parse import quote

root = Path(__file__).resolve().parents[1]
dist = root / "dist"
template = (root / "web/service-worker.template.js").read_text(encoding="utf-8")
paths = sorted(p for p in dist.rglob("*") if p.is_file() and p.relative_to(dist).as_posix() != "service-worker.js")
assert (dist / "index.html").is_file() and (dist / "circuitjs.html").is_file()
digest = hashlib.sha256(template.encode())
urls = []
for p in paths:
    name = p.relative_to(dist).as_posix()
    digest.update(name.encode() + b"\0" + hashlib.sha256(p.read_bytes()).digest())
    urls.append("./" + quote(name, safe="/"))
version = digest.hexdigest()[:24]
(dist / "service-worker.js").write_text(template.replace("__VERSION__", version).replace("__ASSETS__", json.dumps(urls, ensure_ascii=True)), encoding="utf-8")
print(f"Offline cache: {len(urls)} files, version {version}")
