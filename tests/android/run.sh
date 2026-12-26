#!/usr/bin/env bash
# Tests the app on the running emulator:
#   tests/android/run.sh test.apk twin.apk [release.apk]
# The first has to be built with DERNY_TEST=1, so that the test can look inside. So does the second, together with
# DERNY_TWIN=1: it is another app for Android and plays the COROS app. The third is installed over the first at the end.
set -uo pipefail
out=tests/android/out
mkdir -p "$out"
adb logcat -c
adb logcat > "$out/logcat.txt" &
log=$!
python3 tests/android/kickr.py > "$out/kickr.txt" 2>&1 &
kickr=$!
for _ in $(seq 40); do curl -sf http://127.0.0.1:9100/state > /dev/null && break; sleep 1; done
adb install -r "$1" && node tests/android/ride.mjs "$2" "${3:-}"
result=$?
kill $kickr $log
if grep -A2 "FATAL EXCEPTION" "$out/logcat.txt" | grep -q "Process: io.github.klatsch187.derny"; then
  echo "The app crashed."
  result=1
fi
if [ $result -ne 0 ]; then
  echo "--- KICKR"; tail -40 "$out/kickr.txt"
  echo "--- Android"; grep -iE "derny|AndroidRuntime|FATAL|BluetoothLe|Capacitor|bt_btif|GattService" "$out/logcat.txt" | tail -120
fi
exit $result
