import hashlib
import zlib
from base64 import b64decode
from struct import pack

import pytest
from django.contrib.auth.models import Permission
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import IntegrityError, transaction
from django.test import Client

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


# Fixed synthetic fixtures independent of the production decoder. The 24x46
# blue stills carry EXIF orientation 6 and the description "location-to-strip".
# The 2x2 animations alternate blue and red.
JPEG = b64decode(
    "/9j/4AAQSkZJRgABAQAAAQABAAD/4QBARXhpZgAATU0AKgAAAAgAAgEOAAIAAAASAAAAJgESAAMAAAABAAYA"
    "AAAAAABsb2NhdGlvbi10by1zdHJpcAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwg"
    "JC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIy"
    "MjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAuABgDASIAAhEBAxEB/8QAFQABAQAA"
    "AAAAAAAAAAAAAAAAAAf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFgEBAQEAAAAAAAAAAAAAAAAAAAUH/8QA"
    "FBEBAAAAAAAAAAAAAAAAAAAAAP/aAAwDAQACEQMRAD8AjgDcUwAAAAAAAAAB/9k="
)
WEBP = b64decode(
    "UklGRpoAAABXRUJQVlA4WAoAAAAIAAAAFwAALQAAVlA4IDwAAAAwAwCdASoYAC4APm02l0ikIyIhJWgAgA2J"
    "ZwB2AABX74bgAP75Hdv//kB//kB//kB//ID//iF3sgMAAABFWElGOAAAAE1NACoAAAAIAAIBDgACAAAAEgAA"
    "ACYBEgADAAAAAQAGAAAAAAAAbG9jYXRpb24tdG8tc3RyaXAA"
)
APNG = b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAACGFjVEwAAAACAAAAAPONk3AAAAAaZmNUTAAA"
    "AAAAAAACAAAAAgAAAAAAAAAAAAMAFAAAhCwBGgAAABJJREFUeJxjZGD4z8DAwMQABgALHwEDFOMLAAAAABpm"
    "Y1RMAAAAAQAAAAIAAAACAAAAAAAAAAAAAwAUAAAfX+vOAAAAFGZkQVQAAAACeJxj/M8AAkxgkgEADR0BA+Db"
    "/38AAAAASUVORK5CYII="
)
ANIMATED_WEBP = b64decode(
    "UklGRsQAAABXRUJQVlA4WAoAAAACAAAAAQAAAQAAQU5JTQYAAAAAAAAAAABBTk1GRgAAAAAAAAAAAAEAAAEA"
    "AJYAAAJWUDggLgAAADABAJ0BKgIAAgABQCYloAADcAD++1Xj//9Lg//6XB//0uD/0uD/+tXlV6yroABBTk1G"
    "SgAAAAAAAAAAAAEAAAEAAJYAAABWUDggMgAAADQBAJ0BKgIAAgAAACYloAADcAD+8ut///mwP/bz/wR6Af//"
    "0uD//pcH//S4P/SkAAAA"
)


def png(*, size=(64, 32), color=(0, 128, 0, 255), mime="image/png"):
    def chunk(name, payload):
        return pack(">I", len(payload)) + name + payload + pack(">I", zlib.crc32(name + payload))

    width, height = size
    body = b"\x89PNG\r\n\x1a\n"
    body += chunk(b"IHDR", pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0))
    body += chunk(b"tEXt", b"private\x00secret-metadata")
    body += chunk(b"IDAT", zlib.compress((b"\x00" + bytes(color) * width) * height))
    body += chunk(b"IEND", b"")
    return SimpleUploadedFile("example.png", body, content_type=mime)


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
    import pyvips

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
        decoded = pyvips.Image.webpload_buffer(image.content)
        assert max(decoded.width, decoded.height) == maximum
        if slot == "logo":
            assert decoded(0, 0)[3] == 64
    # Binary model fields and hashes are never editable in a forged form.
    assert editor.post(EDIT, {
        "hero_upload": png(color=(255, 0, 0, 255)), "logo": "unsafe", "logo_digest": "a" * 64,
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
    lambda: SimpleUploadedFile("animated.png", APNG, content_type="image/png"),
    lambda: SimpleUploadedFile("animated.webp", ANIMATED_WEBP, content_type="image/webp"),
    lambda: SimpleUploadedFile("truncated.webp", WEBP[:-1], content_type="image/webp"),
    lambda: SimpleUploadedFile("truncated.png", png().read()[:-1], content_type="image/png"),
    lambda: SimpleUploadedFile("bad.jpg", b"\xff\xd8\xffjunk\xff\xd9", content_type="image/jpeg"),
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


@pytest.mark.parametrize(("data", "mime"), [
    pytest.param(JPEG, "image/jpeg", id="jpeg"),
    pytest.param(WEBP, "image/webp", id="webp"),
])
def test_metadata_removed_and_original_reencoded(data, mime):
    import pyvips

    editor, _ = staff_client(True)
    assert b"location-to-strip" in data
    upload = SimpleUploadedFile("photo", data, content_type=mime)
    assert editor.post(EDIT, {"hero_upload": upload}).status_code == 302
    page = Homepage.objects.get()
    assert b"location-to-strip" not in page.hero
    image = pyvips.Image.webpload_buffer(bytes(page.hero))
    assert (image.width, image.height) == (46, 24)
    assert not image.get_typeof("exif-data")


def test_invalid_replacement_preserves_published_version(client):
    editor, _ = staff_client(True)
    assert editor.post(EDIT, {"hero_upload": png(), "logo_upload": png()}).status_code == 302
    before = client.get(BASE).json()
    response = editor.post(EDIT, {"hero_upload": png(mime="image/jpeg"), "remove_logo": "on"})
    assert response.status_code == 200
    assert client.get(BASE).json() == before
    assert not AuditEvent.objects.filter(action="editorial.homepage.logo.remove").exists()
