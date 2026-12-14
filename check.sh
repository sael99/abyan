set -eu
node mock.cjs >mock.log 2>&1 &
server=$!
trap 'kill "$server" || true; cat mock.log' EXIT
curl -fsS --retry 5 --retry-connrefused --retry-delay 1 http://127.0.0.1:18443/ready
adb reverse tcp:18443 tcp:18443
adb install candidate.apk
python3 -u flow.py
