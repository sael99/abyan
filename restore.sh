set -eu
curl -fsSL --retry 3 'https://raw.githubusercontent.com/sael99/abyan/2a3631e42a137ba2f36d77f4d7b87cb49736d83f/downloads/abyan-compose-debug.apk' -o base.apk
python3 - <<'PY'
from pathlib import Path
import json,hashlib
files=[Path(n).read_bytes() for n in ('base.apk','patch.bin')]
assert hashlib.sha256(files[0]).hexdigest()=='21e8569dca55901a4af162a25e1ed4429c291d99c5811b0d3c26a56bd01f30d9'
data=b''.join(files[k][i:i+n] for k,i,n in json.loads(Path('segments.json').read_text()))
assert hashlib.sha256(data).hexdigest()=='845dc71f09a6aaa320e2bafa0f4c9f264aac5f6b8d027648ff775f549f1f6b7b'
Path('probe.apk').write_bytes(data)
print('Verified',hashlib.sha256(data).hexdigest())
PY
