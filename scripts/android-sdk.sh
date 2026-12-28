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
ANDROID_CLI="$TOOLS_DIR/bin/android"
[[ -x "$ANDROID_CLI" ]] || { echo "Pinned command-line tools lack Android CLI" >&2; exit 1; }
export ANDROID_CLI
"$ANDROID_CLI" --no-metrics --version | tee "$SDK_EVIDENCE/android-cli-version.txt"
if [[ "${1:-}" == platform ]]; then
  # Listing is diagnostic only: a CLI listing error must not prevent install.
  "$ANDROID_CLI" --no-metrics --sdk="$ANDROID_HOME" sdk list --all "platforms/*" 2>&1 | tee "$SDK_EVIDENCE/android-cli-packages.txt" || echo "CLI listing failed; continuing with exact stable package installation"
  "$SDKMANAGER" --sdk_root="$ANDROID_HOME" --list --channel=0 > "$SDK_EVIDENCE/packages-stable.txt" 2> "$SDK_EVIDENCE/sdkmanager-stderr.txt" || true
  grep -E 'platforms;android-37|build-tools;37' "$SDK_EVIDENCE/packages-stable.txt" || true
  cat "$SDK_EVIDENCE/sdkmanager-stderr.txt"
  # API 37 introduced minor-level SDK package names. Keep the requested 37.0,
  # never silently select a different major/minor or a preview channel.
  PLATFORM=platforms/android-37.0
  BUILD_TOOLS=build-tools/37.0.0
  if ! "$ANDROID_CLI" --no-metrics --sdk="$ANDROID_HOME" sdk install platform-tools "$PLATFORM" "$BUILD_TOOLS" 2>&1 | tee "$SDK_EVIDENCE/install.txt"; then
    echo "Android CLI install failed; trying the identical stable package IDs with legacy sdkmanager" | tee -a "$SDK_EVIDENCE/install.txt"
    "$SDKMANAGER" --sdk_root="$ANDROID_HOME" --install --channel=0 "platform-tools" "platforms;android-37.0" "build-tools;37.0.0" 2>&1 | tee -a "$SDK_EVIDENCE/install.txt"
  fi
  test -s "$ANDROID_HOME/platforms/android-37.0/android.jar"
  test -x "$ANDROID_HOME/build-tools/37.0.0/apksigner"
  cp "$ANDROID_HOME/platforms/android-37.0/source.properties" "$SDK_EVIDENCE/platform-source.properties"
  grep -E '^AndroidVersion.ApiLevel[[:space:]]*=[[:space:]]*37[[:space:]]*$' "$SDK_EVIDENCE/platform-source.properties"
fi
