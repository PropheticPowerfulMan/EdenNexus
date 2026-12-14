import uuid
import pytest
from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.core.management import call_command
from django.db import connection
from rest_framework.test import APIClient
from academy.models import Course, Lesson, Enrollment, LessonCompletion, Certificate
from core.models import AuditEvent
from discipleship.models import PrivateJournal
from institutions.models import Institution, Membership
from library.models import Resource

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def clear_throttles():
    cache.clear()


@pytest.fixture
def learner():
    return get_user_model().objects.create_user(username="learner", email="learner@example.test",
                                               display_name="Test learner", password="strong-test-password-789")


@pytest.fixture
def other():
    return get_user_model().objects.create_user(username="other", email="other@example.test",
                                               display_name="Other learner", password="other-test-password-789")


@pytest.fixture
def client():
    return APIClient()


@pytest.fixture
def course():
    value = Course.objects.create(slug="test-course", title="Test", title_fr="Essai", summary="Learn",
                                  summary_fr="Apprendre", category="academy", instructor_name="Fictional",
                                  status="published")
    for position in [1, 2]:
        Lesson.objects.create(course=value, position=position, title=f"Lesson {position}",
                              title_fr=f"Leçon {position}", body="Read and reflect.", body_fr="Lisez et réfléchissez.")
    return value


def test_only_published_public_courses_visible(client, course):
    Course.objects.create(slug="draft", title="Draft", title_fr="Brouillon", summary="",
                          summary_fr="", category="academy", instructor_name="Fictional")
    response = client.get("/api/v1/courses/")
    assert response.status_code == 200
    assert response.data["count"] == 1
    assert client.get("/api/v1/courses/draft/").status_code == 404
    assert response["Cache-Control"] == "no-store, private"


def test_enrollment_requires_authentication(client, course):
    assert client.post(f"/api/v1/courses/{course.slug}/enroll/").status_code == 403


def test_enrollment_completion_and_certificate_are_idempotent(client, learner, course):
    client.force_authenticate(learner)
    assert client.post(f"/api/v1/courses/{course.slug}/enroll/").status_code == 201
    assert client.post(f"/api/v1/courses/{course.slug}/enroll/").status_code == 200
    assert Enrollment.objects.count() == 1
    lessons = list(course.lessons.all())
    first = client.post(f"/api/v1/courses/{course.slug}/lessons/{lessons[0].id}/complete/")
    assert first.status_code == 200
    assert first.data["progress"] == 50
    assert first.data["certificate_id"] is None
    for _ in range(2):
        final = client.post(f"/api/v1/courses/{course.slug}/lessons/{lessons[1].id}/complete/")
    assert final.data["progress"] == 100
    assert LessonCompletion.objects.count() == 2
    assert Certificate.objects.count() == 1
    assert AuditEvent.objects.filter(action="certificate.issue").count() == 1
    dashboard = client.get("/api/v1/learning/").data
    assert dashboard["completed_lessons"] == 2
    assert dashboard["certificates"] == 1
    client.force_authenticate(None)
    verified = client.get(f'/api/v1/certificates/{final.data["certificate_id"]}/')
    assert verified.data["valid"] is True
    assert "learner" not in str(verified.data)
    assert "email" not in verified.data


def test_cannot_complete_without_enrollment(client, learner, course):
    client.force_authenticate(learner)
    lesson = course.lessons.first()
    response = client.post(f"/api/v1/courses/{course.slug}/lessons/{lesson.id}/complete/")
    assert response.status_code == 404
    assert not LessonCompletion.objects.exists()


def test_cannot_complete_another_courses_lesson(client, learner, course):
    client.force_authenticate(learner)
    client.post(f"/api/v1/courses/{course.slug}/enroll/")
    alien = Course.objects.create(slug="other", title="Other", title_fr="Autre", summary="", summary_fr="",
                                  category="academy", instructor_name="Fictional", status="published")
    lesson = Lesson.objects.create(course=alien, position=1, title="Private", title_fr="Privé", body="x", body_fr="x")
    assert client.post(f"/api/v1/courses/{course.slug}/lessons/{lesson.id}/complete/").status_code == 404


def test_other_learners_progress_is_private(client, learner, other, course):
    enrollment = Enrollment.objects.create(user=learner, course=course)
    LessonCompletion.objects.create(enrollment=enrollment, lesson=course.lessons.first())
    client.force_authenticate(other)
    detail = client.get(f"/api/v1/courses/{course.slug}/").data
    assert not detail["enrolled"]
    assert detail["completed_lesson_ids"] == []
    assert client.get("/api/v1/learning/").data["enrollments"] == []


