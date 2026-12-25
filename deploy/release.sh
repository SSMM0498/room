#!/bin/bash
# Installs a new version, run on the server as root by `make deploy`, from the
# folder that holds the sources sent (frontend/, compiler/, room-backend).
#   release.sh [room | room-staging]
set -euo pipefail
here=$(cd "$(dirname "$0")/.." && pwd)
. "$here/deploy/instance.sh" "${1:-room}"
chown -R "$INSTANCE:$INSTANCE" "$here/frontend"

# The build may not take the memory of the other sites of this machine.
systemd-run --quiet --wait --pipe --collect -p User="$INSTANCE" -p MemoryMax=4G -p Nice=10 \
  -p WorkingDirectory="$here/frontend" -E HOME="$SITE_DATA" -E NODE_OPTIONS=--max-old-space-size=3072 \
  -E PATH="$OPT/node/bin:/usr/bin:/bin" \
  bash -c 'npx -y yarn@1.22.22 install --frozen-lockfile --silent && node_modules/.bin/nuxt build' > "$here/build.log" 2>&1 ||
  { tail -40 "$here/build.log"; exit 1; }

docker build -q -t "$INSTANCE-arduino-compiler" "$here/compiler"
docker rm -f "$INSTANCE-arduino-compiler" >/dev/null 2>&1 || true
docker run -d --name "$INSTANCE-arduino-compiler" --restart unless-stopped \
  --network room-compiler --ip "$COMPILER_IP" \
  --read-only --tmpfs /tmp:rw,exec,nosuid,size=256m,uid=65534,gid=65534 \
  --cap-drop ALL --security-opt no-new-privileges \
  --memory 512m --memory-swap 512m --cpus 1 --pids-limit 256 \
  "$INSTANCE-arduino-compiler" >/dev/null

# Database first: its migrations run when it starts.
systemctl stop "$INSTANCE-site" 2>/dev/null || true
systemctl stop "$INSTANCE-db" 2>/dev/null || true
# The database has its own user and folder: a flaw of the site does not open its files.
id "$INSTANCE-db" >/dev/null 2>&1 || useradd --system --home-dir "$DB_DATA" --shell /usr/sbin/nologin "$INSTANCE-db"
install -d -o "$INSTANCE-db" -g "$INSTANCE-db" -m 700 "$DB_DATA"
if [ -d "$SITE_DATA/pb_data" ]; then
  [ ! -e "$DB_DATA/pb_data" ] || { echo "Two databases: $SITE_DATA/pb_data and $DB_DATA/pb_data"; exit 1; }
  mv "$SITE_DATA/pb_data" "$DB_DATA/pb_data"
fi
install -d -m 700 "$DB_DATA/pb_data"
chown -R "$INSTANCE-db:$INSTANCE-db" "$DB_DATA"
install_services "$here/deploy"

install -m 755 "$here/room-backend" "$OPT/bin/room-backend"
install -m 644 "$here/deploy/smtp.mjs" "$here/deploy/oauth.mjs" "$OPT/bin/"
set -a; . "$ETC/site.env"; set +a
runuser -u "$INSTANCE-db" -- "$OPT/bin/room-backend" site-account --dir "$DB_DATA/pb_data" >/dev/null
systemctl enable -q --now "$INSTANCE-db"

rm -rf "$OPT/site.old"
[ -d "$OPT/site" ] && mv "$OPT/site" "$OPT/site.old"
cp -r "$here/frontend/.output" "$OPT/site"
chmod -R a+rX "$OPT/site"
systemctl enable -q --now "$INSTANCE-site"

wait_for() { for _ in $(seq 60); do curl -fsS -o /dev/null "$1" 2>/dev/null && return; sleep 1; done; echo "$1 does not answer"; exit 1; }
wait_for http://127.0.0.1:$DB_PORT/api/health
wait_for http://$COMPILER_IP:8200/healthz
wait_for http://127.0.0.1:$SITE_PORT/api/themes

"$OPT/node/bin/node" "$here/deploy/settings.mjs"
echo "Released."
