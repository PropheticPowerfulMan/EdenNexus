#!/bin/bash
set -euo pipefail
umask 077
cd /opt/ufalme/live
exec 8>backup.lock
flock -n 8
source .env
if ! test -s backup.key; then
  test ! -f backups/config
  openssl rand -hex 48 >backup.key
fi
extra=()
if test -s shop.env; then extra=(-v "$PWD/shop.env:/config/shop.env:ro"); fi
restic(){
  docker run --rm -i --network none "${extra[@]}" -v "$PWD/backups:/repo" -v "$PWD/backup.key:/key:ro" \
    -v "$PWD/runtime.env:/config/runtime.env:ro" -v "$PWD/secrets:/config/secrets:ro" \
    -v "$PWD/books:/books:ro" "$RESTIC_IMAGE" --password-file /key -r /repo "$@"
}
test -f backups/config || restic init
db(){ docker compose exec -T db "$@"; }
db pg_dump -U postgres -Fc eden | restic backup --host ufalme --tag database --stdin --stdin-filename eden.dump
restic backup --host ufalme --tag config /config /books
restic check
if [[ "$*" == verify ]]; then
  scratch="restore_$(openssl rand -hex 8)"
  db createdb -U postgres "$scratch"
  trap 'db dropdb -U postgres "$scratch"' EXIT
  restic dump --tag database latest /eden.dump | db pg_restore --exit-on-error -U postgres -d "$scratch"
  db psql -X -U postgres -d "$scratch" -v ON_ERROR_STOP=1 -c 'SELECT count(*) FROM accounts_user; SELECT count(*) FROM django_migrations;'
fi
