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
- Before enabling real accounts, verify SMTP delivery and failure handling with a dedicated test mailbox. Check enrollment, emergency account access, lost-device handling and credential rotation on staging. This release does not implement WebAuthn, verified age, address verification or staff-assisted factor recovery.
