"""Learning credentials, scoped path discovery and irreversible revocation."""
from uuid import uuid4

import pytest
from django.contrib.auth import get_user_model
from django.contrib.auth.models import Permission
from django.core.cache import cache
from django.core.exceptions import ValidationError
from django.core.management import call_command
from django.db import IntegrityError, transaction
from rest_framework.test import APIClient

from academy.models import Certificate, Course, Enrollment, Lesson, LessonCompletion
from core.models import AuditEvent
from institutions.models import Institution, Membership

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def clear_throttles():
    cache.clear()


def actor(staff=False, permission=False):
    name = uuid4().hex
    user = get_user_model().objects.create_user(
        username=name, email=f"{name}@example.test", display_name="Test", is_staff=staff,
    )
    if permission:
        user.user_permissions.add(Permission.objects.get(
            content_type__app_label="academy", codename="revoke_certificate",
        ))
    return user


def client(user=None):
    api = APIClient()
    api.force_authenticate(user)
    return api


def course(name, previous=None, institution=None, status="published"):
    item = Course.objects.create(
        slug=name, title=name, title_fr=name, category="academy", status=status,
        prerequisite=previous, institution=institution,
    )
    Lesson.objects.create(course=item, title=name, title_fr=name, position=1)
    return item


def detail(item):
    return f"/api/v1/courses/{item.slug}/"


def complete(api, item):
    return api.post(detail(item) + f"lessons/{item.lessons.get().pk}/complete/")


def issue(api, item):
    assert api.post(detail(item) + "enroll/").status_code == 201
    result = complete(api, item)
    assert result.status_code == 200
    return f"/api/v1/certificates/{result.data['certificate_id']}/"


def test_requirements_and_revocation_hold_across_writes():
    learner = actor()
    api = client(learner)
    first = course("first")
    second = course("second", first)
    assert api.get(detail(first)).data["learning_path"]["next"][0]["slug"] == "second"
    assert not api.get(detail(second)).data["learning_path"]["eligible"]
    assert api.post(detail(second) + "enroll/", {"eligible": True}).status_code == 403
    assert not Enrollment.objects.exists()
    verification = issue(api, first)
    assert api.get(detail(second)).data["learning_path"]["eligible"]
    assert api.post(detail(second) + "enroll/").status_code == 201
    assert client(actor()).post(detail(second) + "enroll/").status_code == 403

    reviewer = actor(staff=True, permission=True)
    trusted = client(reviewer)
    assert trusted.get(verification).data["can_revoke"]
    assert trusted.post(verification, {"reason": "custom"}).status_code == 400
    assert trusted.post(verification, {"reason": "issued_in_error"}).status_code == 204
    assert trusted.post(verification, {"reason": "integrity"}).status_code == 204
    record = Certificate.objects.get()
    assert record.revoked_by == reviewer and record.revocation_reason == "issued_in_error"
    assert AuditEvent.objects.filter(action="certificate.revoke", actor=reviewer).count() == 1
    assert client().get(verification).data == {
        "verification_id": str(record.pk), "valid": False, "status": "revoked",
    }
    assert api.get("/api/v1/learning/").data["certificates"] == 0
    assert complete(api, first).data["certificate_id"] is None
    assert complete(api, second).status_code == 403
    assert not LessonCompletion.objects.filter(enrollment__course=second).exists()
    assert Certificate.objects.count() == 1


def test_revocation_requires_permission_independence_and_local_authority():
    school = Institution.objects.create(slug="school", name="School")
    item = course("members", institution=school)
    owner = actor(staff=True, permission=True)
    Membership.objects.create(institution=school, user=owner, role="admin")
    path = issue(client(owner), item)
    data = {"reason": "integrity"}
    assert client().post(path, data).status_code == 403
    assert client(owner).post(path, data).status_code == 403
    assert client(actor(staff=True)).post(path, data).status_code == 403
    assert client(actor(permission=True)).post(path, data).status_code == 403
    reviewer = actor(staff=True, permission=True)
    api = client(reviewer)
    assert api.post(path, data).status_code == 404
    member = Membership.objects.create(institution=school, user=reviewer, role="teacher")
    assert not api.get(path).data["can_revoke"]
    assert api.post(path, data).status_code == 403
    member.role = "admin"
    member.save()
    assert api.post(path, data).status_code == 204
    assert client().get(path).status_code == 404


def test_path_metadata_never_discloses_cross_tenant_or_draft_steps():
    first = course("public")
    school = Institution.objects.create(slug="school", name="School")
    user = actor()
    Membership.objects.create(institution=school, user=user, role="admin")
    hidden = course("hidden", first, school)
    with pytest.raises(ValidationError):
        hidden.clean()
    public_child = course("public-child", hidden)
    course("draft-followup", first, status="draft")
    for api in (client(), client(user)):
        assert not api.get(detail(first)).data["learning_path"]["next"]
        path = api.get(detail(public_child)).data["learning_path"]
        assert path == {"eligible": False, "prerequisite": None, "next": []}
    assert client(user).post(detail(public_child) + "enroll/").status_code == 403


def test_admin_validation_and_database_constraints():
    first = course("first")
    second = course("second", first)
    first.prerequisite = second
    with pytest.raises(ValidationError):
        first.clean()
    with pytest.raises(IntegrityError), transaction.atomic():
        Course.objects.filter(pk=first.pk).update(prerequisite_id=first.pk)
    first.refresh_from_db()
    first.status = Course.Status.ARCHIVED
    with pytest.raises(ValidationError):
        first.clean()
    issue(client(actor()), first)
    with pytest.raises(IntegrityError), transaction.atomic():
        Certificate.objects.update(revocation_reason="integrity")


def test_fresh_seed_provides_three_bilingual_paths_without_rewriting_existing_rows():
    call_command("seed_demo")
    call_command("seed_demo")
    result = client().get("/api/v1/courses/").data["results"]
    assert len(result) == 6
    followers = [row for row in result if row["learning_path"]["prerequisite"]]
    assert len(followers) == 3
    for row in followers:
        previous = row["learning_path"]["prerequisite"]
        assert previous["title"] and previous["title_fr"]
        assert previous["slug"] != row["slug"]


def test_admin_queries_and_course_options_follow_active_management_scope():
    from django.contrib import admin
    from django.test import RequestFactory

    school = Institution.objects.create(slug="managed", name="Managed")
    other = Institution.objects.create(slug="other", name="Other")
    manager = actor(staff=True, permission=True)
    membership = Membership.objects.create(user=manager, institution=school, role="admin")
    Membership.objects.create(user=manager, institution=other, role="student")
    request = RequestFactory().get("/admin/")
    request.user = manager
    public = course("open")
    managed = course("ours", institution=school)
    hidden = course("theirs", institution=other)
    Enrollment.objects.create(course=hidden, user=manager)
    config = admin.site._registry[Course]
    assert set(config.get_queryset(request)) == {public, managed}
    choices = config.formfield_for_foreignkey(Course._meta.get_field("institution"), request)
    assert list(choices.queryset) == [school]
    assert not admin.site._registry[Enrollment].get_queryset(request).exists()
    membership.active = False
    membership.save()
    assert list(config.get_queryset(request)) == [public]
