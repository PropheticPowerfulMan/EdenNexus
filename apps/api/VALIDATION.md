# EDEN NEXUS backend verification

14 December 2026. Local Windows development environment with Python 3.11.9, Django 5.2.20, Django REST Framework 3.18.3 and SQLite. The browser and document checks are tracked separately in the project testing report.

| Check | Observed result |
| --- | --- |
| Installation | Recovered from a partial installation by reinstalling four damaged packages. Final `python -m pip check` found no broken requirements. |
| Migrations | Generated the initial schemas, applied them locally, then checked `python manage.py makemigrations --check --dry-run`. No changes detected. |
| Seed | Ran `python manage.py seed_demo`. Live requests returned six courses and six heritage entries. Tests exercised repeat runs and preservation of an existing institution-owned course. The seed creates no accounts. |
| Django | Development system check passed. The restarted loopback server returned 200 for health and 403 for anonymous session listing. The prior process needed a restart after session tracking was added. |
| Tests | First combined run found one sandbox validation failure among 46 cases. Invalid checkout fields now return 400. After additional session, studio and heritage work, `python -m pytest --tb=short` passed 57 tests in 52.36 seconds. |
| OpenAPI | Fixed enum naming and operation ID collisions. The strict schema validation command below passed and generated [openapi.yaml](openapi.yaml). |
| Production settings | Django deployment checks initially flagged overlapping report relations, OpenAPI ambiguities, and the default disabled HSTS preload option. Separate report relations and explicit schema names now resolve the code issues. `check --deploy --fail-level WARNING` passed with ephemeral credentials, HTTPS origins, PostgreSQL and Redis URLs, and `DJANGO_HSTS_PRELOAD=true`. The default still warns W021 intentionally. No external service or HSTS submission was tested. |
| Dependency audit | The initial `pip-audit --local` returned 34 advisory rows including duplicates across five packages. Updated autobahn to 26.11.2, cryptography to 50.0.2, djangorestframework to 3.18.3, pip to 26.3.1 and setuptools to 84.2.1. Updated compatible pyOpenSSL and drf-spectacular. A retry after a DNS interruption reported no known vulnerabilities in this environment. |
| Static analysis | Bandit scanned 3,503 lines including tests within the listed app directories. It reported zero medium and high severity findings. The 243 low findings comprised 242 B101 test assertions and one B105 flag on the fixed local development key. Production startup rejects that key. The top-level tests/ directory was covered by pytest, outside this Bandit invocation. |

## Reproduction

Use the installation steps in [README.md](README.md). Activate the virtual environment and run the following commands in apps/api with development settings.

```sh
python -m pip check
python manage.py check
python manage.py makemigrations --check --dry-run
python manage.py spectacular --validate --fail-on-warn --file openapi.yaml
python -m pytest --tb=short
python -m bandit -r accounts academy assistants billing campus config core discipleship heritage institutions library studio teachers -ll
python -m pip_audit --local --progress-spinner off
```

Use a separate production configuration for the deployment check. Clearing development caches through the test suite is isolated from Redis and live databases. Local SQLite tests do not verify PostgreSQL locking, concurrent writes, tenant-level database policies or pgvector.

## Security limits

The local development key is shared across fresh checkouts unless overridden. Use synthetic records only. Before hosting, provision dedicated keys and verify rotation, encrypted backups, restoration and retention. Infrastructure operators holding application secrets can decrypt journal text. Configure trusted reverse proxy handling and per-user and per-client limits before deployment. Verify independent access reviews, account recovery, multifactor authentication, child safeguarding and file scanning before exposing those workflows. A local audit and Django configuration checks cannot establish release readiness.
