"""Export the bilingual demo from an isolated, anonymous Django API.

Run with the API virtual environment's Python, from any working directory.
The only output is apps/web/public/catalog.json. Its keys match api(path) in
the web client. Static public UUIDs are deliberately independent of live IDs.
"""

import json
import os
import re
import sys
from datetime import timedelta
from io import StringIO
from pathlib import Path
from uuid import NAMESPACE_URL, uuid5

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "apps/web/public/catalog.json"
PAGE = "count next previous results"
COURSE = (
    "id slug title title_fr summary summary_fr category level duration_minutes "
    "instructor_name image_key lessons enrolled completed_lesson_ids progress certificate_id learning_path"
)
LESSON = "id title title_fr body body_fr position"
RESOURCE = "id title title_fr description description_fr kind body body_fr license author"
HERITAGE = (
    "id slug title title_fr summary summary_fr body body_fr evidence_type "
    "source_title source_url period year"
)


def require(condition, reason):
    if not condition:
        raise RuntimeError(reason)


def check_fields(obj, names):
    # Fail closed if the API starts returning additional fields, including nested data.
    require(isinstance(obj, dict) and set(obj) == set(names.split()), "Review the public API fields")
    for key, value in obj.items():
        if key not in ("lessons", "completed_lesson_ids", "results", "learning_path"):
            require(not isinstance(value, (list, dict)), "Unexpected nested data")


def static_id(key):
    return str(uuid5(NAMESPACE_URL, f"urn:eden-nexus:public-demo:{key}"))


def prepare_database():
    require("django" not in sys.modules, "Run the exporter in its own Python process")
    sys.dont_write_bytecode = True
    sys.path.insert(0, str(ROOT / "apps/api"))
    os.environ.update(
        DJANGO_ENV="development",
        DJANGO_SETTINGS_MODULE="config.settings",
        DJANGO_ALLOWED_HOSTS="testserver",
        DJANGO_DEBUG="false",
        DJANGO_SECRET_KEY="",
        DATABASE_URL="sqlite:///:memory:",
        REDIS_URL="",
        JOURNAL_ENCRYPTION_KEY="",
    )

    import django
    from django.conf import settings
    from django.core.management import call_command

    db = settings.DATABASES["default"]
    require(
        settings.DEVELOPMENT and db["ENGINE"] == "django.db.backends.sqlite3"
        and db["NAME"] == ":memory:" and not settings.REDIS_URL,
        "Export requires an isolated in-memory development database and cache",
    )
    django.setup()
    call_command("migrate", interactive=False, verbosity=0)
    call_command("seed_demo", stdout=StringIO())

    # The catalog sorts by creation time, then title. Clock precision can tie
    # adjacent seed inserts and reorder them. Preserve the fixture sequence in
    # this temporary database before asking DRF to paginate it.
    from academy.models import Course
    from core.management.commands.seed_demo import COURSES

    start = Course.objects.earliest("created_at").created_at
    for position, (slug, *_) in enumerate(COURSES):
        Course.objects.filter(slug=slug).update(created_at=start + timedelta(seconds=position))


def read(path):
    from rest_framework.test import APIClient

    # Each request starts with a fresh client and no session, credentials or cookies.
    response = APIClient().get("/api/v1" + path, HTTP_ACCEPT="application/json")
    require(response.status_code == 200, f"Public request failed for {path}: {response.status_code}")
    require(response.wsgi_request.user.is_anonymous and not response.cookies, "Unexpected session")
    return response.json()


def route(endpoint, number):
    if endpoint == "/teachers/":
        return f"/teachers/?view=published&page={number}"
    return endpoint if number == 1 else f"{endpoint}?page={number}"


