# Security policy

EDEN NEXUS is an early development release. Do not deploy it with real student records, private spiritual information, payment credentials or minor accounts until the release gates in [the security assessment](docs/security/assessment.md) are verified.

Report suspected vulnerabilities privately to the repository owner through GitHub's private vulnerability reporting feature when enabled. If unavailable, request a private reporting channel without posting exploit details or personal data publicly. No unverified security contact address is supplied.

Include the affected commit, a minimal reproduction, expected and actual authorization behavior, and impact. Use fictional local accounts and redact cookies, tokens, passwords and personal information. Test only local systems or explicitly authorized environments.

Maintainers should acknowledge reports, agree a remediation timeline, validate a fix and coordinate disclosure. Response-time commitments have not yet been established.

Never commit secrets. Rotate exposed credentials; deleting a file does not remove Git history. Keep dependencies patched. Private journals are owner-only: staff status does not grant reading permission. Tenant membership and resource access belong in server-side checks. Private data must not enter external AI, analytics, public caches or screenshots.
