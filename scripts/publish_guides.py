"""Private guide publisher. Public release metadata contains only hashes, sizes and a short-lived verification key."""
from datetime import timezone
from email.utils import parsedate_to_datetime
from hashlib import sha256
from http.client import HTTPSConnection
from http.cookies import SimpleCookie
import json
from pathlib import Path
import sys
from time import sleep

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

from publish_ufalme import STORE, windows

ROOT = Path(__file__).resolve().parents[1] / "apps/api"
MANIFEST = ROOT / "core/guide_release.json"
GUIDES = ROOT / "management_guides"
DOMAIN = "ufalmegroup.com"
ENDPOINT = "/api/v1/releases/management-guide/"
MAX_BYTES = 8 * 1024 * 1024


def files():
    index = json.loads((GUIDES / "index.json").read_text(encoding="utf-8"))
    result = {}
    for lang in ("fr", "en"):
        count = len(index[lang]["pages"])
        if not 1 <= count <= 60 or (GUIDES / f"{lang}.pdf").stat().st_size != index[lang]["bytes"]:
            raise ValueError("Invalid guide")
        for path in [f"{lang}.pdf", *(f"{lang}/{i+1}.webp" for i in range(count))]:
            result[path] = fingerprint(path)
    result["index.json"] = fingerprint("index.json")
    return result


def fingerprint(name):
    content = (GUIDES / name).read_bytes()
    if not 0 < len(content) <= MAX_BYTES:
        raise ValueError("Asset size outside release limits")
    return [sha256(content).hexdigest(), len(content)]


def handshake(conn):
    conn.request("GET", "/api/v1/auth/csrf/", headers={"Accept": "application/json"})
    response = conn.getresponse()
    if response.status != 200:
        raise RuntimeError(f"CSRF check failed ({response.status})")
    cookies = SimpleCookie()
    for value in response.headers.get_all("Set-Cookie", []):
        cookies.load(value)
    now = int(parsedate_to_datetime(response.headers["Date"]).astimezone(timezone.utc).timestamp())
    return now, {
        "X-CSRFToken": json.loads(response.read())["csrfToken"],
        "Cookie": "; ".join(m.OutputString(attrs=[]) for m in cookies.values()),
        "Origin": "https://" + DOMAIN,
        "Content-Type": "application/octet-stream",
    }


def store(public):
    return STORE.parent / ("manual-" + public[:18] + ".dpapi")


def prepare():
    material = files()
    conn = HTTPSConnection(DOMAIN, timeout=30)
    now, _ = handshake(conn)
    conn.close()
    signer = Ed25519PrivateKey.generate()
    public = signer.public_key().public_bytes_raw().hex()
    target = store(public)
    target.parent.mkdir(parents=True, exist_ok=True)
    with target.open("xb") as output:
        output.write(windows(signer.private_bytes_raw(), True))
    release = {"issued": now, "verify": public, "assets": material}
    if MANIFEST.exists():
        old = json.loads(MANIFEST.read_text(encoding="utf-8"))
        old_assets = old["assets"]
        if old_assets != material:
            release["previous"] = old_assets
        elif "previous" in old:
            release["previous"] = old["previous"]
    MANIFEST.write_text(json.dumps(release, indent=2) + "\n", encoding="utf-8")
    print(f"Prepared {len(material)} private files. Publish within four hours.")


def deliver():
    spec = json.loads(MANIFEST.read_text(encoding="utf-8"))
    material = files()
    if material != spec["assets"]:
        raise RuntimeError("The files differ from the approved release")
    target = store(spec["verify"])
    signer = Ed25519PrivateKey.from_private_bytes(windows(target.read_bytes(), False))
    if signer.public_key().public_bytes_raw().hex() != spec["verify"]:
        raise RuntimeError("Release key mismatch")
    conn = HTTPSConnection(DOMAIN, timeout=85)
    now, headers = handshake(conn)
    if not 0 <= now - spec["issued"] <= 4 * 3600:
        raise RuntimeError("Publication window closed")
    last = {}
    for i, (name, (digest, size)) in enumerate(material.items(), 1):
        payload = (GUIDES / name).read_bytes()
        if sha256(payload).hexdigest() != digest or len(payload) != size:
            raise RuntimeError("File changed")
        signature = signer.sign(f"ufalmegroup.com/guide/v1/{spec['issued']}/{digest}".encode())
        headers.update({"X-Guide-Digest": digest, "X-Guide-Signature": signature.hex()})
        for attempt in range(4):
            try:
                conn.request("PUT", ENDPOINT, payload, headers)
                response = conn.getresponse()
                body = response.read()
                if response.status == 200:
                    last = json.loads(body)
                    if last.get("stored") != digest:
                        raise RuntimeError("Unexpected receipt")
                    break
                if response.status not in (429, 502, 503, 504):
                    raise RuntimeError(f"Guide publication rejected ({response.status})")
            except OSError:
                conn.close()
            sleep(2 ** (attempt+1))
        else:
            raise RuntimeError(f"Transfer interrupted at asset {i}")
        print(f"{i}/{len(material)} verified", flush=True)
    conn.close()
    if last.get("active") is not True:
        raise RuntimeError("Release is incomplete")
    print("Active FR + EN. Verified every stored file.")
    target.unlink()


if __name__ == "__main__":
    if sys.argv[1:] == ["prepare"]:
        prepare()
    elif sys.argv[1:] == ["deliver"]:
        deliver()
    else:
        raise SystemExit("Choose prepare or deliver")
