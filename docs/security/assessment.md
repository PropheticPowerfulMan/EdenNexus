# Security assessment

**14 December 2026** · Local Windows development build

The review covered source, application tests, configuration and installed dependencies. Production rollout remains blocked. No independent penetration test, infrastructure audit or compliance certification was completed.

## Evidence

| Check | Local outcome |
| --- | --- |
| Django and SQLite | 57 pytest cases passed in 52.36 seconds. Migration drift check and strict OpenAPI validation passed. Live probes returned 200 for health and 403 for anonymous session listing. |
| Deployment settings | Django deployment checks passed with temporary credentials and explicit HSTS preload enabled. The default leaves preload disabled and reports W021. No production connection or browser preload submission was made. |
| Bandit | 3,503 lines scanned across API packages. Zero medium or high findings. The 243 low flags comprised 242 test assertions and one fixed development key. The latter is restricted to development. |
| Python advisories | Initial audit reported 34 rows including duplicates across five packages. Upgraded autobahn, cryptography, Django REST Framework, pip and setuptools. Follow-up `pip-audit --local` and `pip check` passed. |
| npm advisories | `npm audit` reported zero vulnerabilities across 239 dependencies. |

See the [backend validation record](../../apps/api/VALIDATION.md) and [project test report](../testing/report.md) for evidence and reproduction details. Results apply to the checked versions and environment. No Gitleaks, Trivy, Semgrep or ZAP result is asserted here.

## Findings and controls

- **Tenant and learner privacy.** Private course verification now requires active membership. Tests cover revoked and cross-tenant access, repeated completion and isolation of learner progress. Public verification omits learner identity. The frontend QR code carries the verification URL.
- **Identity.** Password validation and Argon2, CSRF checks, HTTP-only sessions and owner-scoped device revocation are implemented. A missing email match cannot authenticate through a fallback username. DRF ignores untrusted forwarding headers, so a shared proxy can concentrate requests under one IP limit.
- **Journals.** The owner filter applies even to staff and superusers. Titles and bodies use Fernet encryption. The content is excluded from admin browsing, audit payloads, assistant retrieval and offline saves. Application key holders can decrypt records. The local fallback key makes development unsuitable for sensitive records.
- **Publication and community.** Studio and Teachers Hub require separate reviewers through the API. Campus checks active membership and supports reporting and moderation. Invitations are bearer codes valid for 24 hours. Their digest is stored. Redemption does not establish the recipient's identity.
- **Local integrations.** Assistant retrieval checks visibility and the approved edition, limits requests per UTC day and stores aggregate counts. Billing is disabled outside development. The sandbox verifies signatures and event identity transactionally. Invalid checkout fields now return 400 after a test exposed a server error. No live money moves.
- **Browser storage.** The service worker bypasses API requests. Explicitly saved public narration and transcripts persist in IndexedDB across sign-outs and are available to other users of that browser. [Offline instructions](../media.md) explain removal.

## Release gates

Verify PostgreSQL tenant isolation, concurrent writes, shared rate limits, TLS and secure cookie behavior behind the deployed proxy. Restrict direct admin editing, which can bypass review workflows. Establish independent key rotation, encrypted backup restoration, retention and deletion procedures, MFA, account recovery, age assurance and safeguarding operations. Review media distribution rights and protected delivery before hosting third-party content. Test live provider security and operational recovery before enabling external payments or AI.
