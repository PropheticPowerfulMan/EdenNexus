# French screenshots for the illustrated manual

These images come from the running French interface using a fictional adult account and demonstration material. The original French home page capture remains in the directory above. The offline view shows the bilingual library with a French recording.

Les captures proviennent de l’interface française en fonctionnement. Le compte, les réflexions et le paiement simulé sont fictifs. La page hors ligne présente la bibliothèque bilingue et un enregistrement en français.

## Reproduce the manuals

1. Use the [browser setup guide](../../../tests/e2e/README.md). Start the seeded Django development API and Next.js frontend on the local ports 8000 and 3000, with the payment simulator enabled. Use a disposable database. Never point the exercise at a live deployment.
2. The original English examples and French home page come from the existing browser suite. Run `npm run test:e2e` if you need to refresh them.
3. Run `node scripts/capture_manual_fr.mjs` at the repository root. It signs up with a generated address and password, completes an example course, opens the verification page, writes a fictional journal entry and records an example rating. It also checks study tools, campus invitations, simulated payments and saved public audio. It signs out when finished. The script records the URL, viewport, timestamp and SHA-256 checksum for each image in this folder’s separate capture log.
4. Install ReportLab, Pillow, PyMuPDF and Poppler as described in the [PDF guide](../../presentation/README.md). Run `python scripts/generate_localized_manuals.py`. The generator verifies each selected image against the appropriate capture log, checks PDF links, outlines and bounds, renders all pages under `tmp/pdfs/manual` and publishes both PDFs to `apps/web/public/manual`. Visually inspect every rendered page after a change.

The instructions cover the sign-in installation option and the manual reader. The application screenshots predate those controls. They document the observed learning, enrollment and library screens without adding simulated controls.
