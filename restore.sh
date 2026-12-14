set -eu
curl -fsSL --retry 3 'https://raw.githubusercontent.com/sael99/abyan/c0b2dadb954ad8310b0689d41639cc28edcd5abc/downloads/abyan-compose-debug.apk' -o base.apk
python3 - <<'PY'
from pathlib import Path
import json,hashlib
files=[Path(n).read_bytes() for n in ('base.apk','patch.bin')]
assert hashlib.sha256(files[0]).hexdigest()=='4e0421084fa6eeafaef97dd16664290593e7bcb9d69ca8fe3ce1354846d7ee07'
data=b''.join(files[k][i:i+n] for k,i,n in json.loads(Path('segments.json').read_text()))
assert hashlib.sha256(data).hexdigest()=='62af769cc7bcce5205ceaa5cbf45543031288f4e2e7319025352ec55ee3ee7dc'
Path('probe.apk').write_bytes(data)
print('Verified',hashlib.sha256(data).hexdigest())
PY
