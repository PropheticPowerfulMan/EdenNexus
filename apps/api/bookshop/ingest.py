"""Shared validation for trusted publisher imports, via CLI or administrator."""
import hashlib
import os
import socket
import struct
from pathlib import Path

from django.conf import settings
from django.db import IntegrityError, transaction
from pypdf.errors import PdfReadError
from pypdf.generic import ArrayObject, DictionaryObject, IndirectObject

from .models import Edition
from .provider import mode
from .storage import MAX_SIZE, BookError, load_pdf, location, personalize, vault


CURRENCIES = ["EUR", "USD", "GBP", "CAD"]
DUPLICATE = "Ce PDF existe déjà dans la librairie. This PDF is already in the catalogue."


def scan(data):
    """INSTREAM sends bytes to local clamd. No path or remote address from the request."""
    endpoint = os.getenv("UFALME_CLAMD_SOCKET", "")
    if not endpoint and settings.DEVELOPMENT:
        return
    if not Path(endpoint).is_absolute() or not hasattr(socket, "AF_UNIX"):
        raise BookError("Configure a local ClamAV socket before importing books.")
    try:
        with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as scanner:
            scanner.settimeout(15)
            scanner.connect(endpoint)
            scanner.sendall(b"zINSTREAM\0")
            for i in range(0, len(data), 65536):
                part = data[i:i + 65536]
                scanner.sendall(struct.pack(">I", len(part)) + part)
            scanner.sendall(b"\0\0\0\0")
            reply = b""
            while len(reply) < 256 and b"\0" not in reply:
                chunk = scanner.recv(256)
                if not chunk:
                    break
                reply += chunk
    except OSError as exc:
        raise BookError("The antivirus service is unavailable.") from exc
    if reply != b"stream: OK\0":
        raise BookError("The antivirus service did not approve this file.")


def check_objects(reader):
    """Reject active content, including actions attached to outlines or nested objects."""
    pending = [reader.trailer["/Root"]]
    seen = set()
    checked = 0
    while pending:
        entry = pending.pop()
        checked += 1
        if checked > 300000:
            raise BookError("PDF structure is too complex.")
        if isinstance(entry, IndirectObject):
            key = (entry.idnum, entry.generation)
            if key in seen:
                continue
            seen.add(key)
            entry = entry.get_object()
        if isinstance(entry, DictionaryObject):
            if (any(k in entry for k in ("/JS", "/JavaScript", "/AA", "/EmbeddedFiles", "/RichMediaContent"))
                    or entry.get("/Type") == "/EmbeddedFile"
                    or entry.get("/S") in ("/JavaScript", "/Launch", "/URI", "/GoToE", "/GoToR",
                                           "/SubmitForm", "/ImportData", "/Rendition", "/Sound", "/Movie")):
                raise BookError("Export a static PDF without active content.")
            pending.extend(entry.values())
        elif isinstance(entry, ArrayObject):
            pending.extend(entry)


def prepare(edition, data, *, private_draft=False):
    """Populate only server-owned fields and return encrypted bytes. Never persist plaintext."""
    current = mode()
    if not current:
        raise BookError("Librairie désactivée ou mal configurée. Check the bookshop configuration.")
    if edition.amount_minor != 0 and not 100 <= edition.amount_minor <= 99999999:
        raise BookError("Prix invalide. Enter 0 for members or a price of at least 100 minor units.")
    edition.free = edition.amount_minor == 0
    if current == "members" and not edition.free:
        if not private_draft or edition.listed:
            raise BookError("Décochez la publication pour un livre payant. Only free books are enabled.")
        current = "stripe_live"
    if len(data) > MAX_SIZE or not data.startswith(b"%PDF-"):
        raise BookError("Supply a PDF up to 32 MiB.")
    root, cipher = vault()
    if not os.access(root, os.W_OK):
        raise BookError("The book vault must be writable by this import process.")
    edition.mode = "members" if edition.free and current == "stripe_live" else current
    edition.digest = hashlib.sha256(data).hexdigest()
    modes = ("members", "stripe_live") if edition.mode in ("members", "stripe_live") else (edition.mode,)
    if Edition.objects.filter(mode__in=modes, digest=edition.digest).exists():
        raise BookError(DUPLICATE)
    scan(data)
    try:
        reader = load_pdf(data)
        edition.pages = len(reader.pages)
        check_objects(reader)
        personalize(reader, edition.id)
    except (PdfReadError, ValueError, TypeError, KeyError, AttributeError, IndexError, RecursionError,
            OverflowError, OSError, NotImplementedError) as exc:
        raise BookError("Invalid PDF. Check the export format.") from exc
    return cipher.encrypt(data)


@transaction.atomic
def persist(edition, encrypted):
    if mode() == "members" and not edition.free and edition.listed:
        raise BookError("Publication payante désactivée. Paid publishing disabled.")
    root, _ = vault()
    path = location(root, edition)
    # Claim the unique digest before touching the vault. Two operators may
    # have independently passed the earlier check in prepare().
    try:
        edition.save(force_insert=True)
    except IntegrityError as exc:
        raise BookError(DUPLICATE) from exc
    created = False
    try:
        with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "wb") as dest:
            created = True
            dest.write(encrypted)
            dest.flush()
            os.fsync(dest.fileno())
    except OSError as exc:
        if created:
            path.unlink(missing_ok=True)
        raise BookError("Enregistrement impossible. Check book vault permissions and free space.") from exc
