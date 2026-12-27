#!/bin/bash
# Root-owned systemd job. No arguments or environment from the SSH caller.
set -Eeuo pipefail
umask 077
cd /opt/ufalme/live
test "$(hostname -s)" = vps128530
exec 8>upgrade.lock
flock -n 8
state=/var/lib/ufalme-publish/status
report(){ printf '%s %s\n' "$1" "${target:-unknown}" > "$state"; }
trap 'report failed' ERR
report checking
remote=https://github.com/PropheticPowerfulMan/EdenNexus.git
export GIT_TERMINAL_PROMPT=0
target=$(git ls-remote --exit-code "$remote" refs/heads/main | cut -f1)
[[ "$target" =~ ^[0-9a-f]{40}$ ]]
source .env
if [[ "$target" == "$RELEASE" ]]; then report current; exit 0; fi
curl -fsS --max-time 25 "https://api.github.com/repos/PropheticPowerfulMan/EdenNexus/actions/runs?head_sha=$target&event=push&branch=main&per_page=50" |
python3 -c '
import json,sys
required = {"browser.yml","security.yml","postgres.yml","ci.yml"}
runs = json.load(sys.stdin)["workflow_runs"]
for run in runs:
    if (run["head_sha"]==sys.argv[1] and run["head_branch"]=="main" and run["event"]=="push"
        and run["conclusion"]=="success" and run["path"].startswith(".github/workflows/")):
        required.discard(run["path"].split("/")[-1])
if required: sys.exit("Checks pending or failed")
' "$target"
report building
src=/opt/ufalme/$target
if ! test -d "$src"; then
  stage=$(mktemp -d /opt/ufalme/export.XXXXXXXX)
  git -C "$stage" init -q
  git -C "$stage" fetch -q --depth 1 "$remote" "$target"
  git -C "$stage" checkout -q --detach "$target"
  mv -T "$stage" "$src"
fi
test "$(git -C "$src" rev-parse HEAD)" = "$target"
test -z "$(git -C "$src" status --porcelain)"
for part in api web; do
  docker build -t "ufalme-$part:$target" -f "$src/infrastructure/docker/$part.Dockerfile" "$src"
done
test "$(git ls-remote --exit-code "$remote" refs/heads/main | cut -f1)" = "$target"
report deploying
printf '%s\n' "$target" >approved-release
chmod 600 approved-release
bash release.sh
docker compose exec -T api python manage.py check_tenant_access
report ready
