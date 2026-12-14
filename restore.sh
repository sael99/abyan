set -eu
curl -fsSL --retry 3 'https://raw.githubusercontent.com/sael99/abyan/c0b2dadb954ad8310b0689d41639cc28edcd5abc/downloads/abyan-compose-rc.apk' -o base.apk
python3 - <<'PY'
from pathlib import Path
import json,hashlib
files=[Path(n).read_bytes() for n in ('base.apk','patch.bin')]
assert hashlib.sha256(files[0]).hexdigest()=='b6d9fb173c54e4b57364f0e9c8a4468781729d30a14e6c3ae1334ebf61be8e17'
data=b''.join(files[k][i:i+n] for k,i,n in json.loads(Path('segments.json').read_text()))
assert hashlib.sha256(data).hexdigest()=='b612e53c7bd9d799edb87b1a4ae76d40193b0513712d5fcba893d6d0f3fe0b47'
Path('abyan-1.6-release.apk').write_bytes(data)
print('Verified',hashlib.sha256(data).hexdigest())
PY
