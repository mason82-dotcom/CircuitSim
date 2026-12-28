#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
BASE="$(cat upstream.lock)"
[[ "$BASE" =~ ^[0-9a-f]{40}$ ]] || { echo "Ungültiger Upstream-Commit" >&2; exit 1; }
for cmd in git node npm python3; do command -v "$cmd" >/dev/null; done
node --test tests/*.test.mjs
if [[ ! -e .engine ]]; then
  git clone --no-checkout https://github.com/pfalstad/circuitjs1.git .engine
fi
[[ -d .engine/.git ]] || { echo ".engine ist kein Git-Checkout" >&2; exit 1; }
[[ "$(git -C .engine remote get-url origin)" == https://github.com/pfalstad/circuitjs1.git ]] || { echo "Unerwarteter Upstream" >&2; exit 1; }
git -C .engine fetch origin "$BASE"
git -C .engine checkout --detach "$BASE"
[[ "$(git -C .engine rev-parse HEAD)" == "$BASE" ]]
# Remove the optional external Dropbox script and the upstream manifest reference.
# These are local build modifications; source and patch are reproducible.
python3 - <<'PY'
from pathlib import Path
p=Path('.engine/ts/circuitjs.html')
s=p.read_text()
s='\n'.join(line for line in s.splitlines() if 'www.dropbox.com/static/api/2/dropins.js' not in line and 'href="/circuit/manifest.json"' not in line)+'\n'
p.write_text(s)
PY
(cd .engine/ts && npm ci && npm test && npm run build)
test -f .engine/ts/dist/circuitjs.html
# Avoid stale assets in the generated offline cache. dist is owned by this build.
rm -rf -- "$ROOT/dist"
mkdir -p dist
cp -a .engine/ts/dist/. dist/
install -m 0644 web/index.html web/*.mjs dist/
mkdir -p dist/examples
cp -a web/examples/. dist/examples/
install -m 0644 .engine/COPYING.txt dist/COPYING.txt
install -m 0644 COPYING dist/COPYING-CircuitSim.txt
printf '%s\n' "$BASE" > dist/upstream-commit.txt
python3 scripts/offline.py
echo 'Build fertig: bash scripts/serve.sh'
