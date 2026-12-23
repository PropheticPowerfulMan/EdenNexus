"""Local checks. No production credentials, domain lookups or external traffic."""
import http.client
import json
import os
import socket
import ssl
import subprocess
import threading
import time
from contextlib import ExitStack
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest
import yaml
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec


ROOT = Path(__file__).resolve().parent
DOMAIN = "ufalmegroup.com"
LOOPBACK = "127.0.0.1"


def test_compose_gateway_and_private_services():
    stack = yaml.safe_load((ROOT / "compose.lws.yml").read_text(encoding="utf-8"))
    services = stack["services"]
    assert {name for name, service in services.items() if service.get("ports")} == {"proxy"}
    proxy = services["proxy"]
    assert proxy["ports"] == ["80:80", "443:443"]
    assert "./lws.conf:/etc/nginx/conf.d/default.conf:ro" in proxy["volumes"]
    assert "django_static:/srv/static:ro" in proxy["volumes"]
    peer = proxy["networks"]["edge"]["ipv4_address"]
    assert peer == "10.90.0.5"
    for name in ("api", "worker", "scheduler"):
        env = services[name]["environment"]
        assert env["EDEN_TRUSTED_PROXIES"] == peer + "/32"
        assert env["DJANGO_ENV"] == "production" and env["DJANGO_DEBUG"] == "false"
        assert env["DJANGO_ALLOWED_HOSTS"] == DOMAIN
        assert env["CSRF_TRUSTED_ORIGINS"] == env["EDEN_WEB_ORIGIN"] == "https://" + DOMAIN
        assert len(services[name]["env_file"]) == (2 if name == "api" else 1)
    assert all("env_file" not in services[name] for name in ("web", "proxy"))
    assert "collectstatic --noinput" in services["api"]["command"][-1]
    assert "check_tenant_access" in services["api"]["command"][-1]
    assert all("jobs" in services[name]["networks"] for name in ("worker", "scheduler"))
    guides = [(name, mount) for name, service in services.items() for mount in service.get("volumes", [])
              if isinstance(mount, dict) and mount["target"] == "/app/management_guides"]
    assert len(guides) == 1 and guides[0][0] == "api"
    assert guides[0][1]["read_only"] and "UFALME_GUIDE_DIR" in guides[0][1]["source"]


def certificate(directory):
    key = ec.generate_private_key(ec.SECP256R1())
    name = x509.Name([x509.NameAttribute(x509.NameOID.COMMON_NAME, DOMAIN)])
    now = datetime.now(timezone.utc)
    cert = (x509.CertificateBuilder().subject_name(name).issuer_name(name)
            .public_key(key.public_key()).serial_number(x509.random_serial_number())
            .not_valid_before(now - timedelta(minutes=5)).not_valid_after(now + timedelta(minutes=20))
            .add_extension(x509.SubjectAlternativeName([x509.DNSName(DOMAIN), x509.DNSName("www." + DOMAIN)]),
                           critical=False)
            .sign(key, hashes.SHA256()))
    (directory / "privkey.pem").write_bytes(key.private_bytes(
        serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()
    ))
    (directory / "fullchain.pem").write_bytes(cert.public_bytes(serialization.Encoding.PEM))
    return ssl.create_default_context(cafile=str(directory / "fullchain.pem"))


