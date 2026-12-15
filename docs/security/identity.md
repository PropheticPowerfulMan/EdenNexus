# Sign-in and account recovery

## User guide

Use **Signed-in devices** after signing in. Start two-step verification with your current password, pair a time-based authenticator and enter the six-digit code. Store the eight recovery codes separately from your device. They appear only once and each works once. A code used to activate verification cannot be used again to log in. Wait for a fresh code. Activation and deactivation sign out the other devices. Administrators must keep two-step verification enabled in production and use the application to sign in before accessing Django administration.

**Forgot password** sends instructions if an eligible account is found. The reset link expires after 30 minutes. Changing your password signs out every session and keeps two-step verification active. A password reset cannot replace a lost authenticator and missing recovery codes. A separately approved identity-verification process is still required for that situation.

To **change your password** while signed in, enter your current password and a different password of 12 to 128 characters. If two-step verification is enabled, add a fresh six-digit authenticator code or an unused recovery code. A successful change signs out your other devices and invalidates outstanding password reset links.

To **renew recovery codes**, enter your current password and a fresh verification code. You can also use an unused recovery code. Save the eight replacement codes immediately in a secure location. Every previous code becomes invalid at once. If you close the list without saving it, repeat the operation with a fresh authenticator code.

## Guide en français

Après la connexion, ouvrez **Appareils connectés**. Saisissez votre mot de passe, associez une application d’authentification puis confirmez avec le code à six chiffres. Conservez les huit codes de secours en lieu sûr, séparément de votre appareil. Chaque code est utilisable une seule fois. Attendez un nouveau code avant une nouvelle connexion. L’activation ou la désactivation déconnecte les autres appareils. En production, les administrateurs doivent garder la double authentification active et se connecter dans l’application avant d’ouvrir l’administration Django.

Utilisez **Mot de passe oublié** pour recevoir les instructions si votre compte est éligible. Le lien expire après 30 minutes. Le changement de mot de passe ferme toutes les sessions et conserve la double authentification. La perte simultanée de l’application d’authentification et des codes de secours exige une procédure distincte de vérification d’identité.

Pour **changer votre mot de passe** après la connexion, saisissez votre mot de passe actuel et un nouveau mot de passe distinct de 12 à 128 caractères. Si la double authentification est activée, ajoutez un code à six chiffres de votre application ou un code de secours inutilisé. Les autres appareils sont déconnectés et les liens de réinitialisation en cours deviennent invalides.

Pour **renouveler les codes de secours**, saisissez votre mot de passe actuel et un nouveau code de vérification ou un code de secours inutilisé. Conservez immédiatement les huit nouveaux codes en lieu sûr. Tous les anciens codes sont invalidés et les autres appareils sont déconnectés. Si vous fermez la liste sans la sauvegarder, recommencez avec un nouveau code de votre application d’authentification.

## Authenticated credential changes

Both POST operations use the current session and require CSRF protection. Fetch a fresh CSRF token after success. The API rechecks the current session while holding the user row lock. It consumes the factor, changes credentials, rotates the session, revokes other sessions and records an audit event in one database transaction. A shared per-account limit covers eight factor operations per five minutes, including enrollment, recovery code renewal and authenticated password changes. Respect HTTP 429 and Retry-After. Do not retry a successful operation or cache the returned codes.

- `/api/v1/auth/password/change/` accepts `password`, `new_password` and, for enrolled accounts, `code`. It returns HTTP 204. Password policy errors are reported under `new_password` before consuming a code.
- `/api/v1/auth/mfa/recovery/` accepts `password` and `code` for an enrolled account. It returns HTTP 200 with a one-time `recovery_codes` array. The stored keyed digests replace the entire previous set. The authenticator pairing remains unchanged.

Staff and superusers in production receive `mfa_required_by_policy` even after enrollment. They cannot turn off two-step verification. The Django administration links for changing one's own password lead to **Signed-in devices**. Administrative password changes for other users remain restricted to superusers.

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