def test_tenant_isolation_applies_to_catalog_detail_enroll_and_library(client, learner, other, course):
    institution = Institution.objects.create(name="Tenant A", slug="tenant-a")
    institution_b = Institution.objects.create(name="Tenant B", slug="tenant-b")
    course.institution = institution
    course.save()
    Membership.objects.create(user=learner, institution=institution, role="student")
    Membership.objects.create(user=other, institution=institution_b, role="admin")
    resource = Resource.objects.create(title="Private resource", title_fr="Privé", description="", description_fr="",
                                       body="Secret", body_fr="Secret", kind="reading", license="Private", author="Test",
                                       published=True, institution=institution)
    for user in [None, other]:
        client.force_authenticate(user)
        assert client.get("/api/v1/courses/").data["count"] == 0
        assert client.get(f"/api/v1/courses/{course.slug}/").status_code == 404
        assert client.get("/api/v1/resources/").data["count"] == 0
        if user:
            assert client.post(f"/api/v1/courses/{course.slug}/enroll/").status_code == 404
    client.force_authenticate(learner)
    assert client.get("/api/v1/courses/").data["count"] == 1
    assert client.get("/api/v1/resources/").data["count"] == 1
    assert client.post(f"/api/v1/courses/{course.slug}/enroll/").status_code == 201
    Membership.objects.filter(user=learner).update(active=False)
    assert client.get("/api/v1/courses/").data["count"] == 0
    assert client.get("/api/v1/learning/").data["enrollments"] == []
    assert client.get(f"/api/v1/courses/{course.slug}/").status_code == 404


def test_journal_private_even_from_staff(client, learner, other):
    journal = PrivateJournal.objects.create(owner=learner, title="Private", body="Confidential spiritual reflection")
    other.is_staff = True
    other.is_superuser = True
    other.save()
    client.force_authenticate(other)
    assert client.get("/api/v1/journals/").data["count"] == 0
    for method in [client.get, client.patch, client.delete]:
        assert method(f"/api/v1/journals/{journal.id}/", {"body": "changed"}).status_code == 404
    client.force_authenticate(learner)
    assert client.get(f"/api/v1/journals/{journal.id}/").data["body"] == journal.body


def test_journal_encrypted_at_rest_and_audits_exclude_content(client, learner):
    client.force_authenticate(learner)
    created = client.post("/api/v1/journals/", {"title": "Reflection", "body": "private-plaintext-marker"}, format="json")
    assert created.status_code == 201
    with connection.cursor() as cursor:
        cursor.execute("SELECT title, body FROM discipleship_privatejournal WHERE id = %s", [PrivateJournal._meta.pk.get_db_prep_value(uuid.UUID(created.data["id"]), connection)])
        raw_title, raw = cursor.fetchone()
    assert "Reflection" not in raw_title
    assert raw_title.startswith("gAAAA")
    assert "private-plaintext-marker" not in raw
    assert raw.startswith("gAAAA")
    assert client.get(f'/api/v1/journals/{created.data["id"]}/').data["body"] == "private-plaintext-marker"
    assert list(AuditEvent.objects.values_list("action", flat=True)) == ["journal.create"]


def csrf(client):
    response = client.get("/api/v1/auth/csrf/")
    return response.data["csrfToken"]


def test_registration_login_and_logout_require_csrf(learner):
    client = APIClient(enforce_csrf_checks=True)
    data = {"email": "new@example.test", "password": "distinct-register-password-548", "display_name": "New learner", "locale": "fr"}
    assert client.post("/api/v1/auth/register/", data).status_code == 403
    token = csrf(client)
    created = client.post("/api/v1/auth/register/", data, HTTP_X_CSRFTOKEN=token)
    assert created.status_code == 201
    assert created.data["locale"] == "fr"
    assert created.data["private_profile"] is True
    assert client.get("/api/v1/auth/me/").status_code == 200
    assert client.post("/api/v1/auth/logout/").status_code == 403
    assert client.post("/api/v1/auth/logout/", HTTP_X_CSRFTOKEN=csrf(client)).status_code == 204
    assert client.get("/api/v1/auth/me/").status_code == 403
    login_data = {"email": learner.email, "password": "strong-test-password-789"}
    assert client.post("/api/v1/auth/login/", login_data).status_code == 403
    assert client.post("/api/v1/auth/login/", login_data, HTTP_X_CSRFTOKEN=csrf(client)).status_code == 200
    assert client.get("/api/v1/auth/me/").data["email"] == learner.email


