"""PostgreSQL non-owner role checks. The CI test role cannot log in."""
import os
from contextlib import contextmanager

import pytest
from django.contrib.auth import get_user_model
from django.core.exceptions import ImproperlyConfigured
from django.core.management import call_command
from django.db import DatabaseError, connection, transaction
from rest_framework.test import APIClient

from academy.models import Certificate, Course, Enrollment, Lesson, LessonCompletion
from campus.models import Contribution, Invite
from discipleship.models import PrivateJournal
from institutions.models import Institution, Membership
from institutions.scope import (
    actor_scope, bind_certificate, bind_membership, check_runtime_role,
)
from library.models import ReadingEntry, Resource

pytestmark = [
    pytest.mark.skipif(os.environ.get("EDEN_POSTGRES_CHECKS") != "1",
                       reason="requires the disposable PostgreSQL roles"),
    pytest.mark.django_db(transaction=True),
]


@pytest.fixture(autouse=True)
def permissions_for_disposable_database(transactional_db):
    assert connection.vendor == "postgresql"
    with connection.cursor() as cursor:
        cursor.execute("SELECT current_database(), current_user")
        assert cursor.fetchone() == ("test_eden_ci", "eden_ci")
    call_command("grant_runtime_access", role="eden_runtime")


@contextmanager
def runtime():
    with transaction.atomic():
        with connection.cursor() as cursor:
            cursor.execute("SET LOCAL ROLE eden_runtime")
            cursor.execute("SELECT current_user, rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user")
            assert cursor.fetchone() == ("eden_runtime", False, False)
        check_runtime_role()
        yield


def user(name):
    return get_user_model().objects.create_user(
        username=name, display_name=name, email=name + "@example.test"
    )


def course(slug, school=None, previous=None):
    return Course.objects.create(
        status="published", slug=slug, title=slug, title_fr=slug, instructor_name="Demo",
        institution=school, category="academy", prerequisite=previous,
    )


def tenant(name, role="student"):
    school = Institution.objects.create(slug=name, name=name)
    return Membership.objects.create(institution=school, user=user(name), role=role)


def test_direct_reads_writes_and_nested_transactions_are_scoped():
    member, outsider = tenant("first"), tenant("second")
    own = course("first", member.institution)
    hidden = course("second", outsider.institution)
    free = course("free")
    Lesson.objects.create(course=hidden, position=1)
    Resource.objects.create(institution=outsider.institution, published=True)
    Enrollment.objects.create(course=hidden, user=outsider.user)
    PrivateJournal.objects.create(owner=outsider.user, title="Other", body="Private")
    with pytest.raises(ImproperlyConfigured):
        check_runtime_role()
    with runtime():
        assert list(Course.objects.all()) == [free]
        assert not Institution.objects.exists()
        with actor_scope(member.user):
            assert set(Course.objects.all()) == {free, own}
            assert list(Membership.objects.all()) == [member]
            assert not Lesson.objects.exists()
            assert not Resource.objects.exists()
            assert not Enrollment.objects.exists()
            assert not PrivateJournal.objects.exists()
            with connection.cursor() as cursor:
                cursor.execute("SELECT id FROM academy_course")
                assert {row[0] for row in cursor.fetchall()} == {own.pk, free.pk}
            assert Course.objects.filter(pk=hidden.pk).update(title="Denied") == 0
            assert Membership.objects.filter(pk=outsider.pk).update(active=False) == 0
            with pytest.raises(DatabaseError) as denied, transaction.atomic():
                PrivateJournal.objects.create(owner=outsider.user, title="Denied", body="Denied")
            assert denied.value.__cause__.sqlstate == "42501"
            with pytest.raises(DatabaseError) as foreign_course, transaction.atomic():
                Enrollment.objects.create(user=member.user, course=hidden)
            assert foreign_course.value.__cause__.sqlstate == "42501"
            with actor_scope(outsider.user):
                assert list(PrivateJournal.objects.values_list("title", flat=True)) == ["Other"]
                assert not Course.objects.filter(pk=own.pk).exists()
            assert not PrivateJournal.objects.exists()
        assert list(Course.objects.all()) == [free]
        assert not PrivateJournal.objects.exists()


