set -eu
pkg=org.abyan.correspondence.compose
apk=downloads/abyan-compose-rc.apk
echo 'cf476796ac3d895ea7241af9f66f605f229206efe46571a520e5683cc6f3c82f  downloads/abyan-compose-rc.apk' | sha256sum -c
"$ANDROID_HOME/build-tools/35.0.1/apksigner" verify --print-certs "$apk" | grep d90767949e81fefd3a0b6f200be620662838f18a8c44c3acf29c0922f0271027
adb install "$apk"
adb shell dumpsys package "$pkg" | grep versionCode=13
adb shell dumpsys package "$pkg" | grep PushService
echo PASS installed
adb shell input keyevent KEYCODE_WAKEUP
adb shell wm dismiss-keyguard
if ! python3 test/mobile-web/compose_directory.py; then
  adb shell dumpsys activity activities | grep -m 2 ResumedActivity || true
  adb shell uiautomator dump /sdcard/qa.xml || true
  adb exec-out cat /sdcard/qa.xml | python3 -c "import sys,xml.etree.ElementTree as ET; print([(x.get('package'), x.get('text','')[:50]) for x in ET.fromstring(sys.stdin.buffer.read()).iter('node') if x.get('text')][:8])"
  adb logcat -d -b crash | tail -15
  exit 1
fi
python3 android-compose/checks/offline_smoke.py --signed
