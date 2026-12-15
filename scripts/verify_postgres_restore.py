"""Build a logical manifest for the disposable PostgreSQL restore drill only."""

import argparse
import hashlib
import json
import os
import sys
from pathlib import Path

import django
from django.conf import settings
from django.db import IntegrityError, connection, transaction
from psycopg import sql


def require(ok, message):
    if not ok:
        raise SystemExit(message)


def check_target(mode):
    expected = {"prepare": "eden_ci", "verify": "eden_restore"}[mode]
    db = connection.settings_dict
    require(
        settings.DEVELOPMENT
        and connection.vendor == "postgresql"
        and db["HOST"] == "127.0.0.1"
        and str(db["PORT"]) == "55432"
        and db["NAME"] == expected
        and db["USER"] == "eden_ci"
        and settings.JOURNAL_ENCRYPTION_KEY,
        "Expected disposable PostgreSQL configuration and an ephemeral journal key",
    )
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT current_database(), current_user, rolsuper, rolbypassrls, rolcreatedb "
            "FROM pg_roles WHERE rolname = current_user"
        )
        require(
            cursor.fetchone() == (expected, "eden_ci", False, False, False),
            "Unexpected database or role privileges",
        )


def check_answers(student, course):
    from studio.models import Question, Submission

    # Use explicit keys so this rollback-only probe cannot advance sequences.
    with transaction.atomic():
        submission = Submission.objects.create(pk=-1, owner=student, course=course)
        question = Question.objects.create(pk=-1, submission=submission, position=1, answer="A")
        question.answer = "B"
        question.save(update_fields=["answer"])
        try:
            with transaction.atomic():
                question.answer = "C"
                question.save(update_fields=["answer"])
        except IntegrityError as error:
            require(
                error.__cause__.sqlstate == "23514"
                and error.__cause__.diag.constraint_name == "studio_valid_answer",
                "Unexpected constraint failure during answer check",
            )
        else:
            raise SystemExit("Invalid answer accepted")
        transaction.set_rollback(True)


def check_revocation(enrollment):
    from academy.models import Certificate
    from django.utils import timezone

    # Keep both the snapshot and the restored database unchanged.
    with transaction.atomic():
        certificate = Certificate.objects.create(
            enrollment=enrollment, course_title="Restore check", course_title_fr="Restauration"
        )
        current = Certificate.objects.filter(pk=certificate.pk)
        for reason in ("integrity", "issued_in_error"):
            require(current.update(revoked_at=timezone.now(), revocation_reason=reason) == 1,
                    "Valid revocation rejected")
        for invalid in ({"revocation_reason": "unapproved"}, {"revoked_at": None},
                        {"revocation_reason": ""}):
            try:
                with transaction.atomic():
                    current.update(**invalid)
            except IntegrityError as exc:
                require(exc.__cause__.sqlstate == "23514"
                        and exc.__cause__.diag.constraint_name == "certificate_revocation_consistent",
                        "Unexpected revocation constraint failure")
            else:
                raise SystemExit("Invalid certificate revocation accepted")
        transaction.set_rollback(True)


def canonical_constraint(row):
    table, name, definition, validated, kind = row
    if (table, name, kind) == ("academy_certificate", "certificate_revocation_consistent", "c"):
        # Compare the full predicate, allowing precisely PostgreSQL 17's two
        # renderings of the text-array cast. Test both forms behaviourally too.
        prefix = ("CHECK (((((revocation_reason)::text = ''::text) AND (revoked_at IS NULL) "
                  "AND (revoked_by_id IS NULL)) OR (((revocation_reason)::text = ANY (")
        suffix = ")) AND (revoked_at IS NOT NULL))))"
        variants = (
            "(ARRAY['issued_in_error'::character varying, 'integrity'::character varying])::text[]",
            "ARRAY[('issued_in_error'::character varying)::text, ('integrity'::character varying)::text]",
        )
        forms = [prefix + variant + suffix for variant in variants]
        require(definition in forms, "Unrecognized certificate_revocation_consistent definition")
        return table, name, forms[0], validated, kind
    if (table, name, kind) != ("studio_question", "studio_valid_answer", "c"):
        return row
    # PostgreSQL 17 can move the text cast from the array to each element
    # when parsing the DDL emitted by pg_dump. Recognize only these two forms.
    forms = (
        "CHECK (((answer)::text = ANY ((ARRAY['A'::character varying, 'B'::character varying])::text[])))",
        "CHECK (((answer)::text = ANY (ARRAY[('A'::character varying)::text, ('B'::character varying)::text])))",
    )
    require(definition in forms, "Unrecognized studio_valid_answer definition")
    return table, name, forms[0], validated, kind


