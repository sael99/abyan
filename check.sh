set -eu
curl -fsSL --retry 3 'https://raw.githubusercontent.com/sael99/abyan/440b643715f294d7217ca0b3814e98f1a638e35a/downloads/abyan-compose-debug.apk' -o base.apk
python3 - <<'PY'
import json, hashlib, pathlib
read=lambda p:pathlib.Path(p).read_bytes()
files=[read("base.apk"),read("patch.bin")]
assert hashlib.sha256(files[0]).hexdigest()=="25551f3c67190e3771242d8a73ea85b6ed8e39d65437914a5544abac1f52f5f0"
data=b"".join(files[n][i:i+l] for n,i,l in json.loads(read("segments.json")))
assert hashlib.sha256(data).hexdigest()=="baa86683bf7ffab14ef0d684fe9a95d587e2646de6e448a3171ede0f946ecef0"
pathlib.Path("probe.apk").write_bytes(data)
PY
set -eu
adb install -g probe.apk
adb shell pm list packages | grep -F 'package:com.google.android.gms'
adb logcat -c
adb shell svc wifi enable
adb shell svc data enable
sleep 15
adb shell am start -n org.abyan.correspondence.compose/.Standard
for i in $(seq 1 180); do
  if adb logcat -d -s AbyanProbe | grep -q SUBSCRIBED; then break; fi
  sleep 2
done
adb shell pidof org.abyan.correspondence.compose || true
adb logcat -d | grep -oE "FATAL EXCEPTION|SERVICE_NOT_AVAILABLE|AUTHENTICATION_FAILED|MISSING_INSTANCEID_SERVICE|INTERNAL_SERVER_ERROR|FIS_AUTH_ERROR|FirebaseApp initialization successful|UnknownHostException|SSLHandshakeException|TOO_MANY_REGISTRATIONS|FirebaseInstallationsException" |sort |uniq -c || true
adb logcat -d -s AbyanProbe | grep -E 'SUBSCRIBED|FAILED' | cut -c1-120 || true
adb logcat -d -s AbyanProbe | grep -q SUBSCRIBED
echo "PASS: test emulator subscribed"
adb shell input keyevent HOME
for i in $(seq 1 140); do
  if adb shell dumpsys notification | grep 'NotificationRecord(' | grep 'org.abyan.correspondence.compose' | grep -q 'abyan_phase4_receipt'; then
    echo "PASS: Android posted the expected notification from FCM"
    exit 0
  fi
  sleep 3
done
echo 'No matching Android notification'
exit 1
