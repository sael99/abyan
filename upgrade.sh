set -eu
url=https://raw.githubusercontent.com/sael99/abyan
curl -fsSL --retry 3 "$url/6ba22e70f8827360f987a7189e1ad9e2dcfdf803/downloads/abyan-compose-rc.apk" -o previous.apk
curl -fsSL --retry 3 "$url/fc7af36bf6725aaefdf7018a4e70980d663b3cf9/downloads/abyan-compose-rc.apk" -o current.apk
echo '5337c3edde845d9f435ccb9b81e19ac1dbaa179d0a5fd773e82d42f61fbe1df0  previous.apk' |sha256sum -c -
echo '2d6d2a29ddece5d59217bbdea24379284b5bfdfebce0e2077e2fab33a235f003  current.apk'|sha256sum -c -
adb install previous.apk
adb shell am start -W -n org.abyan.correspondence.compose/.Standard
sleep 8
adb install -r current.apk
adb shell dumpsys package org.abyan.correspondence.compose |grep -F 'versionCode=8'
echo 'PASS signed in-place update 1.4 to 1.5'
python3 directory.py
python3 offline_smoke.py --signed
