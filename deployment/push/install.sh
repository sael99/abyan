set -eu
base=/opt/abyan/push
web=/var/www/abyan-portal/public
corr=/opt/abyan/correspondence-office-login
install -d "$base" "$web/push"
install -m 644 service.mjs "$base/"
install -m 644 worker.js index.html settings.css "$web/push/"
install -m 644 client.bundle.js "$web/push/settings-v1.js"
install -m 644 abyan-push.service /etc/systemd/system/
sudo -u abyan-app psql -X -v ON_ERROR_STOP=1 -d abyan_correspondence -f - <schema.sql
python3 - <<'PY'
from pathlib import Path
p=Path('/etc/nginx/sites-available/abyan-portal')
s=p.read_text()
if '/api/push/' not in s:
 old='location /api/ {'
 assert s.count(old)==1
 p.write_text(s.replace(old,'location ^~ /api/push/ { limit_req zone=abyan_push_rate burst=15 nodelay; client_max_body_size 5k; proxy_pass http://127.0.0.1:3194; }\n    '+old))
PY
echo 'limit_req_zone $binary_remote_addr zone=abyan_push_rate:1m rate=2r/s;' >/etc/nginx/conf.d/abyan-push-rate.conf
nginx -t
systemctl daemon-reload
systemctl enable --now abyan-push
systemctl restart abyan-push
systemctl reload nginx
python3 - <<'PY'
from pathlib import Path
for name,channel in [('/var/www/abyan-portal/public/index.html','public'),('/opt/abyan/correspondence-office-login/dist/index.html','staff')]:
 p=Path(name)
 s=p.read_text()
 if 'href="/push/' in s: continue
 assert '</body>' in s
 link='<a dir="rtl" style="position:fixed;bottom:6px;left:8px;z-index:20;background:#fff;color:#064e45;border:1px solid #9ab6ae;border-radius:6px;padding:3px 8px;font:13px system-ui" href="/push/?channel='+channel+'">إعدادات الإشعارات</a>'
 p.write_text(s.replace('</body>',link+'</body>'))
PY
