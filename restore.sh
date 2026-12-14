set -eu
curl -fsSL --retry 3 'https://raw.githubusercontent.com/sael99/abyan/95741715d69caa453fd6c3b7e790c1b4d01aa3c0/candidate.apk' -o base.apk
python3 - <<'PY'
from pathlib import Path
import json,hashlib
files=[Path(n).read_bytes() for n in ('base.apk','patch.bin')]
assert hashlib.sha256(files[0]).hexdigest()=='81240a558d5539795eb03c789d64a36dd57f44527ea9222aacde94da4a9283c6'
data=b''.join(files[k][i:i+n] for k,i,n in json.loads(Path('segments.json').read_text()))
assert hashlib.sha256(data).hexdigest()=='b0c50abe31f4b005d3e79453f7c4ab0bb55a5970f6430ab25008898db370506b'
Path('candidate.apk').write_bytes(data)
print('Verified',hashlib.sha256(data).hexdigest())
PY
