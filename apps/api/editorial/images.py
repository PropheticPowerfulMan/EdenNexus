"""Decode only supported still images and persist freshly encoded pixels."""
from django.core.exceptions import ValidationError

# Use named memory decoders only. Generic format sniffing could enable SVG,
# PDF or other unrelated libvips loaders installed on the host.
MIME_FORMATS = {
    "image/jpeg": "jpegload_buffer",
    "image/png": "pngload_buffer",
    "image/webp": "webpload_buffer",
}
MAX_UPLOAD = 4 * 1024 * 1024
MAX_PIXELS = 12_000_000
MAX_EDGE = 4096
OUTPUT_EDGE = {"hero": 2400, "logo": 512, "portrait": 256}
OUTPUT_BYTES = {"hero": 2 * 1024 * 1024, "logo": 512 * 1024, "portrait": 128 * 1024}
INVALID = "Le fichier est invalide ou ne correspond pas au type déclaré."
ANIMATED = "Les images animées ne sont pas acceptées."


def check_container(data, mime):
    """Reject animation even on builds that silently read only the first frame."""
    if mime == "image/jpeg":
        if not data.startswith(b"\xff\xd8\xff") or not data.endswith(b"\xff\xd9"):
            raise ValidationError(INVALID)
        return
    if mime == "image/png":
        if not data.startswith(b"\x89PNG\r\n\x1a\n"):
            raise ValidationError(INVALID)
        pos = 8
        while pos + 12 <= len(data):
            length = int.from_bytes(data[pos:pos + 4], "big")
            chunk = data[pos + 4:pos + 8]
            pos += length + 12  # size, type, payload and CRC
            if chunk in (b"acTL", b"fcTL", b"fdAT"):
                raise ValidationError(ANIMATED)
            if chunk == b"IEND":
                if length or pos != len(data):
                    raise ValidationError(INVALID)
                return
        raise ValidationError(INVALID)

    if (data[:4] != b"RIFF" or data[8:12] != b"WEBP"
            or int.from_bytes(data[4:8], "little") + 8 != len(data)):
        raise ValidationError(INVALID)
    pos = 12
    while pos + 8 <= len(data):
        chunk = data[pos:pos + 4]
        length = int.from_bytes(data[pos + 4:pos + 8], "little")
        start = pos + 8
        pos = start + length + length % 2  # RIFF chunks are word-aligned
        if pos > len(data) or (chunk == b"VP8X" and length != 10):
            raise ValidationError(INVALID)
        if chunk in (b"ANIM", b"ANMF") or (chunk == b"VP8X" and data[start] & 0x02):
            raise ValidationError(ANIMATED)
    if pos != len(data):
        raise ValidationError(INVALID)


def encode_upload(upload, slot):
    loader = MIME_FORMATS.get(upload.content_type)
    if not loader:
        raise ValidationError("Utilisez un JPEG, un PNG ou un WebP non animé.")
    if not 0 < upload.size <= MAX_UPLOAD:
        raise ValidationError("La taille du fichier doit être comprise entre 1 octet et 4 Mio.")
    data = upload.read(MAX_UPLOAD + 1)
    if len(data) != upload.size:
        raise ValidationError("Le fichier est incomplet.")
    check_container(data, upload.content_type)
    import pyvips

    try:
        decoder = getattr(pyvips.Image, loader)
        image = decoder(data, fail_on="warning")
        edge = max(image.width, image.height)
        if edge > MAX_EDGE or image.width * image.height > MAX_PIXELS:
            raise ValidationError("Limite de 4 096 pixels par côté et 12 mégapixels par image.")
        if image.get_typeof("n-pages") and image.get("n-pages") != 1:
            raise ValidationError(ANIMATED)
        pixels = image.autorot().colourspace("srgb")
        if slot == "hero" and pixels.hasalpha():
            pixels = pixels.flatten()
        if edge > OUTPUT_EDGE[slot]:
            pixels = pixels.resize(OUTPUT_EDGE[slot] / edge, kernel="lanczos3")
        # The zero metadata mask strips EXIF, ICC, XMP and other source metadata.
        output = bytes(pixels.webpsave_buffer(Q=86, effort=4, keep=0))
    except pyvips.Error as exc:
        raise ValidationError(INVALID) from exc
    if len(output) > OUTPUT_BYTES[slot]:
        raise ValidationError("Image trop volumineuse après conversion. Réduisez ses dimensions.")
    return output
