#!/usr/bin/env bash
# Pinned Google command-line tools (Linux x86_64), independently of the runner's old SDK manager.
set -euo pipefail
export ANDROID_HOME="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-/usr/local/lib/android/sdk}}"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
TOOLS_ID=15859902
TOOLS_SHA=4e4c464f145a7512b57d088ac6c278c03c9eea610886b35a5e0804e74eedf583
TOOLS_DIR="$ANDROID_HOME/cmdline-tools/circuitsim-$TOOLS_ID"
SDK_EVIDENCE="${SDK_EVIDENCE:-android-sdk-results}"
mkdir -p "$SDK_EVIDENCE"
if [[ ! -x "$TOOLS_DIR/bin/sdkmanager" ]]; then
  temp="$(mktemp -d)"
  curl --fail --location --retry 3 --connect-timeout 30 "https://dl.google.com/android/repository/commandlinetools-linux-${TOOLS_ID}_latest.zip" -o "$temp/tools.zip"
  printf '%s  %s\n' "$TOOLS_SHA" "$temp/tools.zip" | sha256sum --check
  unzip -q "$temp/tools.zip" -d "$temp/extract"
  mkdir -p "$(dirname "$TOOLS_DIR")"
  mv "$temp/extract/cmdline-tools" "$TOOLS_DIR"
  rm -rf "$temp"
fi
SDKMANAGER="$TOOLS_DIR/bin/sdkmanager"
AVDMANAGER="$TOOLS_DIR/bin/avdmanager"
export SDKMANAGER AVDMANAGER
"$SDKMANAGER" --version | tee "$SDK_EVIDENCE/sdkmanager-version.txt"
if [[ "${1:-}" == platform ]]; then
  "$SDKMANAGER" --sdk_root="$ANDROID_HOME" --list --channel=0 > "$SDK_EVIDENCE/packages-stable.txt" 2> "$SDK_EVIDENCE/sdkmanager-stderr.txt"
  if ! awk -F'|' '{gsub(/^[ \t]+|[ \t]+$/,"",$1); if($1=="platforms;android-37")found=1} END{exit !found}' "$SDK_EVIDENCE/packages-stable.txt"; then
    "$SDKMANAGER" --sdk_root="$ANDROID_HOME" --list --channel=3 > "$SDK_EVIDENCE/packages-all-channels.txt" 2>&1 || true
    echo "Stable SDK 37 is not exposed by the SDK repository. No downgrade or preview substitution." >&2
    exit 37
  fi
  "$SDKMANAGER" --sdk_root="$ANDROID_HOME" --install --channel=0 "platform-tools" "platforms;android-37" "build-tools;36.0.0" 2>&1 | tee "$SDK_EVIDENCE/install.txt"
  test -s "$ANDROID_HOME/platforms/android-37/android.jar"
  cp "$ANDROID_HOME/platforms/android-37/source.properties" "$SDK_EVIDENCE/platform-source.properties"
fi
