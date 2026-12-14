#!/usr/bin/env bash
set -eu
pkg=org.abyan.correspondence.compose
case "$(adb get-serialno)" in emulator-*) ;; *) echo "Dedicated emulator required";exit 1;; esac
adb install -g probe.apk
adb shell pm grant "$pkg" android.permission.POST_NOTIFICATIONS
adb shell am start -W -n "$pkg/.Standard" >/dev/null
logs() { adb logcat -d -v raw -s AbyanProbe:I | tr -d '\r'; }
wait_log() {
  local need="$1" n="$2" found
  for ((i=0;i<n;i++)); do
    found="$(logs)"
    if grep -q '^FAILED' <<<"$found"; then echo "FAIL probe reported failure";exit 1;fi
    if grep -Fxq "$need" <<<"$found"; then echo "PASS $need";return;fi
    sleep 2
  done
  echo "FAIL timeout waiting for $need";exit 1
}
records() { adb shell dumpsys notification | grep 'NotificationRecord(' | grep -F "$pkg" || true; }
check_pair() {
  local suffix="$1" state="$2" kind event
  for kind in letter citizen; do
    event="p15_${kind}_$suffix"
    wait_log "RECEIVED $event" 210
    wait_log "$state $event" 10
  done
}
visible() {
  local suffix="$1" snapshot
  for attempt in $(seq 1 15);do
    snapshot="$(records)"
    if grep -Fq "p15_letter_$suffix" <<<"$snapshot" && grep -Fq "p15_citizen_$suffix" <<<"$snapshot";then
      echo "PASS Android posted both $suffix notifications";return
    fi
    sleep 1
  done
  echo "FAIL Android missing notification $suffix";exit 1
}
wait_log SUBSCRIBED 120
adb shell input keyevent HOME
check_pair a POSTED
visible a
adb shell am start -W --activity-single-top -n "$pkg/.Standard" --ez probeSwitch true
wait_log SWITCHED 45
adb shell input keyevent HOME
for attempt in $(seq 1 15); do
  if ! records | grep -Eq 'p15_(letter|citizen)_a'; then break;fi
  sleep 1
done
if records | grep -Eq 'p15_(letter|citizen)_a';then echo 'FAIL stale notification after account change';exit 1;fi
echo "PASS old notifications dismissed"
check_pair old REJECTED
check_pair new POSTED
visible new
sleep 3
if logs | grep -Eq '^POSTED p15_(letter|citizen)_old|^FAILED';then echo "FAIL old notification accepted";exit 1;fi
if records | grep -Eq 'p15_(letter|citizen)_(old|a)';then echo 'FAIL stale record';exit 1;fi
echo 'PASS six FCM deliveries, switch, clearing and private binding isolation'


