import hashlib
from io import BytesIO

import pytest
from django.contrib.auth.models import Permission
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import IntegrityError, transaction
from django.test import Client
from PIL import Image
from PIL.PngImagePlugin import PngInfo

from accounts.models import User
from core.models import AuditEvent
from editorial.images import MAX_UPLOAD
from editorial.models import Homepage

pytestmark = pytest.mark.django_db
BASE = "/api/v1/editorial/"
ADMIN = "/admin/editorial/homepage/"
EDIT = ADMIN + "1/change/"


def staff_client(superuser, *, csrf=False):
    user = User.objects.create_user(
        username="manager", email="manager@example.test",
        is_staff=True, is_superuser=superuser,
    )
    if not superuser:
        user.user_permissions.set(Permission.objects.filter(content_type__app_label="editorial"))
    client = Client(enforce_csrf_checks=csrf)
    client.force_login(user)
    return client, user


def png(*, size=(64, 32), color="green", mime="image/png", animated=False):
    out = BytesIO()
    info = PngInfo()
    info.add_text("private", "secret-metadata")
    frames = [Image.new("RGBA", size, "black")] if animated else []
    Image.new("RGBA", size, color).save(
        out, "PNG", pnginfo=info, save_all=animated, append_images=frames,
    )
    return SimpleUploadedFile("example.png", out.getvalue(), content_type=mime)


def test_defaults_and_read_only_contract(client):
    expected = dict.fromkeys(
        ("welcome", "headline", "emphasis", "introduction", "tagline", "foundations",
         "generations", "heroAlt"), "",
    )
    assert client.get(BASE).json() == {"en": expected, "fr": expected, "hero": None, "logo": None}
    assert client.post(BASE, {"headline_fr": "Test"}).status_code == 405
    assert Homepage.objects.count() == 1
    with pytest.raises(IntegrityError), transaction.atomic():
        Homepage.objects.create(pk=2)


def test_staff_with_all_model_permissions_cannot_edit():
    client, _ = staff_client(False)
    for path in (ADMIN, EDIT, ADMIN + "add/", ADMIN + "1/delete/", ADMIN + "1/history/"):
        assert client.get(path).status_code == 403
    assert client.post(EDIT, {"welcome_en": "forbidden"}).status_code == 403
    assert Homepage.objects.get().welcome_en == ""
    assert not AuditEvent.objects.filter(action__startswith="editorial.").exists()


def test_admin_enforces_csrf_and_singleton():
    client, _ = staff_client(True, csrf=True)
    assert client.get(ADMIN).url == EDIT
    assert client.get(EDIT).status_code == 200
    assert client.post(EDIT, {"welcome_en": "No token"}).status_code == 403
    assert client.get(ADMIN + "add/").status_code == 403
    assert client.get(ADMIN + "1/delete/").status_code == 403


def test_editorial_update_replace_remove_and_audit(client):
    editor, user = staff_client(True)
    response = editor.post(EDIT, {
        "headline_fr": "  Sagesse et créativité  ",
        "headline_en": "Wisdom and creativity",
        "hero_alt_fr": "Arbre",
        "hero_alt_en": "Tree",
        "hero_upload": png(size=(2600, 100)),
        "logo_upload": png(size=(640, 640), color=(0, 0, 0, 64)),
        "_save": "Save",
    })
    assert response.status_code == 302
    result = client.get(BASE).json()
    assert result["fr"]["headline"] == "Sagesse et créativité"
    assert result["en"]["headline"] == "Wisdom and creativity"
    assert result["en"]["heroAlt"] == "Tree" and result["fr"]["heroAlt"] == "Arbre"
    for slot, maximum in (("hero", 2400), ("logo", 512)):
        image = client.get(result[slot], HTTP_ACCEPT="image/webp")
        assert image.status_code == 200
        assert image["Content-Type"] == "image/webp"
        assert image["X-Content-Type-Options"] == "nosniff"
        digest = hashlib.sha256(image.content).hexdigest()
        assert result[slot] == f"{BASE}{slot}/{digest}.webp"
        assert b"secret-metadata" not in image.content
        with Image.open(BytesIO(image.content)) as decoded:
            assert decoded.format == "WEBP"
            assert max(decoded.size) == maximum
            if slot == "logo":
                assert decoded.getpixel((0, 0))[3] == 64
    # Binary model fields and hashes are never editable in a forged form.
    assert editor.post(EDIT, {
        "hero_upload": png(color="red"), "logo": "unsafe", "logo_digest": "a" * 64,
    }).status_code == 302
    after = client.get(BASE).json()
    assert after["logo"] == result["logo"] and after["hero"] != result["hero"]
    assert client.get(result["hero"]).status_code == 404
    assert client.get(after["hero"].replace("/hero/", "/logo/")).status_code == 404
    assert client.get(after["hero"].replace("/hero/", "/headline_fr/")).status_code == 404
    assert editor.post(EDIT, {"remove_hero": "on", "remove_logo": "on"}).status_code == 302
    empty = client.get(BASE).json()
    assert empty["hero"] is None and empty["logo"] is None
    assert client.get(after["hero"]).status_code == client.get(after["logo"]).status_code == 404
    assert Homepage.objects.get().logo is None
    events = AuditEvent.objects.filter(actor=user, action__startswith="editorial.")
    assert set(events.values_list("action", flat=True)) == {
        f"editorial.homepage.{action}" for action in
        ("text", "hero.replace", "logo.replace", "hero.remove", "logo.remove")
    }


