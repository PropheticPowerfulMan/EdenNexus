# Sign-in and account recovery

## User guide

Use **Manage sessions** after signing in. Start two-step verification with your current password, pair a time-based authenticator and enter the six-digit code. Store the eight recovery codes separately from your device. They appear only once and each works once. A code used to activate verification cannot be used again to log in. Wait for a fresh code. Activation and deactivation sign out the other devices. Administrators must keep two-step verification enabled in production and use the application to sign in before accessing Django administration.

**Forgot password** sends instructions if an eligible account is found. The reset link expires after 30 minutes. Changing your password signs out every session and keeps two-step verification active. A password reset cannot replace a lost authenticator and missing recovery codes. A separately approved identity-verification process is still required for that situation.

## Guide en français

Après la connexion, ouvrez **Gérer les sessions**. Saisissez votre mot de passe, associez une application d’authentification puis confirmez avec le code à six chiffres. Conservez les huit codes de secours en lieu sûr, séparément de votre appareil. Chaque code est utilisable une seule fois. Attendez un nouveau code avant une nouvelle connexion. L’activation ou la désactivation déconnecte les autres appareils. En production, les administrateurs doivent garder la double authentification active et se connecter dans l’application avant d’ouvrir l’administration Django.

Utilisez **Mot de passe oublié** pour recevoir les instructions si votre compte est éligible. Le lien expire après 30 minutes. Le changement de mot de passe ferme toutes les sessions et conserve la double authentification. La perte simultanée de l’application d’authentification et des codes de secours exige une procédure distincte de vérification d’identité.

## Deployment

- Apply the account migrations before deploying the API. Unindexed sessions are rejected. Plan a sign-in cutover.
- Set EDEN_MFA_KEY to a dedicated Fernet key in a secret manager. Preserve it separately in the recovery plan. Replacing it without re-encrypting existing records will make authenticator seeds unreadable. The development fallback is unsuitable for deployment. Recovery codes are stored as keyed digests tied to the account and signing key.
- Configure EDEN_WEB_ORIGIN for the connected HTTPS application. Do not point recovery email at GitHub Pages. Configure authenticated SMTP with TLS, the sender address, shared Redis and a Celery worker. Keep proxy and task logs free of request bodies, emails and credentials. Monitor mail delivery errors. Development without SMTP keeps mail in process memory for tests.
- Queue messages carry an account identifier, issuance time and keyed state fingerprint. The worker rejects old or superseded requests before creating the recovery link. The fragment carries the reset secret directly to the browser. Treat mailbox contents as sensitive.
- The connected API requires session cookies and CSRF on state changes. MFA enrollment is session-bound for ten minutes. Codes use six digits and a 30-second period with one nearby step of clock tolerance. Keep clocks synchronized. The database row lock serializes factor consumption on PostgreSQL, the supported production database.
- Before enabling real accounts, verify SMTP delivery and failure handling with a dedicated test mailbox. Check enrollment, emergency account access, lost-device handling and credential rotation on staging. This release does not implement WebAuthn, verified age or staff-assisted factor recovery.

## Email verification for new accounts

In the connected production application, enter the eight-digit code emailed to you in the same browser within ten minutes. Keep any leading zeros. Each code allows five attempts. A new message replaces your previous code in this browser. If you already have an account, sign in or request a password reset.

Dans l’application connectée en production, saisissez les huit chiffres reçus par courriel, y compris les premiers zéros, dans le même navigateur avant dix minutes. Vous disposez de cinq essais. Un nouvel envoi remplace le code précédent dans ce navigateur. Si votre compte existe déjà, connectez-vous ou demandez une réinitialisation du mot de passe.

Production always requires verification on self-registration. Development can opt in via EDEN_VERIFY_REGISTRATION_EMAIL with the configured Django mail backend. No accounts are created on the first request. Repeat the same registration POST with email_code as a string. Only the verified email address and the browser session are bound to the challenge. Passwords and profile details are validated again on submission and never kept in the challenge. Existing addresses receive the same HTTP 202 response and no code. This flow does not retroactively verify older accounts or accounts created outside self-registration.

Production queues only a random ticket. The worker looks up a short-lived Fernet envelope in shared Redis using a purpose-specific key derived from the Django signing secret. The envelope contains the destination and code. Keep Redis private, authenticated and encrypted in transit. Expiry, cache loss or signing-key rotation invalidate pending registrations. Atomic counters limit mail to three requests per normalized address per thirty minutes alongside API throttling. A separate atomic claim prevents simultaneous reuse. Watch for generic registration mail errors and check the worker queue and SMTP service if delivery fails.
