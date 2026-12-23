"""Decode only supported still images and persist freshly encoded pixels."""
from io import BytesIO

from django.core.exceptions import ValidationError
from PIL import Image, ImageOps

MIME_FORMATS = {"image/jpeg": "JPEG", "image/png": "PNG", "image/webp": "WEBP"}
MAX_UPLOAD = 4 * 1024 * 1024
MAX_PIXELS = 12_000_000
MAX_EDGE = 4096
OUTPUT_EDGE = {"hero": 2400, "logo": 512}
OUTPUT_BYTES = {"hero": 2 * 1024 * 1024, "logo": 512 * 1024}


def encode_upload(upload, slot):
    expected = MIME_FORMATS.get(upload.content_type)
    if not expected:
        raise ValidationError("Utilisez un JPEG, un PNG ou un WebP non animé.")
    if not 0 < upload.size <= MAX_UPLOAD:
        raise ValidationError("La taille du fichier doit être comprise entre 1 octet et 4 Mio.")
    # Never pass the supplied name or path to the image library.
    data = upload.read(MAX_UPLOAD + 1)
    if len(data) != upload.size:
        raise ValidationError("Le fichier est incomplet.")
    try:
        with Image.open(BytesIO(data), formats=(expected,)) as image:
            if max(image.size) > MAX_EDGE or image.width * image.height > MAX_PIXELS:
                raise ValidationError("Limite de 4 096 pixels par côté et 12 mégapixels par image.")
            if getattr(image, "is_animated", False):
                raise ValidationError("Les images animées ne sont pas acceptées.")
            image.verify()

        with Image.open(BytesIO(data), formats=(expected,)) as image:
            image.load()
            ImageOps.exif_transpose(image, in_place=True)
            pixels = image.convert("RGBA" if slot == "logo" else "RGB")
            pixels.thumbnail((OUTPUT_EDGE[slot], OUTPUT_EDGE[slot]), Image.Resampling.LANCZOS)
            # Do not propagate embedded GPS, EXIF, ICC or textual metadata.
            pixels.info.clear()
            output = BytesIO()
            pixels.save(output, format="WEBP", quality=86, method=4)
    except (Image.DecompressionBombError, OSError, ValueError, SyntaxError, EOFError, OverflowError) as exc:
        raise ValidationError("Le fichier est invalide ou ne correspond pas au type déclaré.") from exc
    if output.tell() > OUTPUT_BYTES[slot]:
        raise ValidationError("Image trop volumineuse après conversion. Réduisez ses dimensions.")
    return output.getvalue()
