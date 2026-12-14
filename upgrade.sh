set -eu
old=306e624f86862ce656e73621733820ab3807dc79
curl -fsSL --retry 3 "https://raw.githubusercontent.com/sael99/abyan/$old/downloads/abyan-compose-rc.apk" -o base.apk
echo 'f2926f07d9fc6b05f79cdf8589993b72653bd4dc01783ecdfa2985da3dda67ef  downloads/abyan-compose-rc.apk' | sha256sum -c
echo '6f1ee597ff42b723d011a8b25c0bf5c2b87100a6de8ea3cb5c7b6c63bb6dc155  base.apk'|sha256sum -c
adb install base.apk
adb shell am start -W -n org.abyan.correspondence.compose/.Standard
sleep 6
adb install -r downloads/abyan-compose-rc.apk
adb shell dumpsys package org.abyan.correspondence.compose |grep -F 'versionCode=11'
echo 'PASS signed in-place update 1.6 to 1.6.1'
python3 test/mobile-web/compose_directory.py
python3 android-compose/checks/offline_smoke.py --signed
