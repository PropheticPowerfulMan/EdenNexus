# Security architecture

## Trust boundaries

The browser is untrusted. Django owns authentication, object permissions, tenant scope and learning invariants. Cookie sessions are HTTP-only and same-site. Unsafe operations require CSRF. Argon2 is the preferred configured password hasher and password validation is applied at registration.

The local same-origin proxy avoids wildcard CORS. PostgreSQL and Redis are internal Compose services. Application containers run as non-root users. Production settings must reject missing secrets/database configuration and require HTTPS; verify proxy handling at the actual TLS ingress before deployment.

## Sensitive records

Journal reads and writes are author-only. Journals are excluded from ordinary administration. Encryption at rest requires a separately managed key, backup/rotation procedure and recovery test. Staff privileges must never become an implicit permission to read spiritual journals or private communications.

Institution-private course/resource visibility is checked server-side using memberships. Every future tenant-owned table needs a verified tenant boundary. Database row-level isolation remains a production gate until implemented/tested. AI must not receive journals, student records or private resources without an appropriate legal basis and required explicit authorization.

## Content and platform controls

- Publication status must be enforced in queries.
- No arbitrary file upload is exposed until scanning and quarantine exist.
- Certificate issuance requires database-backed lesson completion.
- Django templates/React escaping are used; do not render untrusted HTML unsanitized.
- CSP, framing restrictions and content-type protection are defense-in-depth; inline-style/script exceptions must be assessed before production.
- Rate limits need a shared cache across processes. Login abuse protection requires distributed validation.
- PWA caching must exclude authenticated responses. Logout removes private client state.
- Logs must omit tokens, passwords, journal text, private messages and unnecessary student details.
- Provider keys are server-side only; replaceable adapters need explicit timeouts, network allowlists, budgets and safe failures.

## Release requirements

Implement email verification/recovery, MFA/WebAuthn, session revocation, sensitive audit events, retention/deletion operations, shared abuse prevention, database RLS, monitoring and encrypted recovery. Complete minor safeguarding before allowing minor accounts or adult-to-minor contact. Do not publish a claim of OWASP ASVS or WCAG conformance without an actual scoped assessment.