@pytest.mark.parametrize("bad_upload", [
    lambda: SimpleUploadedFile("image.svg", b"<svg/>", content_type="image/svg+xml"),
    lambda: SimpleUploadedFile("image.png", b"<svg/>", content_type="image/png"),
    lambda: SimpleUploadedFile("photo.png", b"x" * (MAX_UPLOAD + 1), content_type="image/png"),
    lambda: png(mime="image/jpeg"),
    lambda: png(size=(4097, 1)),
    lambda: png(animated=True),
])
def test_invalid_media_never_published(bad_upload):
    editor, _ = staff_client(True)
    result = editor.post(EDIT, {"headline_en": "discard me", "hero_upload": bad_upload()})
    assert result.status_code == 200
    assert "hero_upload" in result.context["adminform"].form.errors
    page = Homepage.objects.get()
    assert not page.hero_digest and not page.hero and not page.headline_en
    assert not AuditEvent.objects.filter(action__startswith="editorial.").exists()


def test_markup_and_conflicting_actions_are_rejected():
    editor, _ = staff_client(True)
    result = editor.post(EDIT, {
        "logo_upload": png(), "remove_logo": "on",
        "welcome_en": "<img src=x>", "introduction_fr": "test\u202etexte",
    })
    assert result.status_code == 200
    assert {"logo_upload", "welcome_en", "introduction_fr"} <= set(result.context["adminform"].form.errors)
    assert Homepage.objects.get().logo is None


@pytest.mark.parametrize(("fmt", "mime"), [("JPEG", "image/jpeg"), ("WEBP", "image/webp")])
def test_metadata_removed_and_original_reencoded(fmt, mime):
    editor, _ = staff_client(True)
    out = BytesIO()
    exif = Image.Exif()
    exif[0x010E] = "location-to-strip"
    exif[0x0112] = 6
    Image.new("RGB", (24, 46), "blue").save(out, format=fmt, exif=exif)
    upload = SimpleUploadedFile("photo", out.getvalue(), content_type=mime)
    assert editor.post(EDIT, {"hero_upload": upload}).status_code == 302
    page = Homepage.objects.get()
    assert b"location-to-strip" not in page.hero
    with Image.open(BytesIO(page.hero)) as image:
        assert image.format == "WEBP" and image.size == (46, 24)
        assert not image.getexif()


def test_invalid_replacement_preserves_published_version(client):
    editor, _ = staff_client(True)
    assert editor.post(EDIT, {"hero_upload": png(), "logo_upload": png()}).status_code == 302
    before = client.get(BASE).json()
    response = editor.post(EDIT, {"hero_upload": png(mime="image/jpeg"), "remove_logo": "on"})
    assert response.status_code == 200
    assert client.get(BASE).json() == before
    assert not AuditEvent.objects.filter(action="editorial.homepage.logo.remove").exists()
