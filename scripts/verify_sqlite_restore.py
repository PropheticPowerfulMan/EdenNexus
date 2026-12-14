"""Exercise a local SQLite snapshot and restore. Never modify the source database."""
from contextlib import closing
from pathlib import Path
import hashlib
import sqlite3


def content_digest(db):
    digest = hashlib.sha256()
    for line in db.iterdump():
        digest.update(line.encode("utf-8"))
        digest.update(b"\n")
    return digest.digest()


def main():
    source_path = Path(__file__).resolve().parents[1] / "apps" / "api" / "db.sqlite3"
    if not source_path.is_file():
        raise SystemExit("Run migrate and seed_demo against the local database first.")
    # Keep all snapshots in memory so the check cannot leave journal copies.
    with closing(sqlite3.connect(source_path.as_uri() + "?mode=ro", uri=True)) as source, \
         closing(sqlite3.connect(":memory:")) as snapshot, \
         closing(sqlite3.connect(":memory:")) as restored:
        source.backup(snapshot)
        snapshot.backup(restored)
        if restored.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
            raise SystemExit("Restored database failed integrity check")
        if restored.execute("PRAGMA foreign_key_check").fetchone():
            raise SystemExit("Restored database has broken references")
        if content_digest(snapshot) != content_digest(restored):
            raise SystemExit("Restored records differ from snapshot")
        if restored.execute("SELECT COUNT(*) FROM academy_course").fetchone()[0] == 0:
            raise SystemExit("No courses in fixture")
        print("SQLite online backup and restore passed. Logical contents, integrity and foreign keys match.")


if __name__ == "__main__":
    main()
