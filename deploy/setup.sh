#!/bin/bash
# First installation, run on the server as root by `make deploy-setup`. Safe to
# run again: it keeps the existing secrets and data.
set -euo pipefail
HOST=$1 APP_URL=$2
here=$(cd "$(dirname "$0")" && pwd)
umask 077

command -v docker >/dev/null || {
  apt-get update -q
  DEBIAN_FRONTEND=noninteractive apt-get install -yq docker.io docker-buildx
}
id room >/dev/null 2>&1 || useradd --system --home-dir /var/lib/room --shell /usr/sbin/nologin room
install -d -m 755 /opt/room /opt/room/bin
install -d -m 700 /etc/room
install -d -o room -g room -m 700 /var/lib/room /var/lib/room/site

# Its own copy of Node.js, apart from the one of the other sites.
[ -d /opt/room/node ] || cp -r "$(dirname "$(dirname "$(readlink -f "$(command -v node || echo /usr/local/bin/node)")")")" /opt/room/node
chmod -R a+rX /opt/room/node

# The compiler gets no way out: an internal network, which only this machine reaches.
docker network inspect room-compiler >/dev/null 2>&1 ||
  docker network create --internal --subnet 172.30.82.0/24 room-compiler >/dev/null

secret() { openssl rand -hex 32; }
[ -f /etc/room/proxy-secret ] || secret > /etc/room/proxy-secret
[ -f /etc/room/site.env ] || cat > /etc/room/site.env <<ENV
NODE_ENV=production
NITRO_HOST=127.0.0.1
NITRO_PORT=8195
NUXT_PUBLIC_ENV=PROD
NUXT_POCKETBASE_URL=http://127.0.0.1:8190
NUXT_POCKETBASE_ADMIN_EMAIL=server@$HOST
NUXT_POCKETBASE_ADMIN_PASSWORD=$(secret)
NUXT_COOKIE_SECRET=$(secret)
NUXT_ARDUINO_COMPILER_URL=http://172.30.82.2:8200
NUXT_APP_URL=$APP_URL
ENV
sed -i "s|^NUXT_APP_URL=.*|NUXT_APP_URL=$APP_URL|" /etc/room/site.env
echo "ROOM_APP_URL=$APP_URL" > /etc/room/db.env

install -m 644 "$here"/room-db.service "$here"/room-site.service /etc/systemd/system/
systemctl daemon-reload

# certbot completes this file with HTTPS, so it is written once only.
site=/etc/nginx/sites-available/room
if [ ! -f $site ]; then
  # The secret goes through a script read from the input, not through the list of processes.
  printf 's|@HOST@|%s|\ns|@PROXY_SECRET@|%s|\n' "$HOST" "$(cat /etc/room/proxy-secret)" | sed -f - "$here/nginx.conf" > $site
  ln -s $site /etc/nginx/sites-enabled/room
  nginx -t || { rm /etc/nginx/sites-enabled/room $site; exit 1; }
  systemctl reload nginx
  certbot --nginx -n --redirect -d "$HOST"
fi
echo "Server ready."
