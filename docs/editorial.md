# Homepage editor · Édition de l’accueil

## Mode d’emploi

1. Connectez-vous avec un compte de superutilisateur sur le site relié à Django. Terminez la vérification en deux étapes si elle est requise. Ouvrez `/admin/editorial/homepage/`.
2. Modifiez les textes français et anglais séparément. Le titre et sa fin mise en relief forment une seule phrase. Utilisez du texte simple, sans balises. Un champ vide rétablit le texte intégré à l’application pour cette langue.
3. Choisissez une image horizontale et un logo carré dont vous détenez les droits. Pour un logo transparent, privilégiez le PNG ou le WebP. Adaptez la description de l’image d’accueil dans les deux langues. Ne publiez aucune donnée privée.
4. Enregistrez pour publier immédiatement. Vérifiez les deux langues sur ordinateur et téléphone. Pour revenir aux illustrations d’origine, cochez les cases de retour correspondantes, effacez les éventuelles descriptions personnalisées et enregistrez. Le retrait et le remplacement d’une même image s’excluent.

L’enregistrement remplace la version précédente. Conservez les originaux dans un espace privé. Une sauvegarde ou une copie déjà téléchargée peut encore contenir l’ancienne version. Une démonstration GitHub Pages seule ne dispose ni des comptes Django ni de cet éditeur.

## Quick guide

Sign in as a superuser, complete any required second factor, then visit `/admin/editorial/homepage/`. Edit the French and English copy separately. The headline and highlighted ending form one phrase. Empty fields fall back to the built-in copy in the same language. Use plain text and provide accurate image descriptions in both languages.

Upload only images you have permission to publish. Prefer a wide landscape photograph and a square logo with transparency. Saving publishes immediately. Check the public page in both languages and at mobile sizes. To restore a built-in image, tick its reset box, clear any custom description and save. Keep your originals separately because the editor stores only the current optimised version. The static GitHub Pages demo alone cannot run the Django admin.

## Public contract

- `GET /api/v1/editorial/` returns `en` and `fr`. Each contains `welcome`, `headline`, `emphasis`, `introduction`, `tagline`, `foundations`, `generations` and `heroAlt`. The top-level keys `hero` and `logo` contain a same-origin relative path or `null`. Render strings as text. Do not inject HTML.
- `GET /api/v1/editorial/{slot}/{digest}.webp` accepts only `hero` or `logo` and the current lowercase SHA-256 digest of that slot’s WebP. The response has media type `image/webp`. Unknown slots, removed files and superseded content return 404. A digest identifies the public version, so uploading identical output may restore the same URL.
- No public mutation endpoint exists. Keep the API, images and admin on the same origin. The common security middleware sets a same-origin resource policy and disables storage of responses.

## Operations and review

Install the API requirements with the [pyvips binary distribution](https://pypi.org/project/pyvips/) and verify JPEG, PNG and WebP support. Run `python manage.py migrate` under the migration role. The data migration creates the one row with primary key 1. The runtime role needs SELECT and UPDATE on `editorial_homepage` and the existing permissions for sessions, the Django admin log and audit events. Do not grant runtime DELETE. A database check constrains the singleton. Include this table in encrypted backups. Restore both text and image fields together from a consistent snapshot.

Only the JPEG, PNG and WebP memory decoders are selected. Do not pass uploaded paths to the decoder or switch to automatic format detection. The container checks reject APNG and animated WebP before decoding, even when a native reader would otherwise return a still first frame. Static JPEG and WebP fixtures include synthetic orientation and description tags. The tests use no Pillow imports.

The admin requires an active staff superuser even if a staff member has all individual model permissions. The editor does not allow adding or deleting the homepage. Successful changes write `editorial.homepage.text`, `editorial.homepage.hero.replace`, `editorial.homepage.hero.remove`, `editorial.homepage.logo.replace` or `editorial.homepage.logo.remove` audit events in the same transaction. The audit includes the actor and object ID. It omits the uploaded bytes and submitted text.

The [upload checks](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html) accept static JPEG, PNG and WebP only. Files must match their declared MIME type and decode successfully. Each file is limited to 4 MiB, 4,096 pixels per side and 12 million pixels. The server applies orientation, strips metadata and re-encodes the pixels to WebP. Output caps are 2,400 pixels and 2 MiB for the hero, 512 pixels and 512 KiB for the logo. Maintain the reverse proxy request limit to bound multipart requests before Django reads temporary files. Keep image decoders patched. This processor is for the two public images only.

From `apps/api`, use `python -m pytest tests/test_editorial.py`, `python manage.py makemigrations editorial --check --dry-run` and `python manage.py spectacular --validate --fail-on-warn --file <temporary-output.yaml>` with the test settings to check the contract and access rules.

## Verification record

Local verification used Windows, Python 3.11.9, Django 5.2.20, pyvips 3.2.0, libvips 8.18.8 and the isolated SQLite test database. The initial test helper duplicated a session already registered at login, causing thirteen failures before the admin checks could run. Removing that duplicate left the application’s session checks in place. The original fourteen cases passed before the decoder change. The current suite includes four further rejection cases.

| Check | Result |
| --- | --- |
| `python -m pytest tests/test_editorial.py --tb=short --maxfail=3` | 18 passed in 36.02 seconds with libvips. Covers singleton enforcement, anonymous read-only access, staff denial, CSRF, both languages, JPEG/PNG/WebP processing, orientation, transparency, metadata removal, invalid uploads, preservation on error, replacement, deletion and audit events. |
| `python -m pytest tests/test_editorial.py --tb=short --maxfail=4` | 18 passed in 32.87 seconds with the explicit zero metadata mask. Includes animated PNG and WebP, truncated PNG and WebP, malformed JPEG and rejected SVG. |
| `python manage.py makemigrations editorial --settings=config.test_settings --dry-run --check` | No pending model changes. |
| `python manage.py spectacular --settings=config.test_settings --validate --fail-on-warn --file NUL` | Exited successfully on Windows. |
| `python -m bandit -q -r editorial -x editorial/migrations` | Successful static check of the application code. |

These checks do not exercise production PostgreSQL grants, reverse proxy limits, a deployed browser session or backup restoration.
