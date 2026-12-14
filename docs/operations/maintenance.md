# Maintenance

Review framework security advisories and dependency updates regularly. Rebuild immutable images after approved patches and run meaningful regression tests. Use staging to verify migrations, cookies, CSRF, certificate issuance and tenant boundaries.

Inspect failed jobs, login abuse, authorization denials, backup age and storage growth. Define owners and alerts rather than relying on unmonitored logs. Keep logs free of secrets and sensitive text. Review staff permissions, institutional memberships, privacy requests and moderation operations.

Back up before risky schema changes, rehearse restore and preserve encryption keys separately. Rotate keys only through a tested data migration; changing a journal key without re-encryption can make existing entries unreadable. Document actual procedures and incidents.

Before enabling any new provider, validate sandbox behavior, timeout/retry policy, webhook signatures, duplicate-event handling, access control, budgets and privacy. Do not enable AI ingestion of sensitive data by default.

See CONTRIBUTING.md for change quality and the testing report for the current baseline.