@pytest.mark.parametrize("change", [
    "DROP POLICY eden_insert ON academy_enrollment",
    "CREATE POLICY unexpected_policy ON academy_course FOR SELECT USING (true)",
    "ALTER POLICY eden_select ON institutions_membership USING (true)",
    "ALTER FUNCTION eden_member(uuid, boolean) SECURITY INVOKER",
    "ALTER FUNCTION eden_member(uuid, boolean) RESET search_path",
    "GRANT EXECUTE ON FUNCTION eden_actor() TO PUBLIC",
    "ALTER TABLE academy_course DISABLE TRIGGER eden_enrolled_course_boundary",
    "GRANT TRIGGER ON library_readingentry TO eden_runtime",
    "GRANT UPDATE ON core_auditevent TO eden_runtime",
    "GRANT UPDATE (action) ON core_auditevent TO eden_runtime",
    "GRANT SELECT ON django_migrations TO eden_runtime",
    "REVOKE INSERT ON core_auditevent FROM eden_runtime",
    "REVOKE USAGE ON SEQUENCE core_auditevent_id_seq FROM eden_runtime",
])
def test_deployment_rejects_policy_or_grant_drift(change):
    # Every change is isolated inside an owner transaction that rolls back.
    with transaction.atomic():
        with connection.cursor() as cursor:
            cursor.execute(change)
            cursor.execute("SET LOCAL ROLE eden_runtime")
        with pytest.raises(ImproperlyConfigured):
            check_runtime_role()
        transaction.set_rollback(True)


def test_runtime_profile_is_repeatable_and_denies_owner_operations():
    call_command("grant_runtime_access", role="eden_runtime")
    with runtime(), connection.cursor() as cursor:
        cursor.execute("""
            SELECT has_table_privilege('core_auditevent', 'INSERT'),
                   has_table_privilege('core_auditevent', 'UPDATE, DELETE, TRUNCATE'),
                   has_table_privilege('billing_checkout', 'SELECT, INSERT, UPDATE, DELETE'),
                   has_table_privilege('django_migrations', 'SELECT, INSERT, UPDATE, DELETE'),
                   has_schema_privilege('public', 'CREATE')
        """)
        assert cursor.fetchone() == (True, False, False, False, False)


def test_private_reading_entries_require_owner_and_continuing_access():
    member = tenant("first")
    peer = user("classmate")
    Membership.objects.create(user=peer, institution=member.institution)
    resource = Resource.objects.create(institution=member.institution, published=True)
    with runtime(), actor_scope(member.user):
        entry = ReadingEntry.objects.create(user=member.user, resource=resource, annotation="private")
        assert ReadingEntry.objects.get().annotation == "private"
        assert ReadingEntry.objects.filter(pk=entry.pk).update(bookmarked=True) == 1
        with pytest.raises(DatabaseError) as denied, transaction.atomic():
            ReadingEntry.objects.filter(pk=entry.pk).update(user=peer)
        assert denied.value.__cause__.sqlstate == "42501"
    with runtime(), actor_scope(peer):
        assert Resource.objects.filter(pk=resource.pk).exists()
        assert not ReadingEntry.objects.exists()
        assert not ReadingEntry.objects.filter(pk=entry.pk).delete()[0]
    Membership.objects.filter(pk=member.pk).update(active=False)
    with runtime(), actor_scope(member.user):
        assert not ReadingEntry.objects.exists()
    Membership.objects.filter(pk=member.pk).update(active=True)
    Resource.objects.filter(pk=resource.pk).update(published=False)
    with runtime(), actor_scope(member.user):
        assert not ReadingEntry.objects.exists()
    Resource.objects.filter(pk=resource.pk).update(published=True)
    with runtime(), actor_scope(member.user):
        assert ReadingEntry.objects.filter(pk=entry.pk).delete()[0] == 1


def test_membership_suspension_and_selected_campus_are_enforced():
    member, outsider = tenant("first"), tenant("other")
    private = course("first", member.institution)
    Contribution.objects.create(membership=member, state="visible")
    Contribution.objects.create(membership=outsider, state="visible")
    with runtime(), actor_scope(member.user):
        assert not Contribution.objects.exists()
        bind_membership(outsider)
        assert not Contribution.objects.exists()
        bind_membership(member)
        assert list(Contribution.objects.values_list("membership_id", flat=True)) == [member.pk]
        assert Course.objects.filter(pk=private.pk).exists()
    Membership.objects.filter(pk=member.pk).update(active=False)
    with runtime(), actor_scope(member.user):
        bind_membership(member)
        assert not Course.objects.filter(pk=private.pk).exists()
        assert not Contribution.objects.exists()


