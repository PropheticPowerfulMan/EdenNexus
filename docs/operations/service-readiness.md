# Connecting EDEN NEXUS to services

## What runs where

GitHub Pages serves a public catalogue and bilingual course links, recordings and guides. The export step hashes each inline bootstrap script for the static document's content security policy. The browser smoke test checks that policy and watches for policy violations. GitHub Pages cannot supply every response header, including framing restrictions. Use a separately controlled HTTPS origin for accounts, private content and administration. Keep the public repository free of private catalogues, user databases, credentials and media.

The development server uses in-memory mail when EMAIL_HOST is empty. Test cases inspect messages inside the test process. For a local end-to-end mail test use a development SMTP service supporting STARTTLS or implicit TLS. No secret links are returned by the password request endpoint. Do not route live mail to a test inbox.

## Before connecting a real environment

1. Provision an isolated PostgreSQL database. Back up the existing database and its key set. Set DATABASE_URL separately for the owner migration job and the restricted runtime. Run `python manage.py migrate --noinput` as owner. Follow [tenant setup](../security/tenants.md) and run `python manage.py check_tenant_access` as the runtime user. Never place owner credentials in the web container. The PostgreSQL session variables are set by the application. They do not create a security boundary against arbitrary SQL execution by a compromised runtime.
2. Inject secrets into the service environment. Set DJANGO_ENV to production, DJANGO_DEBUG to false, and a unique high-entropy DJANGO_SECRET_KEY of at least 50 characters. Supply independent URL-safe Fernet keys for EDEN_MFA_KEY and JOURNAL_ENCRYPTION_KEY. Keep keys in a secret manager and back them up separately from the database. Keep the MFA key stable across restarts. Replacing the MFA key without a migration invalidates existing authenticators. Rotating the Django signing key affects session signatures and recovery codes.
3. Set DJANGO_ALLOWED_HOSTS to exact lower-case hosts. Use full HTTPS origins without paths for CSRF_TRUSTED_ORIGINS and EDEN_WEB_ORIGIN. The latter determines recovery links and certificate URLs. Configure a single trusted HTTPS ingress to overwrite X-Forwarded-For and X-Forwarded-Proto. Limit EDEN_TRUSTED_PROXIES to the actual ingress addresses and prevent direct public access to the API. If Django terminates TLS itself, leave the list empty. The checked-in development proxy listens on loopback and uses plain HTTP.
4. Use a private authenticated Redis deployment with transport encryption and an access policy. Set REDIS_URL and run the Celery worker with the same application settings. The tested two-factor limiter uses atomic per-account cache increments alongside Django REST framework source throttles. Monitor cache failures, dispatch failures and mail delivery events. Do not share this Redis namespace with untrusted applications.
5. Configure EMAIL_HOST, EMAIL_PORT, DEFAULT_FROM_EMAIL, EMAIL_HOST_USER and EMAIL_HOST_PASSWORD for the selected service. Use EMAIL_USE_SSL=true for implicit TLS or false for STARTTLS. Verify sender ownership and test recovery with a controlled mailbox. The link expires after 30 minutes. The application removes the token fragment from the location bar. A password reset invalidates sessions and keeps the second factor in place.
6. Run `python manage.py check --deploy` against the actual settings. Review HSTS with the domain owner before enabling preload. The CI script `python scripts/check_deploy.py` uses ephemeral inputs and tests configuration only. It does not contact a provider or attest to the deployment.
7. Rehearse a rollout and restore on a clean environment. Confirm HTTPS, static assets, backup decryption, restricted database access, recovery mail delivery and access to administrative functions through an MFA-enrolled account. Disable release if those checks fail. A previous application release may require the new migrations to remain in place. Test rollback compatibility in staging before changing traffic.

## Registration and administration

Production self-registration requires a single-use code before creating a user. Keep the registration form open and enter all eight digits within ten minutes, using the same browser. For development testing, set `EDEN_VERIFY_REGISTRATION_EMAIL=true` and configure a test mailbox. The flag cannot turn production checks off. Existing accounts and accounts provisioned through administration still need a separate identity review before onboarding.

