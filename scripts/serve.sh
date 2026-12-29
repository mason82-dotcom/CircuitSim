#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
[[ -f "$ROOT/dist/index.html" && -f "$ROOT/dist/circuitjs.html" ]] || { echo 'Zuerst bash scripts/build.sh ausführen' >&2; exit 1; }
PORT=${PORT:-8080}
BIND=${BIND:-127.0.0.1}
echo "http://$BIND:$PORT/"
exec python3 -m http.server "$PORT" --bind "$BIND" --directory "$ROOT/dist"
