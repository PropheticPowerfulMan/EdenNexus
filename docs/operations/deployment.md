# Installation and deployment

## Development

Follow the root README for SQLite or local Compose. The Compose setup binds HTTP to loopback, persists PostgreSQL/Redis and uses environment-generated development secrets. It is not internet-facing production infrastructure.

Configuration is explicit: DJANGO_ENV, DJANGO_DEBUG, DJANGO_SECRET_KEY, DATABASE_URL, REDIS_URL, DJANGO_ALLOWED_HOSTS, CSRF_TRUSTED_ORIGINS and Next's server-only API_INTERNAL_URL. The application does not imply that an arbitrary .env file is automatically loaded by a plain Python process; export variables or use Compose's env_file.

## Staging checklist

1. Provision private PostgreSQL and Redis with network access restricted to application identities.
2. Provision a secret manager; generate independent Django, database and journal-encryption keys. Never reuse local development values.
3. Build immutable images, record dependency locks and pin verified image digests for release.
4. Use a verified HTTPS ingress, correct host allowlist, trusted proxy settings, secure cookies and narrow CSRF origins.
5. Run migrations as a one-off controlled job, then collect static assets and start application workers.
6. Run health, session/CSRF, enrollment/progress, journal-confidentiality and cross-tenant checks.
7. Configure logs, metrics, backup encryption, retention, alerts and operator access.
8. Complete the security/accessibility/performance/recovery gates before real user data.

Secure proxy header handling must match the actual load balancer. Never trust X-Forwarded-Proto from an arbitrary client. Database credentials must not be exposed in browser environment variables or logs.

## Release and rollback

CI currently validates source and does not deploy. Establish a staged deployment policy with an operator, release record and rollback criteria. Keep the previous image digest, environment version and compatible database backup. Use expand/contract schema changes where possible. Do not blindly reverse a migration that may discard new user data.

Validate a release in staging, snapshot/backup according to policy, apply the migration job, deploy images and run smoke checks. Roll back images only if schema compatibility is verified. Otherwise restore into a new database and perform an approved recovery procedure. Rehearse both paths before production.

## Unverified prerequisites

The initial host has no Docker executable, so container image build, Compose startup, Nginx configuration and PostgreSQL restore have not been runtime-verified there. The source definitions are provided for reproducibility and must be tested in a Docker-capable environment.