class Echo(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        body = json.dumps([self.server.service, self.path, dict(self.headers)]).encode()
        self.send_response(200)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


def loopback_port():
    with socket.socket() as listener:
        listener.bind((LOOPBACK, 0))
        return listener.getsockname()[1]


def test_nginx_https_and_routing(tmp_path):
    binary = os.getenv("UFALME_TEST_NGINX")
    if not binary:
        pytest.skip("Point UFALME_TEST_NGINX to an installed Nginx binary to run the TLS test.")
    binary = str(Path(binary).resolve(strict=True))
    ctx = certificate(tmp_path)
    (tmp_path / "logs").mkdir()
    (tmp_path / "temp").mkdir()
    (tmp_path / "static").mkdir()
    (tmp_path / "static" / "probe.txt").write_bytes(b"static")
    http_port, tls_port = loopback_port(), loopback_port()
    source = (ROOT / "lws.conf").read_text(encoding="utf-8")
    source = source.replace("listen 80", f"listen {LOOPBACK}:{http_port}").replace(
        "listen 443", f"listen {LOOPBACK}:{tls_port}")
    source = source.replace("/etc/nginx/tls/", "").replace("/srv/static/", "static/")
    source = source.replace("/var/log/nginx/", "logs/")
    with ExitStack() as stack:
        for service, port in [("api", 8000), ("web", 3000)]:
            upstream = stack.enter_context(ThreadingHTTPServer((LOOPBACK, 0), Echo))
            upstream.service = service
            threading.Thread(target=upstream.serve_forever, daemon=True).start()
            stack.callback(upstream.shutdown)
            source = source.replace(f"{service}:{port}", f"{LOOPBACK}:{upstream.server_port}")
        # Substitute only loopback sockets and ephemeral paths. Preserve all real location and header rules.
        assert all("listen 127.0.0.1:" in line for line in source.splitlines() if "listen " in line)
        prefix = "daemon off; master_process off; events { worker_connections 128; } http {\n"
        (tmp_path / "nginx.conf").write_text(prefix + source + "\n}\n", encoding="utf-8")
        command = [binary, "-p", tmp_path.as_posix() + "/", "-c", "nginx.conf"]
        options = {"cwd": tmp_path, "creationflags": getattr(subprocess, "CREATE_NO_WINDOW", 0)}
        check = subprocess.run([*command, "-t"], timeout=30, **options)
        assert check.returncode == 0, (tmp_path / "logs" / "error.log").read_text(errors="replace")
        gateway = subprocess.Popen(command, **options)
        stack.callback(gateway.wait, timeout=8)
        stack.callback(gateway.terminate)
        deadline = time.monotonic() + 30
        while time.monotonic() < deadline:
            assert gateway.poll() is None, (tmp_path / "logs" / "error.log").read_text(errors="replace")
            try:
                with socket.create_connection((LOOPBACK, http_port), timeout=1):
                    break
            except (ConnectionRefusedError, TimeoutError):
                time.sleep(0.05)
        else:
            pytest.fail((tmp_path / "logs" / "error.log").read_text(errors="replace"))

        def visit(path, host=DOMAIN, tls=True):
            port = tls_port if tls else http_port
            client = http.client.HTTPConnection(LOOPBACK, port, timeout=5)
            try:
                if tls:
                    client.sock = ctx.wrap_socket(socket.create_connection((LOOPBACK, port), timeout=5),
                                                  server_hostname=DOMAIN)
                client.request("GET", path, headers={
                    "Host": host, "X-Forwarded-For": "192.0.2.15", "X-Forwarded-Proto": "http",
                    "Forwarded": "proto=http", "X-Forwarded-Host": "invalid.test",
                })
                answer = client.getresponse()
                return answer.status, answer.getheader("Location"), answer.read()
            finally:
                client.close()

        assert visit("/admin/", tls=False)[:2] == (308, "https://" + DOMAIN + "/admin/")
        assert visit("/admin/", host="www." + DOMAIN)[:2] == (308, "https://" + DOMAIN + "/admin/")
        assert visit("/admin")[0:2] == (308, "https://" + DOMAIN + "/admin/")
        assert visit("/admin/", host="invalid.test")[0] == 421
        assert visit("/static/probe.txt")[2] == b"static"
        for path in ("/", "/admin/", "/admin/management-guide/fr/?mode=text",
                     "/admin/bookshop/edition/add/", "/api/v1/health/"):
            status, _, body = visit(path)
            assert status == 200, body
            service, route, headers = json.loads(body)
            assert route == path and service == ("web" if path == "/" else "api")
            assert headers["Host"] == headers["X-Forwarded-Host"] == DOMAIN
            assert headers["X-Forwarded-For"] == LOOPBACK
            assert headers["X-Forwarded-Proto"] == "https" and "Forwarded" not in headers
