#!/usr/bin/env bash
set -euo pipefail
export ANDROID_HOME="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-/usr/local/lib/android/sdk}}"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
SDKMANAGER="$(command -v sdkmanager || true)"
if [[ -z "$SDKMANAGER" ]]; then
  for candidate in "$ANDROID_HOME"/cmdline-tools/latest/bin/sdkmanager "$ANDROID_HOME"/cmdline-tools/*/bin/sdkmanager; do
    [[ -x "$candidate" ]] && { SDKMANAGER="$candidate"; break; }
  done
fi
[[ -x "$SDKMANAGER" ]] || { echo "Android SDK command-line tools missing" >&2; exit 1; }
AVDMANAGER="$(dirname "$SDKMANAGER")/avdmanager"
export SDKMANAGER AVDMANAGER
if [[ "${1:-}" == platform ]]; then
  "$SDKMANAGER" --version
  "$SDKMANAGER" --install --channel=0 "platform-tools" "platforms;android-37" "build-tools;36.0.0"
fi
