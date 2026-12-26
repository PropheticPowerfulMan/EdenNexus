#!/bin/bash
set -Eeuo pipefail
umask 077
cd /opt/ufalme/live
test "$(hostname -s)" = "${UFALME_TARGET_HOST:?Set the verified VPS hostname}"
exec 9>deploy.lock
flock -n 9
exec 3>&1
exec >>deploy.log 2>&1
say(){ echo "UF: $*" >&3; }
stage=initialisation
trap 'say "Échec $stage ligne $LINENO"; exit 1' ERR
release=${UFALME_RELEASE:?Specify a verified commit}
[[ $release =~ ^[0-9a-f]{40}$ ]]
src=/opt/ufalme/$release
test -f "$src/infrastructure/nginx/lws.conf"
chmod 700 .
chmod 644 admin.py Caddyfile
mkdir -p guides/{fr,en} books backups pgcert rediscert
chmod 755 guides guides/{fr,en} pgcert rediscert
docker image inspect "ufalme-web:$release" "ufalme-api:$release" >/dev/null
uid_api=$(docker run --rm --network none "ufalme-api:$release" id -u)
chown "$uid_api" books
if ! test -s .env; then
  echo "RELEASE=$release" >.env.new
  for pair in PG_IMAGE=pgvector/pgvector:pg16 REDIS_IMAGE=redis:7.4-alpine NGINX_IMAGE=nginx:stable-alpine CADDY_IMAGE=caddy:2-alpine RESTIC_IMAGE=restic/restic:latest; do
    var=$(cut -d= -f1 <<<"$pair")
    tag=$(cut -d= -f2 <<<"$pair")
    stage=$tag
    say "Téléchargement $tag"
    docker pull "$tag"
    image=$(docker image inspect "$tag" --format '{{index .RepoDigests 0}}')
    [[ "$image" == *@sha256:* ]]
    echo "$var=$image" >>.env.new
  done
  mv .env.new .env
fi
source .env
test "$RELEASE" = "$release"
stage=secrets
if ! test -f secrets; then
  test ! -f runtime.env
  for k in PGROOT OWNER APP CACHE DJANGO; do echo "$k=$(openssl rand -hex 40)"; done >secrets.new
  for k in MFA JOURNAL; do echo "$k=$(openssl rand -base64 32 | tr '+/' '-_')"; done >>secrets.new
  mv secrets.new secrets
fi
source secrets
if ! test -s ca.crt; then
  openssl req -x509 -newkey rsa:3072 -nodes -keyout ca.key -out ca.crt -days 3650 -subj /CN=UFALME-Private-CA -addext basicConstraints=critical,CA:TRUE
fi
chmod 644 ca.crt
for service in db redis; do
  if [ "$service" = db ]; then dir=pgcert; user=postgres; image=$PG_IMAGE; else dir=rediscert; user=redis; image=$REDIS_IMAGE; fi
  uid_db=$(docker run --rm --network none --entrypoint id "$image" -u "$user")
  if ! openssl x509 -in "$dir/$service.crt" -checkend 2592000 -noout 2>/dev/null; then
    openssl req -new -newkey rsa:3072 -nodes -keyout "$dir/$service.key" -out "$service.csr" -subj "/CN=$service"
    openssl x509 -req -in "$service.csr" -CA ca.crt -CAkey ca.key -CAcreateserial -out "$dir/$service.crt" -days 825 -extfile <(echo "subjectAltName=DNS:$service")
  fi
  chown "$uid_db" "$dir/$service.key"
  chmod 600 "$dir/$service.key"
  chmod 644 "$dir/$service.crt"
done
cp ca.crt rediscert/ca.crt
cat >pgcert/pg_hba.conf <<'EOF'
local all all trust
hostssl all all all scram-sha-256
EOF
chmod 644 pgcert/pg_hba.conf rediscert/ca.crt
cat >rediscert/redis.conf <<EOF
port 0
tls-port 6379
tls-cert-file /tls/redis.crt
tls-key-file /tls/redis.key
tls-ca-cert-file /tls/ca.crt
tls-auth-clients no
requirepass $CACHE
appendonly yes
dir /data
EOF
chown "$uid_db" rediscert/redis.conf
printf "POSTGRES_PASSWORD=%s\nPOSTGRES_DB=eden\n" "$PGROOT" >db.env
url='db:5432/eden?sslmode=verify-full&sslrootcert=/certs/ca.crt'
echo "DATABASE_URL=postgresql://eden_owner:$OWNER@$url" >owner.env
cat >runtime.env <<EOF
DJANGO_ENV=production
DJANGO_DEBUG=false
DJANGO_ALLOWED_HOSTS=ufalmegroup.com
CSRF_TRUSTED_ORIGINS=https://ufalmegroup.com
EDEN_WEB_ORIGIN=https://ufalmegroup.com
EDEN_TRUSTED_PROXIES=10.90.0.5/32
DJANGO_SECRET_KEY=$DJANGO
EDEN_MFA_KEY=$MFA
JOURNAL_ENCRYPTION_KEY=$JOURNAL
DATABASE_URL=postgresql://eden_runtime:$APP@$url
REDIS_URL=rediss://:$CACHE@redis:6379/0?ssl_cert_reqs=required&ssl_ca_certs=/certs/ca.crt
UFALME_BOOK_ROOT=/private/books
UFALME_BOOK_MODE=off
UFALME_PARTICIPATION_MAIL=false
EOF
if test -s smtp.env; then
  cat smtp.env >>runtime.env
