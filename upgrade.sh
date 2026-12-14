set -eu
old=c89ddbfcf29197abd9d95f76fe34c1946abb8387
curl -fsSL --retry 3 "https://raw.githubusercontent.com/sael99/abyan/$old/downloads/abyan-compose-rc.apk" -o base.apk
echo '4bdc6b35882fb7b9073db4d64a46c064ae42c0195a7ab911c0c96db22bd8bd41  downloads/abyan-compose-rc.apk' | sha256sum -c
echo 'f2926f07d9fc6b05f79cdf8589993b72653bd4dc01783ecdfa2985da3dda67ef  base.apk'|sha256sum -c
adb install base.apk
adb shell am start -W -n org.abyan.correspondence.compose/.Standard
sleep 6
adb install -r downloads/abyan-compose-rc.apk
adb shell dumpsys package org.abyan.correspondence.compose |grep -F 'versionCode=12'
echo 'PASS signed in-place update 1.6.1 to 1.6.2'
python3 test/mobile-web/compose_directory.py
python3 android-compose/checks/offline_smoke.py --signed
