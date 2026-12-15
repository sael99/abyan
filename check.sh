#!/usr/bin/env bash
set -euo pipefail
pkg=org.abyan.correspondence.compose
case "$(adb get-serialno)" in emulator-*) ;; *) echo "Dedicated emulator required";exit 1;; esac
adb install -g probe.apk
adb shell pm grant "$pkg" android.permission.POST_NOTIFICATIONS
adb shell input keyevent KEYCODE_WAKEUP
adb shell wm dismiss-keyguard
adb shell am start -W -n "$pkg/.Standard" >/dev/null
# Require real, newly received data messages. Only emit known fixture markers.
python3 qa.py init
