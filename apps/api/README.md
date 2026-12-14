# EDEN NEXUS API · development vertical slice

Python 3.11+ with Django 5.2 LTS, DRF, PostgreSQL-compatible relational models, session authentication and OpenAPI.

## Local development (PowerShell)

Run from the repository root:

```powershell
python -m venv apps/api/.venv
apps/api/.venv/Scripts/python.exe -m pip install --upgrade "pip>=26.2" "setuptools>=84.1"
apps/api/.venv/Scripts/python.exe -m pip install -r apps/api/requirements-dev.txt
$env:DJANGO_ENV = 'development'
$env:DJANGO_ALLOWED_HOSTS = 'localhost,127.0.0.1'
$env:CSRF_TRUSTED_ORIGINS = 'http://localhost:3000,http://127.0.0.1:3000'
Set-Location apps/api
.venv/Scripts/python.exe manage.py migrate
.venv/Scripts/python.exe manage.py seed_demo
.venv/Scripts/python.exe manage.py runserver 127.0.0.1:8000
```

Seed is idempotent, creates no accounts, and identifies the demonstration faculty and research prompts. Create your own account through the frontend. For privileged local content editing use `python manage.py createsuperuser`; there are no default passwords.

SQLite, in-memory cache/channel layer and eager Celery are explicit local adapters. Redis and PostgreSQL are required for a multi-process deployment. Channels/Celery entry points are scaffolding; messaging, transcoding and asynchronous production jobs are not implemented.

## HTTP contract

All application routes start with `/api/v1/`. Next.js forwards `/api/*` to this backend so browser sessions stay same-origin. All API responses use `Cache-Control: no-store, private`.

| Method | Path | Behaviour |
| --- | --- | --- |
| GET | health/ | Process health, no dependency health claim |
| GET | auth/csrf/ | Sets CSRF cookie; returns `{csrfToken}` |
| POST | auth/register/ | `{email,password,display_name,locale}`; password >=12 with Django validation; signs in |
| POST | auth/login/ | `{email,password}`; session cookie, generic failure |
| POST | auth/logout/ | Invalidates current session |
| GET | auth/me/ | Current private account; unauthenticated is 403 |
| GET | courses/ | Paginated published, authorized course catalog; `search`, `category` |
| GET | courses/{slug}/ | Course with bilingual lessons and current learner progress |
| POST | courses/{slug}/enroll/ | Idempotent enrollment; 201 new, 200 existing |
| POST | courses/{slug}/lessons/{uuid}/complete/ | Requires enrollment; idempotent completion, issues certificate on all lessons |
| GET | learning/ | Current learner enrollments, progress and completion counts |
| GET | certificates/{uuid}/ | Public verification for public courses. Private certificates require active tenant membership. Learner identity is omitted. |
| GET | resources/ | Published, tenant-scoped original texts; `search`, `kind` |
| GET | heritage/ | Demonstration research prompts and sourced readings |
| GET, POST | journals/ | Owner-only private journal list/create |
| GET, PATCH, DELETE | journals/{uuid}/ | Owner-only; staff/superusers get no override |

CSRF protection applies to all unsafe browser actions including anonymous registration and login. Fetch a fresh token after signing in because Django rotates it. Send `X-CSRFToken` and session cookies. Paginated routes return `{count,next,previous,results}`. No cross-origin wildcard CORS policy is enabled.

Published public lessons are deliberately free to read before enrollment. Enrollment records participation and progress. Certificates are demonstration completion records and are not accredited qualifications. No premium/protected media delivery or accredited grading is claimed.

OpenAPI: `GET /api/schema/`. Generate a local copy with `python manage.py spectacular --file openapi.yaml`. The schema is an integration aid; verify current response examples for complex progress objects.

### Additional workflows

| Path under /api/v1/ | Supported actions |
| --- | --- |
| sessions/ | List current devices, revoke another device via {id}/revoke/, or revoke all other devices via others/ |
| studio/ | Author bilingual course drafts with permission, submit for independent review, and take optional practice quizzes via practice/{slug}/ |
| teachers/ | Submit licensed materials, manage revisions, review a submission, rate an item, report an item or resolve a report |
| campus/ | View active institutions, redeem a single-use invitation, read or submit moderated board posts, and administer eligible memberships |
| assistants/ | Find approved material through local, permission-scoped evidence retrieval |
| billing/ | Development-only checkout and subscription simulation with signed, replay-safe webhook processing |

See the generated [OpenAPI contract](openapi.yaml) for routes, fields and methods. Complex responses include generic object schemas, so use the corresponding tests under each app for examples. [Validation notes](VALIDATION.md) describe coverage and release gates.

## Security boundaries

Institution membership is checked on every relevant read/write endpoint; revoked members lose access immediately. Tenant data has explicit foreign keys and query scoping, but database row-level security and tenant-aware repository enforcement are pending production work. Staff editing currently uses Django admin and must be restricted to trusted local operators.

Journal titles and bodies use authenticated Fernet encryption at rest. Owner-only API filters apply even to staff and superusers. Journals are absent from Django admin. Audit events record actions/object IDs, never journal contents. Database operators with application key access can still decrypt records. No journal data or student data is sent to external AI services.

Production requires:
- `DJANGO_ENV` other than development; `DJANGO_DEBUG=false`.
- A unique random `DJANGO_SECRET_KEY` of at least 50 characters.
- `DATABASE_URL` for PostgreSQL.
- `JOURNAL_ENCRYPTION_KEY`: URL-safe base64 encoding of 32 random bytes (Fernet key).
- Explicit `DJANGO_ALLOWED_HOSTS` and HTTPS `CSRF_TRUSTED_ORIGINS`.
- TLS, secure cookies, Redis-backed shared throttles, secret/key rotation and encrypted backups.
- HSTS is enabled with subdomains. Set `DJANGO_HSTS_PRELOAD=true` only after validating HTTPS across the entire intended domain hierarchy and confirming the preload commitment. The default produces Django warning W021.
- DRF ignores untrusted forwarding headers. Its direct client address is the proxy IP when deployed behind a reverse proxy. Configure trusted proxy rewriting and per-client limits at the edge before broad deployment.

A development-only journal key derives from the development secret for convenient local use. Never deploy that key. Changing a journal key without retaining the previous key makes existing entries unreadable; a managed rotation/migration procedure remains a release blocker.

This release still needs account recovery, MFA/WebAuthn, uploads/scanning, direct messaging, live payment providers, minor age verification, export/deletion workflows and an independent security audit. Billing is a development sandbox. Assistants retrieve approved material locally. It is not production-ready. The private profile default is in place; no public-profile or messaging endpoints exist.

## Tests

From `apps/api` with development environment:

```powershell
.venv/Scripts/python.exe -m pytest
.venv/Scripts/python.exe manage.py check
.venv/Scripts/python.exe -m bandit -r accounts academy assistants billing campus config core discipleship heritage institutions library studio teachers -ll
.venv/Scripts/python.exe -m pip_audit
```

Tests cover anonymous CSRF, registration/login/logout sessions, password rules, auth throttling, publication visibility, cross-tenant denial/revocation, progress ownership, enrollment/completion idempotency, certificate verification privacy, journal ownership including administrator denial, journal ciphertext at rest, security headers and seed repeatability.

