import pytest
import pyvips
from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client

from institutions.models import Institution, Membership
from .models import User

pytestmark = pytest.mark.django_db
URL = "/api/v1/auth/photo/"


def upload(client, path, value=0):
    pixels = (pyvips.Image.black(320, 320, bands=3) + value).cast("uchar")
    image = SimpleUploadedFile("portrait.png", bytes(pixels.pngsave_buffer()), "image/png")
    return client.post(path, {"photo": image})


@pytest.mark.parametrize("admin", [False, True])
def test_private_portrait(admin):
    cache.clear()
    client = Client()
    assert client.get(URL).status_code in (401, 403)
    client.force_login(User.objects.create(username="one", email="one@example.org", is_staff=admin, is_superuser=admin))
    assert client.get(URL).status_code == 204
    assert upload(client, URL).status_code == 204
    first = client.get(URL)
    assert first["Content-Type"] == "image/webp"
    assert "no-store" in first["Cache-Control"]
    assert pyvips.Image.webpload_buffer(first.content).width <= 256
    assert upload(client, URL, 180).status_code == 204
    assert client.get(URL).content != first.content
    fake = SimpleUploadedFile("photo.png", b"<svg></svg>", "image/png")
    assert client.post(URL, {"photo": fake}).status_code == 400
    other = Client()
    other.force_login(User.objects.create(username="two", email="two@example.org"))
    assert other.get(URL).status_code == 204
    assert client.post(URL, {"remove": "1"}).status_code == 204
    assert client.get(URL).status_code == 204


def test_institution_photo_permissions():
    cache.clear()
    client = Client()
    user = User.objects.create(username="member", email="member@example.org")
    client.force_login(user)
    school = Institution.objects.create(name="Example", slug="example")
    path = f"/api/v1/campus/{school.pk}/photo/"
    assert client.get(path).status_code == 404
    member = Membership.objects.create(institution=school, user=user, role="admin")
    assert upload(client, path).status_code == 204
    member.role = "student"
    member.save()
    assert client.get(path).status_code == 200
    assert client.post(path, {"remove": "1"}).status_code == 403
    assert upload(client, path).status_code == 403
    member.active = False
    member.save()
    assert client.get(path).status_code == 404
