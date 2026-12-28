#!/usr/bin/env python3
"""Verify exact installed base SDK and build-tools, not merely install exit status."""
from pathlib import Path
import sys

def verify(root):
    root = Path(root)
    platform = root / "platforms" / "android-37.0"
    jar = platform / "android.jar"
    signer = root / "build-tools" / "37.0.0" / "apksigner"
    if not jar.is_file() or jar.stat().st_size == 0:
        raise ValueError(f"Missing SDK jar: {jar}")
    if not signer.is_file() or not signer.stat().st_mode & 0o111:
        raise ValueError(f"Missing executable: {signer}")
    props = dict(line.split("=", 1) for line in (platform / "source.properties").read_text().splitlines() if "=" in line)
    props = {k.strip():v.strip() for k,v in props.items()}
    if props.get("AndroidVersion.ApiLevel") not in {"37", "37.0"}:
        raise ValueError(f"Unexpected API level: {props.get('AndroidVersion.ApiLevel')}")
    if props.get("AndroidVersion.CodeName", "") or props.get("AndroidVersion.BetaVersion", "") or props.get("AndroidVersion.PreviewSdkInt", "0") != "0":
        raise ValueError("Preview SDK is not accepted")
    if props.get("AndroidVersion.IsBaseSdk", "true").lower() != "true":
        raise ValueError("Base SDK required")
    print(f"PASS installed stable Android SDK {props['AndroidVersion.ApiLevel']}, revision {props.get('Pkg.Revision')}; Build-Tools 37.0.0")

if __name__ == "__main__":
    try:
        verify(sys.argv[1])
    except (OSError, ValueError, IndexError) as exc:
        sys.exit(f"SDK verification FAILED: {exc}")
