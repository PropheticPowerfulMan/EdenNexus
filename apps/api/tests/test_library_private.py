"""Private reading data stays out of shared resources and other user accounts."""
from io import StringIO
from uuid import uuid4

import pytest
from cryptography.fernet import Fernet
from django.contrib import admin
from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.core.management import call_command, CommandError
from django.db import connection, transaction, IntegrityError
from rest_framework.test import APIClient

from core.models import AuditEvent
from discipleship.models import PrivateJournal
from institutions.models import Institution, Membership
from library.models import ReadingEntry, Resource

pytestmark = pytest.mark.django_db
ROOT = "/api/v1/library/"
NOTE = "Revisit the diagram before teaching."


@pytest.fixture(autouse=True)
def reset_throttles():
    cache.clear()


def reader(staff=False):
    name = uuid4().hex
    user = get_user_model().objects.create_user(
        username=name, email=name + "@example.test", is_staff=staff, is_superuser=staff,
    )
    api = APIClient()
    api.force_authenticate(user)
    return user, api


def book(**kwargs):
    return Resource.objects.create(
        title="Reading plan", title_fr="Parcours de lecture", published=True,
        body="Public text", body_fr="Texte public", kind="reading", **kwargs,
    )


def url(item):
    return f"{ROOT}{item.pk}/"


def patch(api, item, revision=None, **fields):
    return api.patch(url(item), {"revision": revision, **fields}, format="json")


def test_save_search_unbookmark_then_delete_note():
    owner, api = reader()
    item = book()
    book()
    assert api.get(ROOT + "?filter=saved").data["count"] == 0
    assert patch(api, item, bookmarked=True, annotation=NOTE).status_code == 204
    cards = api.get(ROOT + "?filter=saved&search=lecture").data["results"]
    assert len(cards) == 1
    card = cards[0]
    assert card["bookmarked"] and card["annotated"] and card["revision"]
    assert "body" not in card and "annotation" not in card
    assert api.get(ROOT + "?filter=notes").data["count"] == 1
    response = api.get(url(item))
    assert response.data["annotation"] == NOTE and response.data["resource"]["body"] == "Public text"
    assert "no-store" in response["Cache-Control"]
    assert patch(api, item, card["revision"], bookmarked=False).status_code == 204
    assert api.get(ROOT + "?filter=saved").data["count"] == 0
    assert api.get(ROOT + "?filter=notes").data["count"] == 1
    state = api.get(url(item)).data
    assert state["annotation"] == NOTE and not state["bookmarked"]
    assert patch(api, item, state["revision"], annotation=None).status_code == 204
    assert not ReadingEntry.objects.exists()
    assert api.get(url(item)).data["revision"] is None
    assert AuditEvent.objects.filter(actor=owner, action="library.delete").count() == 1


def test_ownership_even_for_staff_plaintext_and_identity_never_exported():
    owner, api = reader()
    _, other = reader(staff=True)
    item = book()
    assert patch(api, item, annotation=NOTE).status_code == 204
    assert ReadingEntry not in admin.site._registry
    with connection.cursor() as cursor:
        cursor.execute("SELECT annotation FROM library_readingentry")
        ciphertext = cursor.fetchone()[0]
        assert ciphertext and NOTE not in ciphertext
    assert not AuditEvent.objects.filter(object_id__contains=NOTE).exists()
    for path in (ROOT, "/api/v1/resources/"):
        assert NOTE.encode() not in api.get(path).content
    assert "revision" not in api.get("/api/v1/resources/").data["results"][0]
    assert other.get(ROOT + "?filter=notes").data["count"] == 0
    assert other.get(url(item)).data["annotation"] is None
    assert patch(other, item, user=str(owner.pk), annotation="X").status_code == 400
    assert patch(other, item, annotation="My distinct note").status_code == 204
    assert api.get(url(item)).data["annotation"] == NOTE
    assert APIClient().get(ROOT).status_code == 403
    assert APIClient().get(url(item)).status_code == 403
    assert patch(APIClient(), item, bookmarked=True).status_code == 403


