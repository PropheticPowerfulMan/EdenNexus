from pathlib import Path

import yaml

ROOT = Path(__file__).parent
SERVICES = yaml.safe_load((ROOT / "compose.yaml").read_text())["services"]


def test_public_ports():
    assert [name for name, s in SERVICES.items() if s.get("ports")] == ["caddy"]
    assert set(SERVICES["caddy"]["ports"]) == {"80:80", "443:443", "127.0.0.1:18080:8080"}
    for service in ("db", "redis"):
        assert SERVICES[service]["networks"] == ["data"]
    assert yaml.safe_load((ROOT / "compose.yaml").read_text())["networks"]["data"]["internal"]


def test_separate_migration_role():
    assert SERVICES["owner"]["profiles"] == ["maintenance"]
    assert SERVICES["owner"]["env_file"] == ["runtime.env", "owner.env"]
    for name in ("api", "worker", "scheduler"):
        s = SERVICES[name]
        assert s["env_file"] == ["runtime.env"]
        assert s["read_only"] and s["cap_drop"] == ["ALL"]
    assert "check_tenant_access" in SERVICES["api"]["command"][-1]


def test_ingress_and_file_isolation():
    for s in SERVICES.values():
        assert not s.get("privileged")
        assert "docker.sock" not in str(s)
    assert [k for k,v in SERVICES.items() if "./books:" in str(v)] == ["api"]
    assert [k for k,v in SERVICES.items() if "./guides:" in str(v)] == ["api"]
    for name, ip in (("caddy","10.90.0.6"), ("gateway","10.90.0.5")):
        assert SERVICES[name]["networks"]["edge"]["ipv4_address"] == ip
