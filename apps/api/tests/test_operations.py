from datetime import timedelta
from unittest.mock import patch

import pytest
from django.utils import timezone

from accounts import factors
from accounts.models import User
from core.models import AuditEvent

pytestmark = pytest.mark.django_db
path = "/admin/operations/"


def test_restricted(client):
    assert client.get(path).status_code == 403
    manager = User.objects.create_superuser(username="tester", email="a@example.org", password="local_test_only")
    client.force_login(manager)
    assert client.get(path).status_code == 403


def test_operations(client, settings):
    settings.DEVELOPMENT = True
    user = User.objects.create_superuser(username="ops", email="ops@example.org", password="local_test_only")
    user.mfa_secret = factors.encrypted_seed(user, b"p"*20)
    user.save()
    client.force_login(user)
    session = client.session
    session[factors.VERIFIED] = str(user.pk)
    session.save()
    with patch("core.operations.exchange", return_value={"accepted": True}) as remote:
        assert client.get(path).status_code == 200
        remote.reset_mock()
        assert client.post(path, {"action":"shell", "confirm":"yes"}).status_code == 403
        assert client.post(path, {"action":"backup", "confirm":"yes", "password":"wrong"}).status_code == 302
        assert not remote.called
        with patch("core.operations.factors.consume", return_value="totp"):
            assert client.post(path, {"action":"backup", "confirm":"yes", "password":"local_test_only", "code":"111111"}).status_code == 302
        remote.assert_called_once_with("backup")
        assert AuditEvent.objects.filter(action="ops.accepted").exists()


def test_temporary_password(client):
    user = User.objects.create_superuser(username="first",email="first@example.org",password="local_test_only",
                                         temporary_until=timezone.now()-timedelta(minutes=1))
    creds = {"email":user.email,"password":"local_test_only"}
    assert client.post("/api/v1/auth/login/", creds).status_code == 400
    user.temporary_until=timezone.now()+timedelta(hours=1)
    user.save()
    assert client.post("/api/v1/auth/login/", creds).status_code == 200
    assert client.get("/admin/").status_code == 403
    assert client.post("/api/v1/auth/mfa/setup/", creds).status_code == 403
    assert client.post("/api/v1/auth/password/change/", {"password":"local_test_only","new_password":"Local-fixture-72-test!"}).status_code == 204
    user.refresh_from_db()
    assert not user.must_change_password
