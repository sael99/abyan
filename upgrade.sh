set -eu
old=54e8c69b8a5002445bdf4b09b6df58f058be4a3d
curl -fsSL --retry 3 "https://raw.githubusercontent.com/sael99/abyan/$old/downloads/abyan-compose-rc.apk" -o base.apk
echo 'cf476796ac3d895ea7241af9f66f605f229206efe46571a520e5683cc6f3c82f  downloads/abyan-compose-rc.apk' | sha256sum -c
echo '4bdc6b35882fb7b9073db4d64a46c064ae42c0195a7ab911c0c96db22bd8bd41  base.apk'|sha256sum -c
adb install base.apk
adb shell am start -W -n org.abyan.correspondence.compose/.Standard
sleep 6
adb install -r downloads/abyan-compose-rc.apk
adb shell dumpsys package org.abyan.correspondence.compose |grep -F 'versionCode=13'
echo 'PASS signed in-place update 1.6.2 to 1.6.3'
python3 test/mobile-web/compose_directory.py
python3 android-compose/checks/offline_smoke.py --signed
