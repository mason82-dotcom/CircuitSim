#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p android-test-results
export SDK_EVIDENCE=android-test-results/sdk
source scripts/android-sdk.sh
API="${API:-37}"
case "$API" in 36|37|38) ;; *) exit 2;; esac
CHANNEL=0
[[ "$API" != 38 ]] || CHANNEL=3
"$SDKMANAGER" --sdk_root="$ANDROID_HOME" --list --channel="$CHANNEL" > android-test-results/sdk-packages.txt
# Choose only an exact numeric API image, or the official named Android 18 preview if listed.
IMAGE="$(awk -F'|' -v api="$API" '
 {gsub(/^[ \t]+|[ \t]+$/,"",$1); if($1=="system-images;android-"api";google_apis;x86_64" || $1=="system-images;android-"api".0;google_apis;x86_64") print $1}
 ' android-test-results/sdk-packages.txt | head -n1)"
if [[ -z "$IMAGE" && "$API" == 38 ]]; then
  IMAGE="$(awk -F'|' 'tolower($0) ~ /android 18/ {gsub(/^[ \t]+|[ \t]+$/,"",$1);if($1~/^system-images;[^;]+;google_apis;x86_64$/)print $1}' android-test-results/sdk-packages.txt | head -n1)"
fi
[[ -n "$IMAGE" ]] || { echo "No matching Android $API system image published in SDK repository"; exit 1; }
printf '%s\n' "$IMAGE" > android-test-results/image.txt
CLI_CHANNEL=()
[[ "$API" != 38 ]] || CLI_CHANNEL=(--canary)
if ! "$ANDROID_CLI" --no-metrics --sdk="$ANDROID_HOME" sdk install "${CLI_CHANNEL[@]}" platform-tools emulator "${IMAGE//;/\/}" 2>&1 | tee android-test-results/sdk/install.txt; then
  "$SDKMANAGER" --sdk_root="$ANDROID_HOME" --install --channel="$CHANNEL" "platform-tools" "emulator" "$IMAGE" 2>&1 | tee -a android-test-results/sdk/install.txt
fi
ADB="$ANDROID_HOME/platform-tools/adb"
EMULATOR="$ANDROID_HOME/emulator/emulator"
AVD="circuitsim-api-$API"
printf 'no\n' | "$AVDMANAGER" create avd --force --name "$AVD" --package "$IMAGE"
"$EMULATOR" -avd "$AVD" -no-window -no-audio -no-snapshot -no-boot-anim -gpu swiftshader_indirect -memory 3072 > android-test-results/emulator.log 2>&1 &
PID=$!
cleanup(){
  "$ADB" logcat -d > android-test-results/logcat.txt 2>&1 || true
  "$ADB" exec-out screencap -p > android-test-results/screenshot.png 2>/dev/null || true
  "$ADB" emu kill >/dev/null 2>&1 || true
  kill "$PID" 2>/dev/null || true
}
trap cleanup EXIT
timeout 240 "$ADB" wait-for-device
for i in {1..120}; do
  [[ "$("$ADB" shell getprop sys.boot_completed | tr -d '\r')" != 1 ]] || break
  sleep 2
done
[[ "$("$ADB" shell getprop sys.boot_completed | tr -d '\r')" == 1 ]]
"$ADB" shell getprop > android-test-results/device-properties.txt
ACTUAL="$("$ADB" shell getprop ro.build.version.sdk | tr -d '\r')"
[[ "$ACTUAL" == "$API" ]] || { echo "Expected API $API, got $ACTUAL"; exit 1; }
"$ADB" shell input keyevent 82
"$ADB" shell dumpsys webviewupdate > android-test-results/webview.txt
"$ADB" install -r apks/app/app-debug.apk
"$ADB" shell dumpsys package io.github.mason82dotcom.circuitsim > android-test-results/package.txt
grep -q 'targetSdk=37' android-test-results/package.txt
"$ADB" shell pm clear io.github.mason82dotcom.circuitsim
TEST_APK="$(find apks/test -name '*.apk' -print -quit)"
[[ -n "$TEST_APK" ]]
"$ADB" install -r "$TEST_APK"
# The system connectivity service owns AIRPLANE_MODE; shell cannot send the
# protected broadcast directly on recent Android versions.
"$ADB" shell cmd connectivity airplane-mode enable
"$ADB" shell svc wifi disable
"$ADB" shell svc data disable
# The mobile_data preference can remain 1 with the modem disabled.
# Check the actual default network and routes, not only the saved preference.
offline_ready=false
for attempt in {1..30}; do
  AIRPLANE="$("$ADB" shell settings get global airplane_mode_on | tr -d '\r')"
  WIFI="$("$ADB" shell settings get global wifi_on | tr -d '\r')"
  DATA="$("$ADB" shell settings get global mobile_data | tr -d '\r')"
  "$ADB" shell dumpsys connectivity > android-test-results/connectivity.txt
  "$ADB" shell ip -4 route show > android-test-results/ip-routes.txt
  "$ADB" shell ip -6 route show > android-test-results/ip6-routes.txt
  if [[ "$AIRPLANE" == 1 && "$WIFI" == 0 ]] &&
      grep -Eq '^Active default network: (none|null)[[:space:]]*$' android-test-results/connectivity.txt &&
      ! grep -Eq '^default[[:space:]]' android-test-results/ip-routes.txt android-test-results/ip6-routes.txt; then
    offline_ready=true
    break
  fi
  sleep 1
done
printf 'airplane_mode_on=%s\nwifi_on=%s\nmobile_data_preference=%s\n' "$AIRPLANE" "$WIFI" "$DATA" | tee android-test-results/offline-state.txt
"$ADB" shell cmd connectivity airplane-mode >> android-test-results/offline-state.txt
grep '^Active default network:' android-test-results/connectivity.txt || true
[[ "$offline_ready" == true ]] || { echo "Offline state not confirmed; refusing to run acceptance tests" >&2; exit 1; }
echo "PASS airplane mode, Wi-Fi off, no active default network or default routes"
"$ADB" logcat -c
timeout 600 "$ADB" shell am instrument -w -r io.github.mason82dotcom.circuitsim.test/androidx.test.runner.AndroidJUnitRunner | tee android-test-results/instrumentation.txt
grep -Eq '^OK \(([3-9]|[1-9][0-9]+) tests?\)' android-test-results/instrumentation.txt
! grep -Eq 'FAILURES!!!|INSTRUMENTATION_FAILED|Process crashed' android-test-results/instrumentation.txt
