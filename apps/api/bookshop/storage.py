"""Only a trusted operator imports finished, malware-scanned, print-ready PDFs."""
import hashlib
import os
from io import BytesIO
from pathlib import Path

from cryptography.fernet import Fernet, InvalidToken
from django.conf import settings
from pypdf import PdfReader, PdfWriter, Transformation
from reportlab.pdfgen.canvas import Canvas


MAX_SIZE = 32 * 1024 * 1024
MAX_PAGES = 800
MAX_ENCRYPTED = MAX_SIZE * 4 // 3 + 256


class BookError(Exception):
    """Internal error. Details are for import operators only."""


def public_or_project(path):
    # Docker copies apps/api to /app. The local worktree additionally includes apps/web.
    base = settings.BASE_DIR.resolve()
    project = base.parent.parent if base.parent.name == "apps" else base
    return path.is_relative_to(project) or path.is_relative_to(Path(settings.STATIC_ROOT).resolve())


def vault():
    root = Path(os.getenv("UFALME_BOOK_ROOT", ""))
    if not root.is_absolute() or not root.is_dir():
        raise BookError("Set UFALME_BOOK_ROOT to an existing absolute directory.")
    root = root.resolve()
    if public_or_project(root):
        raise BookError("The book vault must be outside the project and static directories.")
    key = os.getenv("UFALME_BOOK_KEY", "")
    try:
        if key in (settings.SECRET_KEY, settings.JOURNAL_ENCRYPTION_KEY, settings.EDEN_MFA_KEY,
                   *settings.JOURNAL_PREVIOUS_KEYS):
            raise BookError("Use a separate key for the book vault.")
        return root, Fernet(key.encode("ascii"))
    except (ValueError, TypeError) as exc:
        raise BookError("UFALME_BOOK_KEY must be a dedicated Fernet key.") from exc


def location(root, edition):
    return root / (edition.id.hex + ".bin")


def read_master(edition):
    root, cipher = vault()
    path = location(root, edition)
    try:
        if path.is_symlink() or not path.is_file() or path.stat().st_size > MAX_ENCRYPTED:
            raise BookError("Master file missing or too large.")
        data = cipher.decrypt(path.read_bytes(), ttl=None)
        if len(data) > MAX_SIZE or hashlib.sha256(data).hexdigest() != edition.digest:
            raise BookError("Unexpected master digest.")
        return data
    except (InvalidToken, OSError) as exc:
        raise BookError("Cannot open master.") from exc


def load_pdf(data):
    if len(data) > MAX_SIZE or not data.startswith(b"%PDF-"):
        raise BookError("Supply a PDF up to 32 MiB.")
    reader = PdfReader(BytesIO(data), strict=True)
    if reader.is_encrypted or not 1 <= len(reader.pages) <= MAX_PAGES:
        raise BookError("Supply a plain PDF with 1 to 800 pages.")
    root = reader.trailer["/Root"]
    if any(k in root for k in ("/OpenAction", "/AA", "/AcroForm", "/Collection")):
        raise BookError("Export the final document without actions, forms or portfolios.")
    names = root.get("/Names")
    if names and any(k in names.get_object() for k in ("/JavaScript", "/EmbeddedFiles")):
        raise BookError("Scripts and embedded files are not accepted.")
    for page in reader.pages:
        if page.rotation or "/AA" in page or min(page.cropbox.width, page.cropbox.height) < 240:
            raise BookError("Use unrotated pages at least 240 pt wide and high, without page actions.")
        for obj in page.annotations or []:
            annotation = obj.get_object()
            if (annotation.get("/Subtype") != "/Link" or "/AA" in annotation
                    or "/A" in annotation and annotation["/A"].get("/S") != "/GoTo"):
                raise BookError("Only internal navigation links are supported.")
    return reader


def stamp(reference, width):
    output = BytesIO()
    sheet = Canvas(output, pagesize=(width, 14), invariant=1)
    sheet.setFillColorRGB(1, 1, 1)
    sheet.rect(0, 0, width, 14, fill=1, stroke=0)
    sheet.setFillColorRGB(0.07, 0.24, 0.19)
    sheet.setFont("Helvetica", 7)
    sheet.drawCentredString(width / 2, 4, "UFALME Group   |   Licence " + reference)
    sheet.save()
    output.seek(0)
    return PdfReader(output).pages[0]


def personalize(reader, order_id):
    # Keep bookmarks, text and structure. Reserve 14 pt at the foot of each visible page.
    writer = PdfWriter(clone_from=reader)
    stamps = {}
    for page in writer.pages:
        box = page.cropbox
        width = float(box.width)
        if width not in stamps:
            stamps[width] = stamp(order_id.hex, width)
        page.merge_transformed_page(
            stamps[width], Transformation().translate(float(box.left), float(box.bottom))
        )
    writer.add_metadata({"/Subject": f"UFALME Group | Licence {order_id.hex}"})
    output = BytesIO()
    writer.write(output)
    output.seek(0)
    return output
