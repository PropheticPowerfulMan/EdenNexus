"""A path is a chain of published courses within one visibility boundary."""
from django.db.models import Exists, OuterRef, Prefetch
from rest_framework.exceptions import PermissionDenied

from .models import Certificate, Course


def with_paths(courses, user):
    links = courses.only("id", "prerequisite_id", "institution_id", "slug", "title", "title_fr")
    if user.is_authenticated:
        courses = courses.annotate(
            earned_requirement=Exists(
                Certificate.objects.filter(
                    enrollment__user=user, enrollment__course_id=OuterRef("prerequisite_id"),
                    revoked_at__isnull=True,
                )
            )
        )
    return courses.prefetch_related(
        Prefetch("prerequisite", queryset=links, to_attr="required_course"),
        Prefetch("followups", queryset=links.order_by("title", "pk")[:6], to_attr="next_courses"),
    )


def step(course):
    return {"slug": course.slug, "title": course.title, "title_fr": course.title_fr}


def describe_path(course):
    previous = course.required_course
    if previous and previous.institution_id != course.institution_id:
        previous = None
    return {
        "prerequisite": step(previous) if previous else None,
        "eligible": (not course.prerequisite_id or bool(previous and getattr(course, "earned_requirement", False))),
        "next": [step(item) for item in course.next_courses if item.institution_id == course.institution_id],
    }


def require_previous(course, user):
    """Call within the same transaction as the enrollment or completion write.

    Lock the credential itself so revocation and use have a defined ordering.
    PostgreSQL's EXISTS optimization may discard FOR UPDATE, so materialize the row.
    """
    if not course.prerequisite_id:
        return
    previous = Certificate.objects.select_for_update(of=("self",)).filter(
        enrollment__user=user, enrollment__course_id=course.prerequisite_id,
        enrollment__course__institution_id=course.institution_id,
        enrollment__course__status=Course.Status.PUBLISHED,
        revoked_at__isnull=True,
    ).only("id").first()
    if not previous:
        raise PermissionDenied("Complete the prerequisite before continuing.")
