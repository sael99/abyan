set -eu
bash restore.sh
adb install base.apk
adb shell am start -W -n org.abyan.correspondence.compose/.Standard
sleep 8
adb install -r abyan-1.6-release.apk
adb shell dumpsys package org.abyan.correspondence.compose |grep -F 'versionCode=10'
echo 'PASS signed in-place update 1.5.1 to 1.6'
python3 test/mobile-web/compose_directory.py
python3 android-compose/checks/offline_smoke.py --signed
