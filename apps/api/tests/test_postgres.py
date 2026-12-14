"""Opt-in PostgreSQL cases. The normal SQLite run skips this module."""

import os
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest
from django.contrib.auth import get_user_model
from django.db import IntegrityError, connection, connections, transaction
from rest_framework.test import APIClient

from academy.models import Certificate, Course, Enrollment, Lesson, LessonCompletion
from assistants.models import SourceApproval
from core.models import AuditEvent
from institutions.models import Institution, Membership

pytestmark = [
    pytest.mark.skipif(
        os.environ.get("EDEN_POSTGRES_CHECKS") != "1",
        reason="requires the disposable PostgreSQL integration job",
    ),
    pytest.mark.django_db(transaction=True),
]


@pytest.fixture(autouse=True)
def postgres_database(transactional_db):
    assert connection.vendor == "postgresql"
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT current_database(), current_user, rolsuper, rolbypassrls "
            "FROM pg_roles WHERE rolname = current_user"
        )
        assert cursor.fetchone() == ("test_eden_ci", "eden_ci", False, False)


@pytest.fixture
def student():
    return get_user_model().objects.create_user(
        username="student", email="student@example.test", display_name="Student"
    )


def make_course(slug, institution=None):
    return Course.objects.create(
        slug=slug, title="Lesson", title_fr="Cours", category="academy",
        instructor_name="Demo", status=Course.Status.PUBLISHED, institution=institution,
    )


def test_separate_commit_revokes_access_with_another_membership_still_active(student):
    school = Institution.objects.create(name="One", slug="one")
    other = Institution.objects.create(name="Two", slug="two")
    membership = Membership.objects.create(user=student, institution=school, role="student")
    Membership.objects.create(user=student, institution=other, role="admin")
    course = make_course("restricted", school)
    second = make_course("second", other)
    enrollment = Enrollment.objects.create(user=student, course=course)
    certificate = Certificate.objects.create(
        enrollment=enrollment, course_title=course.title, course_title_fr=course.title_fr
    )
    client = APIClient()
    client.force_authenticate(student)
    detail = f"/api/v1/courses/{course.slug}/"
    verify = f"/api/v1/certificates/{certificate.pk}/"
    assert client.get(detail).status_code == client.get(verify).status_code == 200

    def revoke():
        try:
            with transaction.atomic():
                return Membership.objects.filter(pk=membership.pk).update(active=False)
        finally:
            connections.close_all()

    with ThreadPoolExecutor(max_workers=1) as worker:
        assert worker.submit(revoke).result(timeout=15) == 1
    assert client.get(detail).status_code == client.get(verify).status_code == 404
    assert client.post(detail + "enroll/").status_code == 404
    assert client.get("/api/v1/learning/").data["enrollments"] == []
    assert client.get(f"/api/v1/courses/{second.slug}/").status_code == 200


def test_database_rejects_duplicate_membership_and_unbound_approval(student):
    school = Institution.objects.create(name="One", slug="one")
    Membership.objects.create(user=student, institution=school, role="student")
    with pytest.raises(IntegrityError) as duplicate, transaction.atomic():
        Membership.objects.create(user=student, institution=school, role="admin")
    assert duplicate.value.__cause__.sqlstate == "23505"
    assert duplicate.value.__cause__.diag.constraint_name == "unique_institution_member"
    assert Membership.objects.get(user=student).role == "student"

    with pytest.raises(IntegrityError) as invalid, transaction.atomic():
        SourceApproval.objects.create(digest="0" * 64)
    assert invalid.value.__cause__.sqlstate == "23514"
    assert invalid.value.__cause__.diag.constraint_name == "assistant_single_source"


def test_simultaneous_final_lesson_requests_issue_one_certificate(student):
    course = make_course("concurrent")
    lesson = Lesson.objects.create(
        course=course, title="End", title_fr="Fin", body="Read", body_fr="Lire", position=1
    )
    enrollment = Enrollment.objects.create(user=student, course=course)
    endpoint = f"/api/v1/courses/{course.slug}/lessons/{lesson.pk}/complete/"
    start = Barrier(2, timeout=10)

    def finish():
        try:
            client = APIClient()
            client.force_authenticate(get_user_model().objects.get(pk=student.pk))
            with connection.cursor() as cursor:
                cursor.execute("SELECT pg_backend_pid()")
                pid = cursor.fetchone()[0]
            start.wait()
            response = client.post(endpoint)
            assert response.status_code == 200
            assert response.data["progress"] == 100
            return pid, str(response.data["certificate_id"])
        finally:
            connections.close_all()

    with ThreadPoolExecutor(max_workers=2) as workers:
        jobs = [workers.submit(finish) for _ in range(2)]
        results = [job.result(timeout=30) for job in jobs]

    assert len({pid for pid, _ in results}) == 2
    assert LessonCompletion.objects.filter(enrollment=enrollment).count() == 1
    certificate = Certificate.objects.get(enrollment=enrollment)
    assert {value for _, value in results} == {str(certificate.pk)}
    assert AuditEvent.objects.filter(action="certificate.issue").count() == 1
