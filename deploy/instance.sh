# Names, folders and ports of an installation, read by setup.sh and release.sh.
#   room           what everyone uses
#   room-staging   a copy to try a version first, on the same server: its own
#                  database, secrets, users and ports, and the pages with the API
INSTANCE=${1:-room}
case $INSTANCE in
  room) SITE_PORT=8195 DB_PORT=8190 COMPILER_IP=172.30.82.2 SITE_MEMORY=1500M ;;
  room-staging) SITE_PORT=8295 DB_PORT=8290 COMPILER_IP=172.30.82.3 SITE_MEMORY=800M ;;
  *) echo "Unknown installation: $INSTANCE"; exit 1 ;;
esac
OPT=/opt/$INSTANCE ETC=/etc/$INSTANCE SITE_DATA=/var/lib/$INSTANCE DB_DATA=/var/lib/$INSTANCE-db

# install_services <folder of the *.service files>
install_services() {
  local kind
  for kind in db site; do
    sed -e "s|@INSTANCE@|$INSTANCE|g" -e "s|@DB_PORT@|$DB_PORT|g" -e "s|@SITE_MEMORY@|$SITE_MEMORY|g" "$1/room-$kind.service" > "/etc/systemd/system/$INSTANCE-$kind.service"
    chmod 644 "/etc/systemd/system/$INSTANCE-$kind.service"
  done
  systemctl daemon-reload
}
