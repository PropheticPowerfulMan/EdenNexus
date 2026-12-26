"""Root-owned, local maintenance worker for UFALME. No user-supplied arguments."""
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import shutil
import socketserver
import subprocess
import threading
import time

BASE = Path("/opt/ufalme/live")
SOCKET = Path("/run/ufalme-control/control.sock")
STATE = BASE / "maintenance.json"
LOCK = threading.Lock()
COMPOSE = ["/usr/bin/docker", "compose"]
BACKUP = ["/bin/bash", "backup.sh"]
JOBS = {
    "release": [["/bin/bash", "release.sh"]],
    "backup": [BACKUP],
    "verify": [BACKUP + ["verify"]],
    "restart": [COMPOSE + ["restart", "web", "worker", "scheduler"]],
    "patch": [BACKUP, ["/usr/bin/apt-get", "update"], ["/usr/bin/unattended-upgrade"]],
}
last_started = {}


def date(stamp):
    return datetime.fromtimestamp(stamp, timezone.utc).strftime("%Y-%m-%d %H:%M")


def state():
    return json.loads(STATE.read_text()) if STATE.exists() else {}


def snapshot():
    info = state()
    if (BASE / "approved-release").is_file():
        info["available"] = (BASE / "approved-release").read_text().strip()[:12]
    info["busy"] = LOCK.locked()
    info["free"] = shutil.disk_usage(BASE).free // 2**30
    for line in Path("/proc/meminfo").read_text().splitlines():
        if line.startswith("MemAvailable:"):
            info["memory"] = int(line.split()[1]) // 1024
    info["version"] = next(l.split("=", 1)[1][:12] for l in (BASE / ".env").read_text().splitlines()
                           if l.startswith("RELEASE="))
    info["backup"] = max((date(p.stat().st_mtime) for p in (BASE / "backups/snapshots").glob("*")
                          if p.is_file()), default="")
    result = subprocess.run(COMPOSE + ["ps", "-a", "--format", "{{.Service}} {{.State}}"],
                            check=True, capture_output=True, text=True, timeout=2)
    info["services"] = dict(line.split() for line in result.stdout.splitlines() if len(line.split()) == 2)
    return info


def record(job, result):
    tmp = STATE.with_suffix(".tmp")
    tmp.write_text(json.dumps({"job": job, "result": result, "time": date(time.time()) + " UTC"}))
    tmp.replace(STATE)


def work(job):
    try:
        record(job, "running")
        for command in JOBS[job]:
            subprocess.run(command, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                           stderr=subprocess.DEVNULL, timeout=3600, check=True)
        record(job, "OK")
    except (subprocess.SubprocessError, OSError):
        record(job, "error")
    finally:
        LOCK.release()


def request_job(job):
    if job == "status":
        return snapshot()
    if job == "release" and not (BASE / "approved-release").is_file():
        return {"accepted": False}
    if job not in JOBS or not LOCK.acquire(blocking=False):
        return {"accepted": False}
    now = time.monotonic()
    if now - last_started.get(job, -1000) < 120:
        LOCK.release()
        return {"accepted": False}
    last_started[job] = now
    threading.Thread(target=work, args=(job,)).start()
    return {"accepted": True}


class Handler(socketserver.StreamRequestHandler):
    def handle(self):
        self.request.settimeout(2)
        job = self.rfile.readline(24).decode("ascii").strip()
        self.wfile.write(json.dumps(request_job(job)).encode() + b"\n")


if __name__ == "__main__":
    os.chdir(BASE)
    os.umask(0o077)
    SOCKET.unlink(missing_ok=True)
    with socketserver.UnixStreamServer(str(SOCKET), Handler) as server:
        os.chown(SOCKET, 0, int(os.environ["API_GID"]))
        os.chmod(SOCKET, 0o660)
        server.serve_forever()
