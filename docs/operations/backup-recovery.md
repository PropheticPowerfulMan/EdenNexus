# Backup and disaster recovery

Back up PostgreSQL, approved private object storage, required encryption keys and configuration versions. A database dump alone cannot recover encrypted journals if the key is lost. Keep keys separate from encrypted backups with restricted, audited access. Define legal retention, recovery-point and recovery-time objectives before production; no measured RPO/RTO is claimed.

## Local backup

With the Compose database running:

```powershell
.\scripts\backup-database.ps1
```

The script creates a custom-format pg_dump and SHA256 sidecar under the ignored backups directory. It does not claim encryption: encrypt the resulting archive using your approved backup system before off-device transfer. Grant backup operators only required permissions. Do not commit archives or keys.

## Restore rehearsal

Use a fictional dataset and a NEW, explicit database name:

```powershell
.\scripts\restore-database.ps1 -BackupFile .\backups\eden-TIMESTAMP.dump -TargetDatabase eden_restore_test
.\scripts\restore-database.ps1 -BackupFile .\backups\eden-TIMESTAMP.dump -TargetDatabase eden_restore_test -Execute
```

The first command validates the checksum and prints the intended action. The second creates a new database and restores into it. Existing database names fail rather than being overwritten. The script does not drop databases. A failed restore may leave an incomplete NEW database for inspection.

Point an isolated test application at the restored database. Check row counts, user authentication, memberships, publication scope, lesson progress, certificates and journal decryption using the correct key. Run permission tests and document duration, archive age, errors and results. Do not connect public traffic to a restored database before validation.

## Incident response

Contain access, preserve evidence without unnecessary personal data, rotate affected credentials, select a verified recovery point and restore into isolated infrastructure. Validate data and permission behavior before switching traffic. Record gaps and improve the runbook. The [local SQLite restore check](../../scripts/verify_sqlite_restore.py) passed against the development database. It created a consistent in-memory snapshot, restored a separate in-memory copy and checked integrity, foreign keys and logical data. The PostgreSQL restore drill remains pending because Docker and PostgreSQL are unavailable on this host.

## Local SQLite restore drill

After migrating and seeding, run `python scripts/verify_sqlite_restore.py` from the repository root. The script reads the development database in read-only mode, snapshots it into memory, restores into another empty connection, and checks logical content, references and integrity. It neither writes to the original nor tests PostgreSQL dump encryption, external storage or disaster recovery timing.