else
  printf 'EMAIL_HOST=smtp.invalid\nDEFAULT_FROM_EMAIL=noreply@ufalmegroup.com\n' >>runtime.env
fi
stage=passerelle
python3 - "$src" <<'PY'
import pathlib,sys
original=(pathlib.Path(sys.argv[1])/'infrastructure/nginx/lws.conf').read_text()
gateway=original.split("ssl_protocols")[0]+"""server {
    listen 80;
    server_name ufalmegroup.com;
    set_real_ip_from 10.90.0.6;
    real_ip_header X-Forwarded-For;
    access_log /var/log/nginx/access.log ufalme;
"""
if not pathlib.Path("smtp.env").is_file() or not pathlib.Path("smtp.env").stat().st_size:
    gateway += """    location ~* ^/api/v1/auth/(register|password/reset)/?$ {
        default_type application/json;
        return 503 '{"detail":"Email delivery unavailable / Messagerie indisponible"}';
    }
"""
gateway+='    resolver '+original.split('    resolver ',1)[1].replace('Proto $scheme;', 'Proto https;')
pathlib.Path("gateway.conf").write_text(gateway)
PY
chmod 644 gateway.conf
docker compose config -q
stage=PostgreSQL
say "Démarrage PostgreSQL et Redis privés"
docker compose up -d --wait --wait-timeout 150 db redis
sql(){ docker compose exec -T db psql -X -v ON_ERROR_STOP=1 -U postgres -d eden "$@"; }
sql <<EOF
SELECT 'CREATE ROLE eden_owner LOGIN PASSWORD ''$OWNER''' WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname='eden_owner') \gexec
SELECT 'CREATE ROLE eden_runtime LOGIN NOINHERIT PASSWORD ''$APP''' WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname='eden_runtime') \gexec
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
REVOKE ALL ON DATABASE eden FROM PUBLIC;
GRANT CONNECT ON DATABASE eden TO eden_owner,eden_runtime;
GRANT USAGE,CREATE ON SCHEMA public TO eden_owner;
GRANT USAGE ON SCHEMA public TO eden_runtime;
ALTER ROLE eden_runtime SET search_path=public;
CREATE EXTENSION IF NOT EXISTS vector;
EOF
stage=migrations
say "Migrations et contrôle des permissions"
dc(){ docker compose run --rm --no-deps -T "$@"; }
dc owner python manage.py migrate --noinput
dc owner python manage.py grant_runtime_access --role eden_runtime
dc api python manage.py check_tenant_access
stage=Redis
dc api python manage.py shell -c 'from django.core.cache import cache; cache.set("deployment_probe","ready",30); assert cache.get("deployment_probe")=="ready"'
stage=application
say "Démarrage API, site et traitements asynchrones"
bash install-control.sh
docker compose up -d --wait --wait-timeout 180 api web worker scheduler
docker compose up -d --force-recreate gateway
docker compose exec -T gateway nginx -t
docker compose up -d --force-recreate caddy
stage=tests
probe(){ curl -sS -o /dev/null --max-time 15 -H 'Host: ufalmegroup.com' -w '%{http_code}' "http://127.0.0.1:18080$1"; }
for n in {1..20}; do if [[ $(probe /api/v1/health/) = 200 && $(probe /) = 200 ]]; then break; fi; sleep 3; done
for path in / /api/v1/health/ /admin/ /static/admin/css/base.css; do
  code=$(probe "$path")
  say "$path HTTP $code"
  if [[ $path == /admin/ ]]; then [[ $code == 302 || $code == 303 ]]; else test "$code" = 200; fi
done
stage=sauvegarde
say "Sauvegarde chiffrée et contrôle de restauration"
bash backup.sh verify
cat >/etc/systemd/system/ufalme-backup.service <<'EOF'
[Unit]
Description=UFALME encrypted backup
After=docker.service
[Service]
Type=oneshot
WorkingDirectory=/opt/ufalme/live
ExecStart=/bin/bash /opt/ufalme/live/backup.sh
UMask=0077
EOF
cat >/etc/systemd/system/ufalme-backup.timer <<'EOF'
[Unit]
Description=UFALME daily backup
[Timer]
OnCalendar=*-*-* 02:40:00
Persistent=true
[Install]
WantedBy=timers.target
EOF
systemctl daemon-reload
systemctl enable --now ufalme-backup.timer
say "Sauvegarde vérifiée, planification active"