def test_weak_password_and_case_variant_duplicate_rejected(learner):
    client = APIClient()
    base = {"email": "new@example.test", "display_name": "New", "locale": "en"}
    assert client.post("/api/v1/auth/register/", {**base, "password": "password"}).status_code == 400
    duplicate = {**base, "email": learner.email.upper(), "password": "unique-long-password-879"}
    assert client.post("/api/v1/auth/register/", duplicate).status_code == 400


def test_login_throttled(learner):
    client = APIClient()
    for _ in range(10):
        assert client.post("/api/v1/auth/login/", {"email": learner.email, "password": "wrong"}).status_code == 400
    assert client.post("/api/v1/auth/login/", {"email": learner.email, "password": "wrong"}).status_code == 429


def test_unknown_certificate_returns_404(client):
    assert client.get(f"/api/v1/certificates/{uuid.uuid4()}/").status_code == 404


def test_seed_is_idempotent_bilingual_and_does_not_create_accounts(client):
    call_command("seed_demo")
    call_command("seed_demo")
    assert Course.objects.count() == 6
    assert Resource.objects.count() == 3
    assert get_user_model().objects.count() == 0
    course = Course.objects.get(slug="learning-how-to-learn")
    assert course.lessons.count() == 3
    assert all(lesson.body_fr and lesson.title_fr for lesson in course.lessons.all())
    assert client.get("/api/v1/courses/?search=apprendre").data["count"] == 1
    heritage = client.get("/api/v1/heritage/").data["results"]
    assert len(heritage) == 6
    notes = [item for item in heritage if item["evidence_type"] == "interpretation"]
    assert len(notes) == 3
    assert all(item["source_url"].startswith("https://") and item["source_title"] and item["body_fr"] for item in notes)
    heritage = [item for item in heritage if item["evidence_type"] == "demonstration"]
    assert len(heritage) == 3
    assert all(item["evidence_type"] == "demonstration" for item in heritage)
    assert all(not item["source_url"] for item in heritage)


def test_security_headers_and_health(client):
    response = client.get("/api/v1/health/")
    assert response.status_code == 200
    assert response["X-Content-Type-Options"] == "nosniff"
    assert response["X-Frame-Options"] == "DENY"
    assert "frame-ancestors 'none'" in response["Content-Security-Policy"]
    assert "no-store" in response["Cache-Control"]



def test_private_certificate_metadata_respects_tenant_membership(client, learner, other, course):
    institution = Institution.objects.create(name="Private school", slug="private-school")
    course.institution = institution
    course.save()
    membership = Membership.objects.create(user=learner, institution=institution, role="student")
    enrollment = Enrollment.objects.create(user=learner, course=course)
    certificate = Certificate.objects.create(enrollment=enrollment, course_title=course.title, course_title_fr=course.title_fr)
    path = f"/api/v1/certificates/{certificate.id}/"
    assert client.get(path).status_code == 404
    client.force_authenticate(other)
    assert client.get(path).status_code == 404
    client.force_authenticate(learner)
    assert client.get(path).status_code == 200
    membership.active = False
    membership.save()
    assert client.get(path).status_code == 404


def test_seed_preserves_existing_course_ownership(client, course):
    course.slug = "learning-how-to-learn"
    course.institution = Institution.objects.create(name="A", slug="a")
    course.save()
    call_command("seed_demo")
    course.refresh_from_db()
    assert course.institution_id is not None
    assert course.lessons.count() == 2
    assert client.get("/api/v1/courses/learning-how-to-learn/").status_code == 404


def test_login_requires_matching_email_address(client, learner):
    learner.username = "__invalid__"
    learner.save()
    response = client.post("/api/v1/auth/login/", {
        "email": "unknown@example.test", "password": "strong-test-password-789",
    })
    assert response.status_code == 400
    assert client.get("/api/v1/auth/me/").status_code == 403


def test_journal_owner_cannot_be_reassigned(client, learner, other):
    client.force_authenticate(learner)
    created = client.post("/api/v1/journals/", {"owner": str(other.pk), "title": "Test", "body": "Entry"})
    assert created.status_code == 201
    url = f"/api/v1/journals/{created.data['id']}/"
    assert client.patch(url, {"owner": str(other.pk), "title": "Updated"}).status_code == 200
    assert client.get(url).data["title"] == "Updated"
    client.force_authenticate(other)
    assert client.get(url).status_code == 404
    client.force_authenticate(learner)
    assert client.delete(url).status_code == 204
    assert client.get(url).status_code == 404
