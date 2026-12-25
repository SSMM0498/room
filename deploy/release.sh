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
# The database has its own user and folder: a flaw of the site does not open its files.
id room-db >/dev/null 2>&1 || useradd --system --home-dir /var/lib/room-db --shell /usr/sbin/nologin room-db
install -d -o room-db -g room-db -m 700 /var/lib/room-db
if [ -d /var/lib/room/pb_data ]; then
  [ ! -e /var/lib/room-db/pb_data ] || { echo "Two databases: /var/lib/room/pb_data and /var/lib/room-db/pb_data"; exit 1; }
  mv /var/lib/room/pb_data /var/lib/room-db/pb_data
fi
install -d -m 700 /var/lib/room-db/pb_data
chown -R room-db:room-db /var/lib/room-db
install -m 644 "$here/deploy/room-db.service" "$here/deploy/room-site.service" "$here/deploy/room-backup.service" "$here/deploy/room-backup.timer" /etc/systemd/system/
systemctl daemon-reload

install -m 755 "$here/room-backend" /opt/room/bin/room-backend
install -m 644 "$here/deploy/smtp.mjs" "$here/deploy/oauth.mjs" "$here/deploy/drive.mjs" /opt/room/bin/
set -a; . /etc/room/site.env; set +a
runuser -u room-db -- /opt/room/bin/room-backend site-account --dir /var/lib/room-db/pb_data >/dev/null
systemctl enable -q --now room-db room-backup.timer

rm -rf /opt/room/site.old
[ -d /opt/room/site ] && mv /opt/room/site /opt/room/site.old
cp -r "$here/frontend/.output" /opt/room/site
chmod -R a+rX /opt/room/site
systemctl enable -q --now room-site

wait_for() { for _ in $(seq 60); do curl -fsS -o /dev/null "$1" 2>/dev/null && return; sleep 1; done; echo "$1 does not answer"; exit 1; }
wait_for http://127.0.0.1:8190/api/health
wait_for http://172.30.82.2:8200/healthz
wait_for http://127.0.0.1:8195/api/themes

/opt/room/node/bin/node "$here/deploy/settings.mjs"
echo "Released."
