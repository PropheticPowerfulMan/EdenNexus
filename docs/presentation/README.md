# UFALME Group manuals and project presentation

## Rebuild the manuals

Run the commands from the repository root. Use a separate documentation environment with ReportLab, Pillow and PyMuPDF. Install Poppler for an independent rendering pass. Fonts are Segoe UI and Georgia on Windows or DejaVu Sans and DejaVu Serif on Linux. Install the web workspace dependencies and a Playwright Chromium browser. The capture scripts also detect Chrome and Edge on Windows.

1. Run `node scripts/capture_public_manual.mjs` against the published application or [a local Pages preview](../operations/github-pages.md). This captures 16 screens in each language. The browser renders a 1536 × 864 viewport at a scale of 2.5, producing 3840 × 2160 images.
2. Check both public capture manifests. Confirm the navigation order, active language and image dimensions against the published website. Use only public views in this reader.
3. Review `scripts/handbook_chapters.py`, then run `python scripts/ufalme_handbook.py` in the documentation environment. The generator checks the screenshots against the recorded hashes, checks page dimensions, links and bookmarks, and renders previews. Each chapter embeds its full 4K screenshot in the PDF. The reader uses smaller WebP previews and a text index.
4. Review both [public PDFs](../user-guides/public/), both [connected PDFs](../../apps/web/public/manual/) and the [combined connected manual](../../output/pdf/eden-nexus-illustrated-user-manual.pdf). For example, run `pdftoppm -scale-to 1100 -png docs/user-guides/public/eden-nexus-fr.pdf tmp/pdfs/ufalme/fr`. Confirm the table of contents on page 2 matches page 18 in each edition. Commit the screenshots, manifests, text, previews, PDFs and verification report together.

The separate administration manual, its sources and its captures are excluded from the public repository and the Pages build.

## Original project presentation

The [presentation](../../output/pdf/eden-nexus-project-presentation.pdf) keeps its original project credits and historical screenshots. It is independent of the current user guides. Follow [the browser test guide](../../tests/e2e/README.md) for the original learning examples. Run `python scripts/generate_project_pdfs.py` only when rebuilding the presentation as well as the manuals. Review every page under `tmp/pdfs/`. The verification report records document checks and does not certify the application.
