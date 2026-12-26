#!/bin/bash
set -euo pipefail
cd /opt/ufalme/live
source .env
gid=$(docker run --network none --rm "ufalme-api:$RELEASE" id -g)
[[ "$gid" =~ ^[1-9][0-9]*$ ]]
test -x /usr/bin/unattended-upgrade
cat > /etc/systemd/system/ufalme-control.service <<EOF
[Unit]
Description=UFALME local maintenance
After=docker.service
Requires=docker.service
[Service]
ExecStart=/usr/bin/python3 -I /opt/ufalme/live/control.py
Environment=API_GID=$gid
WorkingDirectory=/opt/ufalme/live
RuntimeDirectory=ufalme-control
RuntimeDirectoryMode=0755
RuntimeDirectoryPreserve=restart
UMask=0077
Restart=on-failure
[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable ufalme-control.service
systemctl restart ufalme-control.service
for i in {1..30}; do
    if test -S /run/ufalme-control/control.sock; then exit 0; fi
    sleep 1
done
exit 1
