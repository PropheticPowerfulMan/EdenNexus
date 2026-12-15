# PostgreSQL tenant deployment

The web API and workers require a dedicated PostgreSQL role. Keep the migration owner and backup credentials off the application hosts. A database owner can see every tenant and modify the policies themselves. GitHub Pages runs the public prototype without a database connection.

## Provisioning

Use a dedicated database with a trusted migration owner and the public schema. Before upgrading, drain requests and workers. Take an encrypted backup and test restoration separately.

1. Have the database administrator create a standalone runtime login. An example for a new PostgreSQL database follows. Create the password through your provider's secret-management facility or the interactive psql password prompt. Store the connection URL as a secret. Never reuse a database owner's credentials.

```sql
CREATE ROLE eden_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE
    NOREPLICATION NOBYPASSRLS NOINHERIT;
ALTER ROLE eden_runtime SET search_path = public;
GRANT CONNECT ON DATABASE eden TO eden_runtime;
GRANT USAGE ON SCHEMA public TO eden_runtime;
```

Use your actual database name instead of `eden`. Use a database where PUBLIC and the runtime role cannot create persistent objects in public. Check legacy database defaults before changing shared privileges. The role must have no other role memberships, including optional SET ROLE memberships. Require encrypted connections and restrict network access. The migration owner must own the protected tables, sequences and EDEN functions.

2. Run the following with the **migration owner** connection. Run both commands again after every schema change and restore.

```sh
python apps/api/manage.py migrate --noinput
python apps/api/manage.py grant_runtime_access --role eden_runtime
```

The [access profile](../../apps/api/institutions/privileges.py) lists tables by allowed operations and the sequences used for inserts. It grants explicit helper execution. New tables and sequences receive no automatic permissions. The command adds missing grants in a transaction and fails on excess database object permissions. Review any older grants, default privileges, PUBLIC access or unexpected column grants before retrying. Prefer creating a fresh limited login over changing an existing shared role. Keep the schema dedicated to this application.

3. Connect directly with the **runtime login**. Check the effective permissions using the exact connection configuration intended for web requests and workers.

```sh
python apps/api/manage.py check_tenant_access
```

Do not enable traffic after a failure. Verify sign-in, password reset, enrollment, certificate issue and revocation, private notes, journals, invitations and moderation with fictional accounts before opening traffic. The disposable CI cluster uses SET ROLE from an owner test harness. This is for tests only. A production connection that logs in as the owner and switches role can regain owner privileges.

## Controls and limits

The deployment check compares the effective ACLs against the reviewed profile, including table, column, sequence and grant-option privileges. The web middleware checks the active role, row security, the complete expected set of policies, the course trigger and helper permissions outside development. It rejects unexpected policies, changed operations or predicates, public helper execution, altered helper ownership and unexpected search paths. Preserve policy comments in dumps. Migration `institutions/0004_reading_scope` records fingerprints of PostgreSQL's rendered predicates there. They detect accidental changes under a trusted migration owner. Validate the rendered predicates in staging before a PostgreSQL major upgrade. A different rendering may require a reviewed migration to refresh the fingerprints. Never regenerate a baseline from unreviewed deployed policies.

The application role can append audit events but cannot modify or delete them. It has no direct table grants for sandbox payments or migration history. Hard account removal, institution creation, initial administrator assignment and maintenance require separate, authorized operations. Some tables require UPDATE for row locking. Role assignment, publication, field filtering, retention and other business rules remain application responsibilities.

[Request scope](../../apps/api/institutions/scope.py) binds the actor from a validated Django session for the duration of one transaction. Run trusted jobs with a freshly validated user inside `actor_scope(user)`. Validate membership before selecting a campus. Include lazy query evaluation in the transaction. Only trusted code can supply these settings. Arbitrary SQL access with the runtime credentials would let a caller change the actor. Keep raw database access away from clients. SQLite exercises application controls only.

- Institutional courses, lessons, learning records, studio work and library resources use membership filters. Campus boards require a selected campus. Invitations resolve by digest.
- Journals are owner-only. Reading entries also require that the underlying resource remains published and accessible. Removing membership or unpublishing the resource hides the entry without destroying it.
- Verification uses a single certificate UUID and a published course. Private certificates require an active membership. The API must omit enrollment IDs and student identities from verification responses.
- Migration `institutions/0003_enrolled_course_boundary` prevents a change of institution or prerequisite once a course has enrollments, including bulk updates when the editor cannot see other learners' records. Title edits remain possible.

## Verification and recovery

The [PostgreSQL tests](../../apps/api/tests/test_tenant_isolation.py) use the same grant command in the [disposable workflow](../../.github/workflows/postgres.yml). They exercise HTTP workflows, private reading records, cross-tenant denials, nested transactions and deliberately altered permissions or policies. The restore stage checks the resulting access profile again. A CI pass cannot establish the safety of a separate production database.

To roll back, keep traffic and background tasks stopped. Restore the matching application release, schema, policies, comments, function ownership and grants together. Re-run the runtime check and fictional-account workflows before resuming service. Retain audit records for the change.
