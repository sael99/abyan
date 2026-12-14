set -eu
CI=true QA_PASSWORD=OnlyEphemeral16 node serve.mjs 39160 >api.log 2>&1 &
server=$!
trap 'kill "$server" || true; tail -30 api.log; tail -30 trace39160.ndjson || true' EXIT
for i in {1..50};do grep -q READY api.log && break;kill -0 "$server";sleep 1;done
grep READY api.log
adb reverse tcp:18443 tcp:39160
adb install candidate.apk
python3 -u flow.py
node -e 'let {letters,files}=require("./summary39160.json"); if(!letters.length||(process.env.QA_ATTACH=="1"&&!files.length))throw Error("Missing database evidence");console.log("PASS PostgreSQL",letters.length,files.length,files[0]?.bytes)'
