# Institutional data access

## Deployment

Run migrations, private imports, bootstrapping and encrypted backup or restore tasks under a dedicated maintenance role. Configure DATABASE_URL separately for each job. Never use a schema owner in the API or request-processing workers. The development Compose database owner is unsuitable for this purpose.

1. Provision an application role without membership of any owner role. Deny superuser, BYPASSRLS, CREATEROLE, CREATEDB and creation of objects in public. The connection should use the public schema. Keep the database private.
2. Run migrations with the owner. Migration institutions/0002_actor_policies installs policies on PostgreSQL only. Keep the owner of its narrow lookup functions separate from runtime and retain the functions’ fixed pg_catalog search path. The functions recheck membership, invitation or certificate context to avoid recursive policy queries.
3. Grant runtime USAGE on the schema and required sequences and the minimum tested per-table DML. For example the institution directory needs SELECT, and application memberships need SELECT, INSERT and UPDATE. Never grant TRUNCATE, ownership or DDL. Use column-specific updates where practical. Recheck grants with each migration. The deliberately broad DML grants to a NOLOGIN role in the disposable PostgreSQL tests are for isolation testing only.
4. Under the web connection run `python manage.py check_tenant_access`. The deployment should stop on a nonzero result. The same checks run inside PostgreSQL web requests outside development. Retry the command after restore and run fictional-account sign-in, enrollment, issue and verification, revocation, journal and invitation workflows before accepting traffic.
5. To roll back, drain requests and jobs before changing migrations. Do not allow an unprotected web release to serve private records. Validate restored roles and policies before bringing the API back online.

## Boundary

The authenticated user comes from Django's validated session. Transaction-local settings in [scope.py](../../apps/api/institutions/scope.py) associate database activity with that user. Campus actions bind the selected institution after membership verification. An invitation is matched by digest. Verification is bound to an exact certificate UUID and a published course. Private courses additionally require active membership. The verification view returns only public certificate fields. Enrollment IDs and student identities must stay out of that response.

The database filters institutional courses, lessons, learning records, studio work, library items, membership and board data, and owner-only journals. The API is still responsible for editorial status, roles, revocations, moderation, and the limited fields returned to each person. Catalog queries may read the actor's active memberships across several institutions. Campus boards require a selected institution. Private journals have no staff exception.

The trusted API controls the transaction settings. They are a safeguard against missed ORM filters. Anyone able to run arbitrary SQL as the runtime role could change them. Keep raw SQL and credentials away from untrusted clients. Do not accept actor settings from HTTP parameters. Protect the identity and operational tables separately by role and API permissions. For a background job, reload and verify the user, enter `actor_scope(user)` and validate any campus membership before binding it. Keep all protected queries within that transaction, including lazy querysets. SQLite exercises application controls only.

The [non-owner tests](../../apps/api/tests/test_tenant_isolation.py) run against a disposable database in the [PostgreSQL workflow](../../.github/workflows/postgres.yml). They cover denied reads and writes, nested scope cleanup, suspension, exact certificate lookup, course progress, invitations and campus moderation. The restore step checks the database guard after pg_restore. A successful automated test does not validate a future host's production grants.
