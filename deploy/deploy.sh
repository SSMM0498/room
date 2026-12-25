#!/bin/bash
# Sends this working copy to the server and to Vercel. See README.md.
#   deploy.sh setup | server | pages | backup | drive
set -euo pipefail
cd "$(dirname "$0")/.."
SERVER=${ROOM_SERVER:-mokkal-vps}
HOST=${ROOM_HOST:-room.toppbi.com}
SCOPE=${ROOM_VERCEL_SCOPE:-ssmm0498s-projects}
APP_URL=${ROOM_APP_URL:-https://room-beta-six.vercel.app}

# Never a file ignored by Git (.env, databases, builds).
sources() { git ls-files -co --exclude-standard -z -- "$1" | while IFS= read -rd '' f; do [ -f "$f" ] && printf '%s\0' "$f"; done; }

case ${1:-} in
  setup)
    ssh "$SERVER" 'install -d -m 700 /opt/room-setup'
    scp -q deploy/* "$SERVER:/opt/room-setup/"
    ssh "$SERVER" "bash /opt/room-setup/setup.sh '$HOST' '$APP_URL' && rm -r /opt/room-setup" ;;
  server)
    work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
    (cd backend && CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -o "$work/room-backend" .)
    { sources frontend; sources deploy; } | COPYFILE_DISABLE=1 tar --no-xattrs --null -T - -cf "$work/src.tar"
    COPYFILE_DISABLE=1 tar --no-xattrs -rf "$work/src.tar" -C "$work" room-backend
    COPYFILE_DISABLE=1 tar --no-xattrs -rf "$work/src.tar" -C docker/arduino-compiler -s '|^\.|compiler|' .
    gzip "$work/src.tar"
    ssh "$SERVER" 'rm -rf /opt/room/src && install -d -m 755 /opt/room/src && tar -xz --no-same-owner -C /opt/room/src' < "$work/src.tar.gz"
    ssh "$SERVER" 'bash /opt/room/src/deploy/release.sh' ;;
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
  drive)
    # Gives the server access to a Google Drive, where it sends each nightly backup.
    command -v gpg >/dev/null || { echo "gpg is missing"; exit 1; }
    read -rp "Google client ID: " ROOM_GOOGLE_ID
    read -rsp "Google client secret: " ROOM_GOOGLE_SECRET; echo
    ROOM_PASSPHRASE=
    if ssh "$SERVER" '[ ! -s /etc/room/backup-key.asc ]'; then
      echo "Choose the passphrase that will open the backups. Nobody can find it for you: write it down."
      read -rsp "Passphrase (16 characters or more): " ROOM_PASSPHRASE; echo
      [ ${#ROOM_PASSPHRASE} -ge 16 ] || { echo "Too short. Nothing was done."; exit 1; }
      read -rsp "Once more: " again; echo
      [ "$again" = "$ROOM_PASSPHRASE" ] || { echo "They differ. Nothing was done."; exit 1; }
    fi
    export ROOM_GOOGLE_ID ROOM_GOOGLE_SECRET ROOM_PASSPHRASE
    node deploy/drive.mjs connect "$SERVER" ;;
  *) echo "deploy.sh setup | server | pages | backup | drive"; exit 1 ;;
esac