def test_every_read_and_write_checks_membership_and_publication():
    user, api = reader()
    school = Institution.objects.create(name="Campus", slug="campus")
    item = book(institution=school)
    membership = Membership.objects.create(user=user, institution=school, role="student")
    assert patch(api, item, bookmarked=True, annotation=NOTE).status_code == 204
    revision = api.get(url(item)).data["revision"]
    for published, active in [(True, False), (False, True)]:
        Resource.objects.filter(pk=item.pk).update(published=published)
        Membership.objects.filter(pk=membership.pk).update(active=active)
        for mode in ("all", "saved", "notes"):
            assert api.get(ROOT + "?filter=" + mode).data["count"] == 0
        assert api.get(url(item)).status_code == 404
        assert patch(api, item, revision, annotation=None).status_code == 404
        assert ReadingEntry.objects.get().annotation == NOTE


def test_invalid_inputs_and_stale_saves_cannot_erase_notes():
    owner, api = reader()
    item = book()
    assert api.get(ROOT + "?filter=other").status_code == 400
    assert api.patch(url(item), {"bookmarked": True}, format="json").status_code == 400
    for fields in ({}, {"annotation": " "}, {"annotation": "a" * 5001}, {"bookmarked": "perhaps"}):
        assert patch(api, item, **fields).status_code == 400
    assert patch(api, item, bookmarked=True).status_code == 204
    initial = api.get(url(item)).data["revision"]
    assert patch(api, item, initial, annotation=NOTE).status_code == 204
    assert patch(api, item, initial, annotation=None).status_code == 409
    assert patch(api, item, annotation="A stale edit").status_code == 409
    assert api.get(url(item)).data["annotation"] == NOTE
    current = api.get(url(item)).data["revision"]
    assert patch(api, item, current, annotation=None).status_code == 204
    assert api.get(url(item)).data["bookmarked"]
    with pytest.raises(IntegrityError), transaction.atomic():
        ReadingEntry.objects.create(user=owner, resource=item, bookmarked=True)
    with pytest.raises(IntegrityError), transaction.atomic():
        ReadingEntry.objects.filter(user=owner).update(bookmarked=False)


def test_admin_limits_resource_editing_and_cannot_cascade_delete_private_notes():
    from django.test import RequestFactory

    request = RequestFactory().get("/admin/")
    request.user, _ = reader(staff=True)
    school = Institution.objects.create(name="Campus", slug="campus")
    other = Institution.objects.create(name="Other", slug="other")
    membership = Membership.objects.create(user=request.user, institution=school, role="admin")
    Membership.objects.create(user=request.user, institution=other, role="teacher")
    public, local = book(), book(institution=school)
    book(institution=other)
    config = admin.site._registry[Resource]
    assert set(config.get_queryset(request)) == {public, local}
    choices = config.formfield_for_foreignkey(Resource._meta.get_field("institution"), request)
    assert list(choices.queryset) == [school]
    assert "institution" in config.get_readonly_fields(request, local)
    assert not config.has_delete_permission(request, public)
    membership.active = False
    membership.save()
    assert list(config.get_queryset(request)) == [public]


def test_rotation_covers_journal_and_notes_and_leaves_bookmarks_untouched(settings):
    old = Fernet.generate_key().decode()
    settings.JOURNAL_ENCRYPTION_KEY = old
    owner, api = reader()
    journal = PrivateJournal.objects.create(owner=owner, title="Class", body=NOTE)
    item = book()
    assert patch(api, item, annotation=NOTE).status_code == 204
    assert patch(api, book(), bookmarked=True).status_code == 204
    version = api.get(url(item)).data["revision"]
    settings.JOURNAL_ENCRYPTION_KEY = Fernet.generate_key().decode()
    settings.JOURNAL_PREVIOUS_KEYS = [old]
    out = StringIO()
    with pytest.raises(CommandError):
        call_command("rotate_journal_keys", require_current=True, stdout=out)
    call_command("rotate_journal_keys", apply=True, batch_size=1, stdout=out)
    settings.JOURNAL_PREVIOUS_KEYS = []
    call_command("rotate_journal_keys", require_current=True, stdout=out)
    journal.refresh_from_db()
    state = api.get(url(item)).data
    assert journal.body == state["annotation"] == NOTE
    assert state["revision"] == version
    assert NOTE not in out.getvalue() and "checked=2 rotated=2 remaining=0" in out.getvalue()
    assert AuditEvent.objects.filter(action="library.rotate").count() == 1
