# Project presentation and illustrated manual

The PDF generator uses captures produced by the browser tests. It checks the SHA-256 digest of each image against the capture log. A missing or mismatched capture stops document generation.

1. Follow [the browser test guide](../../tests/e2e/README.md) to run the local application and capture the implemented journeys.
2. Install ReportLab, Pillow and PyMuPDF. Install Poppler to use its rendering engine. The script uses Segoe UI and Georgia on Windows or DejaVu Sans and DejaVu Serif on Linux.
3. Run `python scripts/generate_project_pdfs.py` from the repository root. The outputs are in `output/pdf/`.
4. Review every page under `tmp/pdfs/`. Poppler provides the page renders when available and PyMuPDF provides a fallback. The verification report records page counts, file sizes, bookmarks, image counts, checksums and rendered pages. It does not certify the application.

The presentation explains the vision, module boundaries, deployment architecture, a simplified learning schema, security strategy, business model and phased roadmap. The manual gives English instructions with French guidance for each workflow. Each release should capture the current application again before regenerating these documents.
