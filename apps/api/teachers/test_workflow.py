import pytest
from django.contrib.auth import get_user_model
from django.contrib.auth.models import Permission
from rest_framework.test import APIClient

from core.models import AuditEvent
from institutions.models import Institution
from library.models import Resource
from .models import Rating, Report, Revision

pytestmark = pytest.mark.django_db
BASE = "/api/v1/teachers/"
CONTENT = {
    "title": "Compare two accounts", "title_fr": "Comparer deux récits",
    "description": "A group exercise.", "description_fr": "Un exercice en groupe.",
    "body": "Underline one claim.", "body_fr": "Soulignez une affirmation.",
    "kind": "worksheet", "license": "CC BY 4.0", "author": "A public alias",
    "rights_confirmed": True,
}


def person(name, *permissions):
    user = get_user_model().objects.create_user(
        username=name, email=name + "@example.test", display_name="Private name"
    )
    user.user_permissions.add(*Permission.objects.filter(
        content_type__app_label="teachers", codename__in=permissions
    ))
    client = APIClient()
    client.force_authenticate(user)
    return client


@pytest.fixture
def author():
    return person("author", "add_revision")


@pytest.fixture
def editor():
    return person("editor", "review_revision")


@pytest.fixture
def reader():
    return person("reader")


def action(client, pk, name, **payload):
    return client.post(f"{BASE}{pk}/{name}/", payload, format="json")


def draft(client, **payload):
    response = client.post(BASE, {**CONTENT, **payload}, format="json")
    assert response.status_code == 201, response.content
    return response.data["id"]


def publish(author, editor):
    pk = draft(author)
    assert action(author, pk, "submit").status_code == 204
    assert action(editor, pk, "review", decision="approve", note="Checked both languages.").status_code == 204
    return pk, Resource.objects.get()


def test_roles_and_no_self_approval(reader, editor):
    owner = person("writer", "add_revision", "review_revision")
    assert APIClient().post(BASE, CONTENT, format="json").status_code == 403
    assert reader.post(BASE, CONTENT, format="json").status_code == 403
    assert reader.get(BASE + "?view=pending").status_code == 403
    key = draft(owner)
    assert editor.get(BASE + "?view=pending").data["count"] == 0
    assert action(owner, key, "submit").status_code == 204
    assert owner.get(BASE + "?view=pending").data["count"] == 0
    assert action(owner, key, "review", decision="approve", note="Self").status_code == 404
    assert action(reader, key, "review", decision="approve", note="No").status_code == 403
    assert editor.get(BASE + "?view=pending").data["count"] == 1
    assert APIClient().get(BASE).data["count"] == 0
    assert not Resource.objects.exists()


def test_approved_version_updates_library_only_after_independent_review(author, editor, reader):
    first, resource = publish(author, editor)
    public = reader.get(BASE).data["results"][0]
    assert public["author"] == CONTENT["author"] and "Private name" not in str(public)
    assert "review_note" not in public and "owner" not in public
    assert reader.get("/api/v1/resources/").data["count"] == 1
    second = draft(author, based_on=first, body="Private draft")
    assert reader.get(BASE).data["results"][0]["body"] == CONTENT["body"]
    assert action(author, second, "submit").status_code == 204
    assert action(editor, second, "review", decision="reject", note="Revise").status_code == 204
    assert author.get(BASE + "?view=mine").data["results"][0]["review_note"] == "Revise"
    assert reader.get(BASE).data["results"][0]["body"] == CONTENT["body"]
    third = draft(author, based_on=second, body="Revised lesson")
    assert action(author, third, "submit").status_code == 204
    assert action(editor, third, "review", decision="approve", note="Ready").status_code == 204
    assert action(editor, third, "review", decision="approve", note="Again").status_code == 400
    resource.refresh_from_db()
    assert Resource.objects.count() == 1 and resource.body == "Revised lesson"
    assert list(Revision.objects.order_by("number").values_list("status", flat=True)) == [
        "replaced", "rejected", "approved"
    ]
    assert AuditEvent.objects.filter(action="teachers.approve").count() == 2


def test_cannot_submit_or_supersede_another_authors_draft_or_stale_versions(author):
    other = person("second", "add_revision")
    key = draft(author)
    assert other.get(BASE + "?view=mine").data["count"] == 0
    assert action(other, key, "submit").status_code == 404
    assert other.post(BASE, {**CONTENT, "based_on": key}, format="json").status_code == 404
    newest = draft(author, based_on=key)
    assert action(author, key, "submit").status_code == 400
    assert action(author, newest, "submit").status_code == 204
    assert author.post(BASE, {**CONTENT, "based_on": newest}, format="json").status_code == 400


@pytest.mark.parametrize("invalid", [{"license": "Unknown"}, {"rights_confirmed": False}, {"body_fr": " "}])
def test_license_rights_and_translations_required(author, invalid):
    assert author.post(BASE, {**CONTENT, **invalid}, format="json").status_code == 400
    assert not Revision.objects.exists()


def test_one_rating_per_reader_and_no_self_rating(author, editor, reader):
    _, resource = publish(author, editor)
    assert action(author, resource.pk, "rate", score=5).status_code == 403
    assert action(reader, resource.pk, "rate", score=6).status_code == 400
    for score in [5, 2]:
        assert action(reader, resource.pk, "rate", score=score).status_code == 204
    assert Rating.objects.get().score == 2
    result = reader.get(BASE).data["results"][0]
    assert result["my_score"] == 2 and result["votes"] == 1
    assert APIClient().get(BASE).data["results"][0]["my_score"] is None


def test_reports_private_and_removal_affects_both_catalogs(author, editor, reader):
    first, resource = publish(author, editor)
    for _ in range(2):
        assert action(reader, resource.pk, "report", reason="Attribution issue").status_code == 204
    report = Report.objects.get()
    assert reader.get(BASE + "?view=reports").status_code == 403
    assert "Attribution issue" not in str(author.get(BASE).data)
    assert "reporter" not in editor.get(BASE + "?view=reports").data["results"][0]
    assert action(reader, report.pk, "resolve", decision="remove").status_code == 403
    revised = draft(author, based_on=first)
    assert action(author, revised, "submit").status_code == 204
    assert action(editor, revised, "review", decision="approve", note="Review").status_code == 400
    assert action(editor, report.pk, "resolve", decision="remove").status_code == 204
    assert reader.get(BASE).data["count"] == 0
    assert reader.get("/api/v1/resources/").data["count"] == 0
    assert Revision.objects.get(pk=first).status == "withdrawn"
    assert action(reader, resource.pk, "rate", score=1).status_code == 404
    assert editor.get(BASE + "?view=reports").data["count"] == 0


def test_excludes_tenant_materials_even_for_reviewers(editor, reader):
    school = Institution.objects.create(name="Fictional school", slug="school")
    resource = Resource.objects.create(
        **{k: v for k, v in CONTENT.items() if k != "rights_confirmed"}, institution=school, published=True
    )
    assert editor.get(BASE).data["count"] == 0
    assert action(reader, resource.pk, "rate", score=3).status_code == 404
    assert action(reader, resource.pk, "report", reason="Note").status_code == 404
