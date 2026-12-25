#!/bin/bash
# First installation, run on the server as root by `make deploy-setup`. Safe to
# run again: it keeps the existing secrets and data.
#   setup.sh <host> <address of the pages> [room | room-staging]
set -euo pipefail
HOST=$1 APP_URL=$2
here=$(cd "$(dirname "$0")" && pwd)
. "$here/instance.sh" "${3:-room}"
umask 077

command -v docker >/dev/null || {
  apt-get update -q
  DEBIAN_FRONTEND=noninteractive apt-get install -yq docker.io docker-buildx
}
id "$INSTANCE" >/dev/null 2>&1 || useradd --system --home-dir "$SITE_DATA" --shell /usr/sbin/nologin "$INSTANCE"
install -d -m 755 "$OPT" "$OPT/bin"
install -d -m 700 "$ETC"
install -d -o "$INSTANCE" -g "$INSTANCE" -m 700 "$SITE_DATA" "$SITE_DATA/site"

# Its own copy of Node.js, apart from the one of the other sites.
[ -d "$OPT/node" ] || cp -r "$(dirname "$(dirname "$(readlink -f "$(command -v node || echo /usr/local/bin/node)")")")" "$OPT/node"
chmod -R a+rX "$OPT/node"

# The compiler gets no way out: an internal network, which only this machine reaches.
docker network inspect room-compiler >/dev/null 2>&1 ||
  docker network create --internal --subnet 172.30.82.0/24 room-compiler >/dev/null

secret() { openssl rand -hex 32; }
[ -f "$ETC/proxy-secret" ] || secret > "$ETC/proxy-secret"
[ -f "$ETC/site.env" ] || cat > "$ETC/site.env" <<ENV
NODE_ENV=production
NITRO_HOST=127.0.0.1
NITRO_PORT=$SITE_PORT
NUXT_PUBLIC_ENV=PROD
NUXT_POCKETBASE_URL=http://127.0.0.1:$DB_PORT
NUXT_POCKETBASE_ADMIN_EMAIL=server@$HOST
NUXT_POCKETBASE_ADMIN_PASSWORD=$(secret)
NUXT_COOKIE_SECRET=$(secret)
NUXT_ARDUINO_COMPILER_URL=http://$COMPILER_IP:8200
NUXT_APP_URL=$APP_URL
ENV
sed -i "s|^NUXT_APP_URL=.*|NUXT_APP_URL=$APP_URL|" "$ETC/site.env"
echo "ROOM_APP_URL=$APP_URL" > "$ETC/db.env"

install_services "$here"

# certbot completes this file with HTTPS, so it is written once only.
site=/etc/nginx/sites-available/$INSTANCE
if [ ! -f $site ]; then
  # The secret goes through a script read from the input, not through the list of processes.
  conf=nginx.conf
  [ "$INSTANCE" = room ] || conf=nginx-staging.conf
  printf 's|@HOST@|%s|\ns|@PROXY_SECRET@|%s|\n' "$HOST" "$(cat "$ETC/proxy-secret")" | sed -f - "$here/$conf" > $site
  ln -s $site /etc/nginx/sites-enabled/$INSTANCE
  nginx -t || { rm /etc/nginx/sites-enabled/$INSTANCE $site; exit 1; }
  systemctl reload nginx
  certbot --nginx -n --redirect -d "$HOST"
fi
if [ "$INSTANCE" = room-staging ] && [ ! -f /etc/nginx/room-staging.passwd ]; then
  echo "Choose the password of the staging pages: make staging-password"
fi
echo "Server ready."
