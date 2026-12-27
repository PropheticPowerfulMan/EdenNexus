#!/bin/bash
# Run once as host administrator. Takes only an Ed25519 public key.
set -Eeuo pipefail
test "$(hostname -s)" = vps128530
test "$(id -u)" = 0
[[ "$1" =~ ^[A-Za-z0-9+/]{68}$ ]]
test -x /usr/bin/python3
if ! id ufpublish >/dev/null 2>&1; then
  useradd --system --user-group --home-dir /var/lib/ufalme-publish --shell /bin/sh ufpublish
fi
home=/var/lib/ufalme-publish
test "$(getent passwd ufpublish | cut -d: -f6)" = "$home"
install -d -o root -g ufpublish -m 750 "$home" "$home/.ssh"
install -m 700 "$(dirname "$0")/publish-reviewed.sh" /usr/local/sbin/ufalme-reviewed
bash -n /usr/local/sbin/ufalme-reviewed
test -e "$home/status" || echo installed > "$home/status"
chown root:ufpublish "$home/status"
chmod 640 "$home/status"
cat > /usr/local/bin/ufalme-trigger <<'END'
#!/bin/sh
set -eu
case "${SSH_ORIGINAL_COMMAND:-}" in
status) cat /var/lib/ufalme-publish/status ;;
publish) touch /run/ufalme-publish/request; echo queued ;;
*) exit 64 ;;
esac
END
chmod 755 /usr/local/bin/ufalme-trigger
echo 'd /run/ufalme-publish 0700 ufpublish ufpublish -' > /etc/tmpfiles.d/ufalme-publish.conf
systemd-tmpfiles --create /etc/tmpfiles.d/ufalme-publish.conf
cat > /etc/systemd/system/ufalme-reviewed.path <<'END'
[Path]
PathExists=/run/ufalme-publish/request
[Install]
WantedBy=multi-user.target
END
cat > /etc/systemd/system/ufalme-reviewed.service <<'END'
[Unit]
StartLimitIntervalSec=300
StartLimitBurst=4
[Service]
Type=oneshot
ExecStartPre=/usr/bin/unlink /run/ufalme-publish/request
ExecStart=/usr/local/sbin/ufalme-reviewed
TimeoutStartSec=30min
UMask=0077
END
systemctl daemon-reload
systemctl enable --now ufalme-reviewed.path
systemctl is-active --quiet ufalme-reviewed.path
printf 'restrict,command="/usr/local/bin/ufalme-trigger" ssh-ed25519 %s ufalme-release\n' "$1" > "$home/.ssh/authorized_keys"
chown root:ufpublish "$home/.ssh/authorized_keys"
chmod 640 "$home/.ssh/authorized_keys"
echo 'UF: Publication limitée installée'
