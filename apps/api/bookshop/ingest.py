"""Shared validation for trusted publisher imports, via CLI or administrator."""
import hashlib
import os
import socket
import struct
from pathlib import Path

from django.conf import settings
from pypdf.errors import PdfReadError
from pypdf.generic import ArrayObject, DictionaryObject, IndirectObject

from .models import Edition
from .provider import mode
from .storage import MAX_SIZE, BookError, load_pdf, location, personalize, vault


CURRENCIES = ["EUR", "USD", "GBP", "CAD"]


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


def prepare(edition, data):
    """Populate only server-owned fields and return encrypted bytes. Never persist plaintext."""
    if not mode():
        raise BookError("Configure a valid bookshop mode before importing a PDF.")
    if len(data) > MAX_SIZE or not data.startswith(b"%PDF-"):
        raise BookError("Supply a PDF up to 32 MiB.")
    root, cipher = vault()
    if not os.access(root, os.W_OK):
        raise BookError("The book vault must be writable by this import process.")
    edition.mode = mode()
    edition.digest = hashlib.sha256(data).hexdigest()
    if Edition.objects.filter(mode=edition.mode, digest=edition.digest).exists():
        raise BookError("This PDF was already imported in this mode.")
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


def persist(edition, encrypted):
    root, _ = vault()
    path = location(root, edition)
    with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "wb") as dest:
        dest.write(encrypted)
        dest.flush()
        os.fsync(dest.fileno())
    edition.save(force_insert=True)
