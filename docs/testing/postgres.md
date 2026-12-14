# PostgreSQL integration and recovery drill

[PostgreSQL integration and restore](../../.github/workflows/postgres.yml) runs on pull requests, pushes to `main` and manual dispatch. Use **Actions > PostgreSQL integration and restore > Run workflow** on a trusted branch to repeat it. The job has a 15-minute limit and read-only repository permissions.

## Scope

* A fresh GitHub-hosted runner starts PostgreSQL 17 with pgvector, two CPUs, 1 GiB of memory and a loopback-only port. The service, database, credentials and keys are disposable. No production connection settings or secrets are needed.
* A bootstrap role installs the extension in `eden_ci`. Django migrates the schema and loads the bilingual demonstration fixtures as `eden_ci`, a non-superuser. The role temporarily has `CREATEDB` for the separate Django test database. The workflow removes this privilege before the archive step.
* The job passes `--ds=config.settings` because the normal pytest configuration deliberately removes the database URL. The [opt-in tests](../../apps/api/tests/test_postgres.py) verify the active database and role. A committed membership revocation hides the first institution's course, enrollment and certificate while preserving access to another institution. Invalid writes must raise PostgreSQL errors `23505` and `23514` with the expected constraint names. Two synchronized API requests on separate connections must return one certificate ID and create one completion and one issuance audit record.
* The [verification script](../../scripts/verify_postgres_restore.py) adds synthetic membership, enrollment and encrypted journal records to the seeded database. It verifies decryption with the generated key, checks that the marker is absent from the stored journal fields and evaluates a known pgvector distance.
* The service's own PostgreSQL tools create a custom-format `pg_dump` archive. The job checks its SHA-256 digest and uses `pg_restore --single-transaction` into a fresh `eden_restore` database created from `template0`. Bootstrap privileges allow extension creation during restore. The application role then checks pending migrations and reruns the integrity probes. Both manifests must match exactly across public table contents, selected column metadata, constraint and index definitions, sequence positions and extension version. Only aggregate counts and a digest are printed. The archive remains in the runner's private temporary directory until teardown.

## Interpretation

A passing run provides evidence for this small, idle, synthetic dataset on one server. Tenant checks cover application queries and do not demonstrate database row-level security. The vector check covers extension recovery only. This drill does not validate production backup encryption, external key recovery, role provisioning, off-site retention, point-in-time recovery, recovery objectives or concurrent production workloads. The archive checksum detects accidental changes and does not authenticate an untrusted backup.

## Validation record

On 14 December 2026 the Windows preflight parsed the workflow YAML, checked all five shell blocks with Bash and compiled the Python files and key generator. The helper rejected a configuration without the required journal key. Pytest collected 60 cases with PostgreSQL settings. The default SQLite invocation of the three new tests skipped all three as designed. Neither Docker nor PostgreSQL client tools were installed on that workstation. These checks establish syntax, discovery and guard behavior only. For executed PostgreSQL tests and a completed restore comparison, consult the Actions run for the exact commit.
