#!/bin/bash
# Installs a new version, run on the server as root by `make deploy`, from the
# folder that holds the sources sent (frontend/, compiler/, room-backend).
set -euo pipefail
here=$(cd "$(dirname "$0")/.." && pwd)
chown -R room:room "$here/frontend"

# The build may not take the memory of the other sites of this machine.
systemd-run --quiet --wait --pipe --collect -p User=room -p MemoryMax=4G -p Nice=10 \
  -p WorkingDirectory="$here/frontend" -E HOME=/var/lib/room -E NODE_OPTIONS=--max-old-space-size=3072 \
  -E PATH=/opt/room/node/bin:/usr/bin:/bin \
  bash -c 'npx -y yarn@1.22.22 install --frozen-lockfile --silent && node_modules/.bin/nuxt build' > "$here/build.log" 2>&1 ||
  { tail -40 "$here/build.log"; exit 1; }

docker build -q -t room-arduino-compiler "$here/compiler"
docker rm -f room-arduino-compiler >/dev/null 2>&1 || true
docker run -d --name room-arduino-compiler --restart unless-stopped \
  --network room-compiler --ip 172.30.82.2 \
  --read-only --tmpfs /tmp:rw,exec,nosuid,size=256m,uid=65534,gid=65534 \
  --cap-drop ALL --security-opt no-new-privileges \
  --memory 512m --memory-swap 512m --cpus 1 --pids-limit 256 \
  room-arduino-compiler >/dev/null

# Database first: its migrations run when it starts.
systemctl stop room-site 2>/dev/null || true
systemctl stop room-db 2>/dev/null || true
install -m 755 "$here/room-backend" /opt/room/bin/room-backend
install -m 644 "$here/deploy/smtp.mjs" "$here/deploy/oauth.mjs" /opt/room/bin/
set -a; . /etc/room/site.env; set +a
runuser -u room -- /opt/room/bin/room-backend superuser upsert "$NUXT_POCKETBASE_ADMIN_EMAIL" "$NUXT_POCKETBASE_ADMIN_PASSWORD" --dir /var/lib/room/pb_data >/dev/null
systemctl enable -q --now room-db

rm -rf /opt/room/site.old
[ -d /opt/room/site ] && mv /opt/room/site /opt/room/site.old
cp -r "$here/frontend/.output" /opt/room/site
chmod -R a+rX /opt/room/site
systemctl enable -q --now room-site

wait_for() { for _ in $(seq 60); do curl -fsS -o /dev/null "$1" 2>/dev/null && return; sleep 1; done; echo "$1 does not answer"; exit 1; }
wait_for http://127.0.0.1:8190/api/health
wait_for http://172.30.82.2:8200/healthz
wait_for http://127.0.0.1:8195/api/themes

# A backup of the database and its files every night, the last 7 are kept.
token=$(curl -fsS http://127.0.0.1:8190/api/collections/_superusers/auth-with-password \
  --data-urlencode "identity=$NUXT_POCKETBASE_ADMIN_EMAIL" --data-urlencode "password=$NUXT_POCKETBASE_ADMIN_PASSWORD" |
  /opt/room/node/bin/node -pe 'JSON.parse(require("fs").readFileSync(0)).token')
curl -fsS -o /dev/null -X PATCH http://127.0.0.1:8190/api/settings -H "Authorization: $token" -H 'Content-Type: application/json' \
  -d "{\"meta\":{\"appName\":\"rOOm\",\"appURL\":\"$NUXT_APP_URL\"},\"backups\":{\"cron\":\"0 3 * * *\",\"cronMaxKeep\":7}}"
echo "Released."
