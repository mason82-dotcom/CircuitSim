#!/usr/bin/env python3
"""Check exact packaged offline assets, Android package metadata and permission policy."""
import hashlib
import json
import re
import sys
import zipfile
from pathlib import Path

PACKAGE = "io.github.mason82dotcom.circuitsim"
ASSET_ROOT = "assets/site/"

def verify(apk, dist, badging):
    apk, dist = Path(apk), Path(dist)
    expected = {ASSET_ROOT+p.relative_to(dist).as_posix():p for p in dist.rglob("*") if p.is_file()}
    required = {ASSET_ROOT+n for n in ("index.html","circuitjs.html","examples/dc-divider.txt","instruments.mjs","projects.mjs","tools.mjs","COPYING.txt")}
    if not required <= expected.keys():
        raise ValueError(f"Missing required build files: {sorted(required-expected.keys())}")
    with zipfile.ZipFile(apk) as z:
        names = [n for n in z.namelist() if not n.endswith("/")]
        if len(set(names)) != len(names):
            raise ValueError("Duplicate APK entries")
        actual = {n for n in names if n.startswith(ASSET_ROOT)}
        if actual != expected.keys():
            raise ValueError(f"Asset mismatch: missing={sorted(expected.keys()-actual)} extra={sorted(actual-expected.keys())}")
        for name,path in sorted(expected.items()):
            if hashlib.sha256(z.read(name)).digest() != hashlib.sha256(path.read_bytes()).digest():
                raise ValueError(f"Changed packaged asset: {name}")
        if "AndroidManifest.xml" not in names or not any(re.fullmatch(r"classes(?:[0-9]+)?\.dex",n) for n in names):
            raise ValueError("APK manifest or executable classes missing")
    if not re.search(r"^package: name='"+re.escape(PACKAGE)+r"'",badging,re.M):
        raise ValueError("Unexpected package ID")
    if not re.search(r"^targetSdkVersion:'37'$",badging,re.M):
        raise ValueError("Unexpected target SDK")
    if not re.search(r"^(?:sdkVersion|minSdkVersion):'26'$",badging,re.M):
        raise ValueError("Unexpected minimum SDK")
    forbidden = {"android.permission.INTERNET","android.permission.MANAGE_EXTERNAL_STORAGE","android.permission.READ_EXTERNAL_STORAGE","android.permission.WRITE_EXTERNAL_STORAGE"}
    permissions = set(re.findall(r"^uses-permission[^:]*: name='([^']+)'",badging,re.M))
    if permissions & forbidden:
        raise ValueError(f"Unexpected permissions: {sorted(permissions & forbidden)}")
    return {"package":PACKAGE,"targetSdk":37,"minSdk":26,"assetCount":len(expected),"assetBytes":sum(p.stat().st_size for p in expected.values()),"apkBytes":apk.stat().st_size,"apkSha256":hashlib.sha256(apk.read_bytes()).hexdigest(),"permissions":sorted(permissions),"assetContentVerified":True}

if __name__ == "__main__":
    try:
        print(json.dumps(verify(sys.argv[1],sys.argv[2],Path(sys.argv[3]).read_text()),indent=2))
    except (OSError,ValueError,IndexError,zipfile.BadZipFile) as exc:
        sys.exit(f"APK verification FAILED: {exc}")
