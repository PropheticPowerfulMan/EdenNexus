#!/bin/bash
# Apply an already reviewed release staged by the host operator. No URL or command from the web.
set -Eeuo pipefail
umask 077
cd /opt/ufalme/live
exec 9>deploy.lock
flock -n 9
test "$(stat -c %u:%a approved-release)" = 0:600
target=$(cat approved-release)
[[ $target =~ ^[0-9a-f]{40}$ ]]
source .env
test "$target" != "$RELEASE"
docker image inspect "ufalme-web:$target" "ufalme-api:$target" >/dev/null
bash backup.sh
cp .env previous-release.env
rollback() {
    trap - ERR
    cp previous-release.env .env
    docker compose up -d --no-build --wait --wait-timeout 180 api web worker scheduler
    exit 1
}
# Only backward-compatible schema changes are eligible.
sed "s/^RELEASE=.*/RELEASE=$target/" previous-release.env >.env.next
mv .env.next .env
trap rollback ERR
docker compose run --rm -T --no-deps owner python manage.py migrate --noinput
docker compose run --rm -T --no-deps owner python manage.py grant_runtime_access --role eden_runtime
docker compose run --rm -T --no-deps api python manage.py check_tenant_access
docker compose up -d --no-build --wait --wait-timeout 180 api web worker scheduler
for i in {1..18}; do
    if curl --max-time 8 -fsS -H 'Host: ufalmegroup.com' http://127.0.0.1:18080/api/v1/health/ | grep -q eden-nexus-api &&
       curl --max-time 10 -fsS -H 'Host: ufalmegroup.com' http://127.0.0.1:18080/ -o /dev/null; then
        mv approved-release applied-release
        exit 0
    fi
    sleep 3
done
rollback
