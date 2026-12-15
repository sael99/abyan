set -eu
pkg=org.abyan.correspondence.compose
apk=downloads/abyan-compose-rc.apk
echo 'cf476796ac3d895ea7241af9f66f605f229206efe46571a520e5683cc6f3c82f  downloads/abyan-compose-rc.apk' | sha256sum -c
"$ANDROID_HOME/build-tools/35.0.1/apksigner" verify --print-certs "$apk" | grep d90767949e81fefd3a0b6f200be620662838f18a8c44c3acf29c0922f0271027
adb install "$apk"
adb shell dumpsys package "$pkg" | grep versionCode=13
adb shell dumpsys package "$pkg" | grep PushService
echo PASS installed
python3 test/mobile-web/compose_directory.py
python3 android-compose/checks/offline_smoke.py --signed
