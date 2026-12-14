cat part*.bin >patch.bin
set -eu
curl -fsSL --retry 3 'https://raw.githubusercontent.com/sael99/abyan/6ba22e70f8827360f987a7189e1ad9e2dcfdf803/downloads/abyan-compose-rc.apk' -o base.apk
python3 - <<'PY'
from pathlib import Path
import json,hashlib
files=[Path(n).read_bytes() for n in ('base.apk','patch.bin')]
assert hashlib.sha256(files[0]).hexdigest()=='5337c3edde845d9f435ccb9b81e19ac1dbaa179d0a5fd773e82d42f61fbe1df0'
data=b''.join(files[k][i:i+n] for k,i,n in json.loads(Path('segments.json').read_text()))
assert hashlib.sha256(data).hexdigest()=='36334aa1958194e6d1e1c397eaae88890b4565d947978ee9c2094852cc258194'
Path('candidate.apk').write_bytes(data)
print('Verified',hashlib.sha256(data).hexdigest())
PY