def fixtures(mode):
    from academy.models import Course, Enrollment
    from accounts.models import User
    from discipleship.models import PrivateJournal
    from institutions.models import Institution, Membership

    course = Course.objects.get(slug="learning-how-to-learn", status=Course.Status.PUBLISHED)
    require(course.lessons.count() == 3, "Incomplete demonstration course")
    marker = "Synthetic restore check"
    if mode == "prepare":
        with transaction.atomic():
            student = User.objects.create_user(
                username="restore", email="restore@example.test", display_name="Restore student"
            )
            school = Institution.objects.create(name="CI school", slug="ci-school")
            Membership.objects.create(institution=school, user=student, role="student")
            Enrollment.objects.create(user=student, course=course)
            PrivateJournal.objects.create(owner=student, title=marker, body=marker)

    student = User.objects.get(username="restore")
    check_answers(student, course)
    Membership.objects.get(user=student, institution__slug="ci-school", active=True, role="student")
    check_revocation(Enrollment.objects.get(user=student, course=course))
    journal = PrivateJournal.objects.get(owner=student)
    require(journal.title == journal.body == marker, "Journal decryption failed")
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT title, body FROM discipleship_privatejournal WHERE id = %s", [journal.pk]
        )
        require(all(marker not in value for value in cursor.fetchone()), "Plaintext in journal")


def manifest(cursor):
    digest = hashlib.sha256()

    def record(group, value):
        # Keep the evidence readable on failure. Never print database rows.
        line = json.dumps((group, value), separators=(",", ":"))
        digest.update(line.encode() + b"\n")
        print(line)

    cursor.execute(
        "SELECT extversion, '[0,0]'::vector <-> '[3,4]'::vector "
        "FROM pg_extension WHERE extname = 'vector'"
    )
    vector = cursor.fetchone()
    require(vector and vector[1] == 5, "pgvector distance check failed")
    record("vector", vector)
    cursor.execute(
        "SELECT table_name, column_name, data_type, is_nullable FROM information_schema.columns "
        "WHERE table_schema = 'public' ORDER BY table_name, ordinal_position"
    )
    for column in cursor.fetchall():
        record("column", column)
    cursor.execute(
        "SELECT conrelid::regclass::text, conname, pg_get_constraintdef(oid), convalidated, contype "
        "FROM pg_constraint WHERE connamespace = 'public'::regnamespace ORDER BY 1, 2"
    )
    constraints = cursor.fetchall()
    require(any(row[4] == "f" for row in constraints), "Missing foreign keys")
    require(all(row[3] for row in constraints), "Unvalidated constraint")
    for constraint in sorted(constraints):
        record("constraint", canonical_constraint(constraint))
    cursor.execute(
        "SELECT tablename, policyname, permissive, roles, cmd, qual, with_check "
        "FROM pg_policies WHERE schemaname = 'public' ORDER BY tablename, policyname"
    )
    policies = cursor.fetchall()
    require(policies, "Missing row policies")
    for policy in policies:
        record("policy", policy)
    cursor.execute(
        "SELECT i.relname, pg_get_indexdef(i.oid), x.indisvalid "
        "FROM pg_index x JOIN pg_class i ON i.oid = x.indexrelid "
        "WHERE i.relnamespace = 'public'::regnamespace ORDER BY i.relname"
    )
    indexes = cursor.fetchall()
    require(indexes and all(row[2] for row in indexes), "Invalid or missing indexes")
    for index in sorted(indexes):
        record("index", index)

    cursor.execute("SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY 1")
    tables = cursor.fetchall()
    rows = 0
    for (name,) in tables:
        cursor.execute(
            sql.SQL("SELECT to_jsonb(t)::text FROM public.{} AS t").format(sql.Identifier(name))
        )
        values = sorted(row[0] for row in cursor.fetchall())
        rows += len(values)
        raw = json.dumps(values, separators=(",", ":")).encode()
        record("table", (name, len(values), hashlib.sha256(raw).hexdigest()))

    cursor.execute("SELECT sequencename FROM pg_sequences WHERE schemaname = 'public' ORDER BY 1")
    sequences = cursor.fetchall()
    for (name,) in sequences:
        cursor.execute(
            sql.SQL("SELECT last_value, is_called FROM public.{}").format(sql.Identifier(name))
        )
        record("sequence", (name, cursor.fetchone()))

    return {
        "pgvector": vector[0], "tables": len(tables), "rows": rows, "sequences": len(sequences),
        "constraints": len(constraints), "indexes": len(indexes), "policies": len(policies),
        "sha256": digest.hexdigest(),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("prepare", "verify"))
    mode = parser.parse_args().mode
    require(os.environ.get("EDEN_POSTGRES_CHECKS") == "1", "PostgreSQL drill is disabled")
    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "apps" / "api"))
    os.environ["DJANGO_SETTINGS_MODULE"] = "config.settings"
    django.setup()
    check_target(mode)
    fixtures(mode)
    with connection.cursor() as cursor:
        print(json.dumps(manifest(cursor), sort_keys=True))


if __name__ == "__main__":
    main()