def test_course_guard_sees_hidden_enrollments_without_exposing_them():
    admin = tenant("first", "admin")
    learner = user("learner")
    Membership.objects.create(user=learner, institution=admin.institution, role="student")
    private = course("enrolled", admin.institution)
    previous = course("previous", admin.institution)
    empty = course("empty", admin.institution)
    Enrollment.objects.create(user=learner, course=private)
    with runtime(), actor_scope(admin.user):
        # The course editor does not bind a campus. Only the trigger can see this enrollment.
        assert not Enrollment.objects.filter(course=private).exists()
        target = Course.objects.filter(pk=private.pk)
        assert target.update(title="Edited") == 1
        assert Course.objects.filter(pk=empty.pk).update(prerequisite=previous) == 1
        for changes in ({"institution_id": None}, {"prerequisite_id": previous.pk}):
            with pytest.raises(DatabaseError) as denied, transaction.atomic():
                target.update(**changes)
            assert denied.value.__cause__.sqlstate == "23514"
            assert denied.value.__cause__.diag.constraint_name == "eden_enrolled_course_boundary"
        assert not Enrollment.objects.filter(course=private).exists()
    private.refresh_from_db()
    assert private.institution_id == admin.institution_id
    assert private.prerequisite_id is None
    assert private.title == "Edited"


def test_verification_lookup_and_learning_records_remain_separate():
    learner, unrelated = tenant("learner"), tenant("other")
    free, private = course("free"), course("private", learner.institution)
    public_record = Enrollment.objects.create(user=learner.user, course=free)
    private_record = Enrollment.objects.create(user=learner.user, course=private)
    public_cert = Certificate.objects.create(enrollment=public_record)
    private_cert = Certificate.objects.create(enrollment=private_record)
    lesson = Lesson.objects.create(course=free, position=1)
    LessonCompletion.objects.create(enrollment=public_record, lesson=lesson)
    with runtime():
        assert not Certificate.objects.exists()
        with actor_scope(None):
            bind_certificate(public_cert.pk)
            assert list(Certificate.objects.all()) == [public_cert]
            assert not LessonCompletion.objects.exists()
        assert not Certificate.objects.exists()
        with actor_scope(unrelated.user):
            bind_certificate(private_cert.pk)
            assert not Certificate.objects.exists()
        with actor_scope(learner.user):
            assert len(list(Certificate.objects.select_for_update())) == 2
            assert list(LessonCompletion.objects.values_list("lesson_id", flat=True)) == [lesson.pk]


def test_runtime_http_invitation_campus_and_private_course_workflows():
    admin, other = tenant("admin", "admin"), tenant("other")
    visitor = user("new-member")
    private = course("private", admin.institution)
    lesson = Lesson.objects.create(course=private, position=1)
    admin_client, client = APIClient(), APIClient()
    admin_client.force_login(admin.user)
    client.force_login(visitor)
    root = "/api/v1/campus/"
    board = root + str(admin.institution_id) + "/"
    with runtime():
        assert client.get(board, HTTP_X_EDEN_ACTOR=str(admin.user_id)).status_code == 404
        invite = admin_client.post(board + "invitations/", {}, format="json")
        assert invite.status_code == 201
        form = {"code": invite.data["code"]}
        assert not Invite.objects.exists()
        assert client.post(root + "join/", form, format="json").status_code == 201
        assert client.post(root + "join/", form, format="json").status_code == 404
        assert client.get(board).status_code == 200
        assert client.get(root + str(other.institution_id) + "/").status_code == 404
        submission = client.post(board, {"question": "Why?", "body": "Demo"}, format="json")
        assert submission.status_code == 201
        endpoint = board + "posts/" + str(submission.data["id"]) + "/"
        assert admin_client.post(endpoint, {"action": "publish"}, format="json").status_code == 200
        assert len(client.get(board).data["posts"]) == 1
        detail = "/api/v1/courses/private/"
        assert client.post(detail + "enroll/").status_code == 201
        done = client.post(detail + f"lessons/{lesson.pk}/complete/")
        assert done.status_code == 200
        assert done.data["certificate_id"]
        assert admin_client.get(board).data["metrics"]["completions"] == 1
        assert not Course.objects.filter(pk=private.pk).exists()
