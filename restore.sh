set -eu
curl -fsSL --retry 3 'https://raw.githubusercontent.com/sael99/abyan/6ba22e70f8827360f987a7189e1ad9e2dcfdf803/downloads/abyan-compose-debug.apk' -o base.apk
python3 - <<'PY'
from pathlib import Path
import json,hashlib
files=[Path(n).read_bytes() for n in ('base.apk','patch.bin')]
assert hashlib.sha256(files[0]).hexdigest()=='25551f3c67190e3771242d8a73ea85b6ed8e39d65437914a5544abac1f52f5f0'
data=b''.join(files[k][i:i+n] for k,i,n in json.loads(Path('segments.json').read_text()))
assert hashlib.sha256(data).hexdigest()=='51e1013a94341b80c231ae733c39e542a4dcf8c0602380a4e8d417f89767efef'
Path('probe.apk').write_bytes(data)
print('Verified',hashlib.sha256(data).hexdigest())
PY