def pages(catalog, endpoint):
    teachers = endpoint == "/teachers/"
    number = 1
    seen = 0
    while True:
        key = route(endpoint, number)
        data = read(key)
        check_fields(data, PAGE + (" can_write can_review" if teachers else ""))
        if teachers:
            require(data["can_write"] is False and data["can_review"] is False, "Unexpected privileges")
        require(isinstance(data["results"], list) and data["results"], f"Empty page for {key}")
        if number == 1:
            count = data["count"]
        seen += len(data["results"])
        require(seen <= count == data["count"] and bool(data["next"]) == (seen < count),
                f"Inconsistent pagination for {key}")
        # Never follow API-supplied URLs or publish testserver in the static artifact.
        data["previous"] = route(endpoint, number - 1) if number > 1 else None
        data["next"] = route(endpoint, number + 1) if seen < count else None
        catalog[key] = data
        yield from data["results"]
        if seen == count:
            break
        number += 1


def export():
    prepare_database()
    from django.contrib.auth import get_user_model
    from django.contrib.sessions.models import Session

    catalog = {}
    for course in pages(catalog, "/courses/"):
        check_fields(course, COURSE)
        slug = course["slug"]
        require(re.fullmatch(r"[-a-zA-Z0-9_]+", slug), "Unexpected course slug")
        path = course["learning_path"]
        require(isinstance(path, dict) and set(path) == {"eligible", "prerequisite", "next"},
                "Unexpected path fields")
        require(path["eligible"] is (path["prerequisite"] is None) and isinstance(path["next"], list),
                "Unexpected learner credentials")
        for step in path["next"] + ([] if path["prerequisite"] is None else [path["prerequisite"]]):
            check_fields(step, "slug title title_fr")
            require(re.fullmatch(r"[-a-zA-Z0-9_]+", step["slug"]), "Invalid path destination")
        require(
            course["enrolled"] is False and course["completed_lesson_ids"] == []
            and course["progress"] == 0 and course["certificate_id"] is None,
            "Unexpected learner data",
        )
        detail = f"/courses/{slug}/"
        require(detail not in catalog and read(detail) == course, "Inconsistent public course detail")
        course["id"] = static_id(f"courses/{slug}")
        for lesson in course["lessons"]:
            check_fields(lesson, LESSON)
            lesson["id"] = static_id(f"courses/{slug}/lessons/{lesson['position']}")
        catalog[detail] = course

    for route_key, item in catalog.items():
        if route_key.startswith("/courses/") and "learning_path" in item:
            path = item["learning_path"]
            for step in path["next"] + ([] if path["prerequisite"] is None else [path["prerequisite"]]):
                target = catalog.get("/courses/" + step["slug"] + "/")
                require(target and all(target[k] == v for k, v in step.items()), "Unexpected path destination")

    for reading in pages(catalog, "/heritage/"):
        check_fields(reading, HERITAGE)
        reading["id"] = static_id("heritage/" + reading["slug"])

    resources = {}
    for item in pages(catalog, "/resources/"):
        check_fields(item, RESOURCE)
        resources[item["id"]] = item
        item["id"] = static_id("resources/" + item["title"])

    for material in pages(catalog, "/teachers/"):
        check_fields(material, RESOURCE + " average votes my_score mine")
        require(
            material["mine"] is False and material["my_score"] is None
            and material["average"] is None and material["votes"] == 0,
            "Unexpected teacher account data",
        )
        resource = resources[material["id"]]
        material["id"] = resource["id"]
        require(all(material[k] == value for k, value in resource.items()), "Resource mismatch")
    catalog["/teachers/"] = catalog[route("/teachers/", 1)]

    require(not get_user_model().objects.exists() and not Session.objects.exists(), "Unexpected accounts")
    payload = json.dumps(catalog, indent=2, ensure_ascii=False, sort_keys=True, allow_nan=False) + "\n"
    OUTPUT.write_text(payload, encoding="utf-8", newline="\n")
    print(f"Exported {len(catalog)} anonymous routes to {OUTPUT.relative_to(ROOT).as_posix()}")


if __name__ == "__main__":
    export()