Only superusers may modify users, credentials of other accounts or group permissions through Django administration. Assign explicit view permissions only where needed. Maintain a separate, monitored administrative account and protect backup codes independently of the authenticator.

## Test the connected application

The [PostgreSQL workflow](../../.github/workflows/postgres.yml) restores a disposable database, runs `python apps/api/manage.py grant_runtime_access --role eden_runtime` as migration owner and checks grants as the runtime role. For real deployments use a dedicated unprivileged role and review the [tenant provisioning guide](../security/tenants.md) before applying the grant profile. Keep owner credentials out of web and worker containers.

The [connected services exercise](../../scripts/check_connected_services.py) uses production settings and a separate PostgreSQL login. It starts a Celery worker and an [aiosmtpd test receiver](https://aiosmtpd.aio-libs.org/en/stable/controller.html) with a short-lived test certificate. The receiver listens only on loopback. It accepts one synthetic address over STARTTLS and never relays mail. Redis is shared by the API and worker. The requests use Django's in-process HTTPS client with CSRF enforcement. This covers secure cookie attributes, registration, private notes, conflicting edits, password recovery, previous-session rejection, reuse prevention and sign-in after recovery.

This exercise cannot certify a public ingress, provider-specific SMTP authentication, DNS configuration or delivery to a real inbox. Before accepting users, repeat the checks with the deployed proxy and a controlled staging mailbox. Confirm delivery failures are observable without logging verification codes, credentials, destination addresses or mail bodies. Test real mail and database failover and review the production grants separately.

## Rotate encryption keys for journals and reading notes

Use the maintenance role and an encrypted, restore-tested backup. Place the new key in JOURNAL_ENCRYPTION_KEY and the old key in JOURNAL_PREVIOUS_KEYS. Separate additional read keys with commas. Coordinate writer cutover to avoid old processes reading data they cannot decrypt. Stop writes during the final verification.

```sh
python manage.py rotate_journal_keys
python manage.py rotate_journal_keys --apply --batch-size 100
python manage.py rotate_journal_keys --require-current
```

The first command checks readability and counts stale rows. Only the second command writes. Each batch is atomic and the command can resume after interruption. A missing key or corrupt token stops processing. Retain old keys for historical backups even after removing them from the application. Run the final check again without old keys. Keep output and audit events free from journal text.

## Remaining evidence

The prototype still needs real provider certification, live mail delivery checks, age verification, passkeys, controlled media uploads with quarantine and scanning, private streaming, payment reconciliation, approved semantic retrieval, independent accessibility and security review, load measurement, monitoring and a live infrastructure restore drill. External model processing and live payments remain disabled. No production credentials are needed for CI.

See the [Django deployment checklist](https://docs.djangoproject.com/en/5.2/howto/deployment/checklist/), [OWASP account recovery guidance](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html) and [OWASP MFA guidance](https://cheatsheetseries.owasp.org/cheatsheets/Multifactor_Authentication_Cheat_Sheet.html).

## Guide rapide en français

Dans **Appareils connectés**, choisissez **Changer le mot de passe** ou **Renouveler les codes de secours**. Confirmez votre identité. Les autres appareils seront déconnectés. Conservez les nouveaux codes dès leur affichage. Le renouvellement invalide toute la série précédente.

Lors d’une inscription en production, gardez la fenêtre ouverte. Saisissez dans le même navigateur les huit chiffres reçus par e-mail dans les dix minutes. Le compte est créé après validation. Un nouvel envoi remplace le code précédent.

Sur la version connectée, ouvrez **Gérer les sessions**, puis **Configurer la vérification**. Confirmez votre mot de passe, scannez le QR avec votre application d’authentification et saisissez le code à six chiffres. Rangez les huit codes de secours séparément de votre téléphone. Chaque code est utilisable une seule fois. Pour récupérer le compte, utilisez **Mot de passe oublié ?**. Le lien reçu par e-mail reste valable 30 minutes et la double authentification reste active.

Le site GitHub Pages propose les contenus publics. Les comptes exigent le serveur Django. Avant le raccordement réel, vérifiez l’envoi des messages, l’accès limité de la base de données, les clés de chiffrement, la sauvegarde et la restauration. Conservez les anciennes clés aussi longtemps que les sauvegardes correspondantes.
