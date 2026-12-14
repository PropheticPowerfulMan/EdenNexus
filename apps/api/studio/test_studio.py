import pytest
from django.contrib.auth import get_user_model
from django.contrib.auth.models import Permission
from django.core.management import call_command
from rest_framework.test import APIClient

from academy.models import Course, Enrollment
from core.models import AuditEvent
from institutions.models import Institution, Membership
from .models import PracticeAttempt

pytestmark = pytest.mark.django_db
BASE = "/api/v1/studio/"
LESSON = {"title": "Estimate", "title_fr": "Estimer", "body": "Round the numbers.", "body_fr": "Arrondissez."}
QUESTION = {
    "prompt": "What is 2 + 2?", "prompt_fr": "Combien font 2 + 2 ?",
    "first": "4", "first_fr": "4", "second": "22", "second_fr": "22", "answer": "A",
}
CONTENT = {
    "title": "Arithmetic", "title_fr": "Arithmétique", "summary": "Learn", "summary_fr": "Apprendre",
    "instructor_name": "Instructor", "duration_minutes": 20, "category": "academy",
    "lessons": [LESSON], "questions": [QUESTION], "distribution_confirmed": True,
}


def account(name, *permissions):
    user = get_user_model().objects.create_user(username=name, email=name + "@example.test")
    user.user_permissions.add(*Permission.objects.filter(
        content_type__app_label="studio", codename__in=permissions
    ))
    client = APIClient()
    client.force_authenticate(user)
    return client, user


@pytest.fixture
def author():
    return account("author", "add_submission")[0]


@pytest.fixture
def reviewer():
    return account("reviewer", "review_submission")[0]


def create(author):
    draft = author.post(BASE, {**CONTENT, "status": "published"}, format="json")
    assert draft.status_code == 201, draft.content
    assert draft.data["status"] == "draft"
    return draft.data["id"], draft.data["slug"]


def update(actor, pk, action):
    return actor.post(BASE + pk + "/", {"action": action, "feedback": "Check both texts."}, format="json")


def published(author, reviewer):
    pk, slug = create(author)
    assert update(author, pk, "submit").status_code == 204
    assert update(reviewer, pk, "publish").status_code == 204
    return pk, slug


def test_create_requires_instructor_and_rights(author):
    client, _ = account("reader")
    assert client.post(BASE, CONTENT, format="json").status_code == 403
    for invalid in [{"lessons": []}, {"lessons": [{**LESSON, "body_fr": ""}]},
                    {"distribution_confirmed": False}, {"questions": [{**QUESTION, "answer": "X"}]},
                    {"questions": [{**QUESTION, "first_fr": "22"}]}]:
        assert author.post(BASE, {**CONTENT, **invalid}, format="json").status_code == 400
    assert not Course.objects.exists()


def test_review_boundary_and_no_self_approval(reviewer):
    author, _ = account("writer", "add_submission", "review_submission")
    other, _ = account("other", "add_submission")
    pk, slug = create(author)
    assert other.get(BASE).data["count"] == 0
    assert other.put(BASE + pk + "/", CONTENT, format="json").status_code == 404
    assert update(other, pk, "submit").status_code == 404
    assert update(reviewer, pk, "publish").status_code == 400
    assert update(author, pk, "submit").status_code == 204
    assert author.put(BASE + pk + "/", CONTENT, format="json").status_code == 400
    assert author.get(BASE + "?view=pending").data["count"] == 0
    assert update(author, pk, "publish").status_code == 404
    assert reviewer.get(BASE + "?view=pending").data["count"] == 1
    assert APIClient().get(f"/api/v1/courses/{slug}/").status_code == 404
    assert update(reviewer, pk, "return").status_code == 204
    assert author.get(BASE).data["results"][0]["feedback"] == "Check both texts."
    assert author.put(BASE + pk + "/", {**CONTENT, "title": "New edition"}, format="json").status_code == 200
    assert update(author, pk, "submit").status_code == 204
    assert update(reviewer, pk, "publish").status_code == 204
    assert author.put(BASE + pk + "/", CONTENT, format="json").status_code == 400
    assert APIClient().get(f"/api/v1/courses/{slug}/").data["title"] == "New edition"
    assert update(other, pk, "archive").status_code == 404
    assert update(author, pk, "archive").status_code == 204
    assert APIClient().get(f"/api/v1/courses/{slug}/").status_code == 404
    assert AuditEvent.objects.filter(action="studio.publish").count() == 1


def test_studio_cannot_manage_unrelated_courses_or_force_practice(author):
    call_command("seed_demo")
    sample = Course.objects.get(slug="learning-how-to-learn")
    old_count = sample.lessons.count()
    assert update(author, str(sample.pk), "archive").status_code == 404
    assert author.put(BASE + str(sample.pk) + "/", CONTENT, format="json").status_code == 404
    assert sample.lessons.count() == old_count
    reader, learner = account("student")
    Enrollment.objects.create(user=learner, course=sample)
    assert reader.get(BASE + "practice/learning-how-to-learn/").status_code == 204


def test_practice_grade_is_private_and_attempt_replay_safe(author, reviewer):
    pk, slug = published(author, reviewer)
    reader, learner = account("student")
    other, peer = account("peer")
    course = Course.objects.get(pk=pk)
    url = BASE + f"practice/{slug}/"
    assert APIClient().get(url).status_code == 403
    assert reader.get(url).status_code == 404
    assert reader.post(url, {"answers": ["A"]}, format="json").status_code == 404
    Enrollment.objects.create(user=learner, course=course)
    Enrollment.objects.create(user=peer, course=course)
    assert "answer" not in reader.get(url).data["questions"][0]
    assert reader.post(url, {"answers": ["B", "A"]}, format="json").status_code == 400
    response = reader.post(url, {"answers": ["B"], "score": 1}, format="json")
    assert response.data["attempt"]["score"] == 0
    assert reader.get(url).data["attempt"]["answers"] == ["B"]
    assert other.get(url).data["attempt"] is None
    assert reader.post(url, {"answers": ["B"]}, format="json").status_code == 200
    assert reader.post(url, {"answers": ["A"]}, format="json").status_code == 400
    assert PracticeAttempt.objects.count() == 1
    assert other.post(url, {"answers": ["A"]}, format="json").data["attempt"]["score"] == 1
    assert author.get(BASE).data["results"][0]["enrolled"] == 2
    assert update(author, pk, "archive").status_code == 204
    assert reader.get(url).status_code == 404


def test_membership_revocation_cuts_off_practice_and_global_studio(author, reviewer):
    pk, slug = published(author, reviewer)
    school = Institution.objects.create(name="Test", slug="school")
    course = Course.objects.get(pk=pk)
    course.institution = school
    course.save()
    assert author.get(BASE).data["count"] == 0
    assert update(author, pk, "archive").status_code == 404
    reader, learner = account("student")
    Enrollment.objects.create(user=learner, course=course)
    membership = Membership.objects.create(user=learner, institution=school, role="student")
    url = BASE + f"practice/{slug}/"
    assert reader.get(url).status_code == 200
    membership.active = False
    membership.save()
    assert reader.post(url, {"answers": ["A"]}, format="json").status_code == 404
