#!/bin/bash
# Sends this working copy to the server and to Vercel. See README.md.
#   deploy.sh setup | server | pages | backup | staging-setup | staging | staging-password
set -euo pipefail
cd "$(dirname "$0")/.."
SERVER=${ROOM_SERVER:-mokkal-vps}
HOST=${ROOM_HOST:-room.toppbi.com}
SCOPE=${ROOM_VERCEL_SCOPE:-ssmm0498s-projects}
APP_URL=${ROOM_APP_URL:-https://room-beta-six.vercel.app}
STAGING_HOST=${ROOM_STAGING_HOST:-room-staging.toppbi.com}

# Never a file ignored by Git (.env, databases, builds).
sources() { git ls-files -co --exclude-standard -z -- "$1" | while IFS= read -rd '' f; do [ -f "$f" ] && printf '%s\0' "$f"; done; }

# setup <host> <address of the pages> <installation>
setup() {
  ssh "$SERVER" 'install -d -m 700 /opt/room-setup'
  scp -q deploy/* "$SERVER:/opt/room-setup/"
  ssh "$SERVER" "bash /opt/room-setup/setup.sh '$1' '$2' '$3' && rm -r /opt/room-setup"
}

# release <installation>
release() {
  work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
  (cd backend && CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -o "$work/room-backend" .)
  { sources frontend; sources deploy; } | COPYFILE_DISABLE=1 tar --no-xattrs --null -T - -cf "$work/src.tar"
  COPYFILE_DISABLE=1 tar --no-xattrs -rf "$work/src.tar" -C "$work" room-backend
  COPYFILE_DISABLE=1 tar --no-xattrs -rf "$work/src.tar" -C docker/arduino-compiler -s '|^\.|compiler|' .
  gzip "$work/src.tar"
  ssh "$SERVER" "rm -rf /opt/$1/src && install -d -m 755 /opt/$1/src && tar -xz --no-same-owner -C /opt/$1/src" < "$work/src.tar.gz"
  ssh "$SERVER" "bash /opt/$1/src/deploy/release.sh $1"
}

case ${1:-} in
  setup) setup "$HOST" "$APP_URL" room ;;
  server) release room ;;
  staging-setup) setup "$STAGING_HOST" "https://$STAGING_HOST" room-staging ;;
  staging) release room-staging ;;
  staging-password)
    # The pages of the copy are not for everyone. Hashed on the server, sent out of the list of processes.
    read -rsp "Password of the staging pages (user: room): " password; echo
    [ ${#password} -ge 12 ] || { echo "At least 12 characters. Nothing was changed."; exit 1; }
    printf '%s' "$password" | ssh "$SERVER" 'umask 027; hash=$(openssl passwd -6 -stdin) && printf "room:%s\n" "$hash" > /etc/nginx/room-staging.passwd && chgrp www-data /etc/nginx/room-staging.passwd'
    echo "Saved." ;;
  pages)
    work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
    sources frontend | COPYFILE_DISABLE=1 tar --no-xattrs --null -T - -cf - | tar -xf - -C "$work"
    # The project's root folder is frontend/, so the folder above is what is sent.
    (cd "$work" && vercel link --yes --project room --scope "$SCOPE" >/dev/null && vercel deploy --prod --yes --scope "$SCOPE") ;;
  backup)
    # Holds accounts and delivery addresses: only written here once encrypted.
    folder=${ROOM_BACKUPS:-$HOME/room-backups}
    (umask 077 && mkdir -p "$folder")
    last=$(ssh "$SERVER" 'ls -t /var/lib/room-db/pb_data/backups/*.zip | head -1')
    [ -n "$last" ] || { echo "No backup on the server"; exit 1; }
    file="$folder/$(basename "$last").enc"
    read -rsp "Passphrase (without it the copy cannot be read): " ROOM_PASSPHRASE; echo
    [ ${#ROOM_PASSPHRASE} -ge 12 ] || { echo "At least 12 characters. Nothing was copied."; exit 1; }
    export ROOM_PASSPHRASE
    (umask 077 && ssh "$SERVER" "cat '$last'" | openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -pass env:ROOM_PASSPHRASE > "$file.part")
    mv "$file.part" "$file"
    echo "Saved: $file"
    echo "To read it: openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -in '$file' -out backup.zip" ;;
  *) echo "deploy.sh setup | server | pages | backup | staging-setup | staging | staging-password"; exit 1 ;;
esac
