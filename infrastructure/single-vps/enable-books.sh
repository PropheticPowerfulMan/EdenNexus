#!/bin/bash
# Run on a configured Ubuntu host, before release.sh. No payments or public ports.
set -Eeuo pipefail
umask 077
cd /opt/ufalme/live
test "$(id -u)" = 0
test -d books
test -s runtime.env
if test -e compose.override.yaml; then
  grep -qx '# UFALME managed book vault' compose.override.yaml
fi
if ! command -v clamd >/dev/null; then
  (umask 022; export DEBIAN_FRONTEND=noninteractive; apt-get update -q; apt-get install -y --no-install-recommends clamav-daemon clamav-freshclam)
fi
systemctl enable --now clamav-freshclam
for i in {1..60}; do
  if compgen -G '/var/lib/clamav/daily.c[lv]d' >/dev/null; then break; fi
  sleep 3
done
compgen -G '/var/lib/clamav/daily.c[lv]d' >/dev/null
systemctl start clamav-daemon.socket
systemctl enable --now clamav-daemon
for i in {1..60}; do
  if test -S /run/clamav/clamd.ctl && python3 -c 'import socket; s=socket.socket(socket.AF_UNIX); s.settimeout(2); s.connect("/run/clamav/clamd.ctl"); s.sendall(b"nPING\n"); assert s.recv(64).strip()==b"PONG"' 2>/dev/null; then break; fi
  sleep 2
done
test -S /run/clamav/clamd.ctl
gid=$(stat -c %g /run/clamav/clamd.ctl)
# Some systemd packages use a root-owned socket. Never grant group 0.
if test "$gid" = 0; then gid=$(getent group clamav | cut -d: -f3); fi
[[ "$gid" =~ ^[1-9][0-9]*$ ]]
if ! test -e shop.env; then
  test -z "$(find books -type f -print -quit)"
  {
    echo UFALME_BOOK_MODE=members
    echo UFALME_CLAMD_SOCKET=/run/clamav/clamd.ctl
    printf UFALME_BOOK_KEY=
    openssl rand -base64 32 | tr '+/' '-_'
  } >shop.env.next
  mv shop.env.next shop.env
fi
test "$(stat -c %u:%a shop.env)" = 0:600
grep -qx UFALME_BOOK_MODE=members shop.env
cat > compose.override.yaml.next <<EOF
# UFALME managed book vault
services:
  api:
    env_file: [shop.env]
    group_add: ["$gid"]
    volumes:
      - /run/clamav:/run/clamav:ro
EOF
docker compose -f compose.yaml -f compose.override.yaml.next config -q
# Scan and personalize a generated page in memory before switching service.
docker compose -f compose.yaml -f compose.override.yaml.next run --no-deps --rm -T api python manage.py shell <<'PY'
from io import BytesIO
from pypdf import PdfWriter
from bookshop.ingest import prepare
from bookshop.models import Edition
from bookshop.storage import vault
from bookshop.provider import mode
assert mode() == "members"
pdf = PdfWriter()
pdf.add_blank_page(width=601, height=851)
sample = BytesIO()
pdf.write(sample)
sealed = prepare(Edition(amount_minor=0), sample.getvalue())
assert vault()[1].decrypt(sealed) == sample.getvalue()
PY
mv compose.override.yaml.next compose.override.yaml
docker compose config -q
