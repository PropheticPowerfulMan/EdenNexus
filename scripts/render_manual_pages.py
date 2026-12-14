"""Render the local PDF editions to WebP and accessible, reflowable text.

Run python scripts/render_manual_pages.py after generating both PDF editions.
Dependencies are PyMuPDF and Pillow with WebP support.
"""

from __future__ import annotations

import json
from pathlib import Path
import re

from PIL import Image, features
import pymupdf

MANUAL = Path(__file__).resolve().parents[1] / "apps" / "web" / "public" / "manual"
WIDTH = 1350
QUALITY = 86


def single_line(text: str) -> str:
    return " ".join(text.split())


def reflow(page: pymupdf.Page, title: str) -> str:
    """Read the selectable text in authored order, omitting the decorative framing."""
    blocks = [
        block[4].strip() for block in page.get_text("blocks")
        if block[6] == 0 and block[4].strip()
        and (page.number == 0 or 70 < block[1] < page.rect.height - 58)
    ]
    if page.number == 0:
        # The cover tagline spans more than one typesetting line.
        title_index = blocks.index(title)
        next_link = next(i for i, block in enumerate(blocks) if block.endswith(">"))
        parts = [
            single_line(" ".join(blocks[:title_index])),
            single_line(" ".join(blocks[title_index+1:next_link])),
            *[single_line(b) for b in blocks[next_link+1:] if not b.isdecimal()],
        ]
        return "\n\n".join(parts)

    if single_line(blocks[0]) != title:
        raise ValueError(f"Missing page heading on page {page.number + 1}")
    if page.number == 1:
        # Replace printed navigation marks with readable numbered entries.
        entries = []
        for block in blocks[2:]:
            n, label = single_line(block.rstrip(">")).split(" ", 1)
            entries.append(f"{int(n)}. {label}")
        return single_line(blocks[1]) + "\n\n" + "\n".join(entries)

    text = "\n".join(blocks[1:])
    steps = re.split(r"(?m)^([123])\n", text)
    if len(steps) != 7 or steps[1::2] != ["1", "2", "3"]:
        raise ValueError(f"Unexpected instructions on page {page.number + 1}")
    end, label, tip = re.split(r"(?m)^(REMEMBER|À RETENIR)\n", steps[-1])
    return "\n\n".join([
        single_line(steps[0]),
        "1. " + single_line(steps[2]),
        "2. " + single_line(steps[4]),
        "3. " + single_line(end),
        label.capitalize() + "\n" + single_line(tip),
    ])


def render(page: pymupdf.Page, output: Path) -> None:
    scale = WIDTH / page.rect.width
    pixmap = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), colorspace=pymupdf.csRGB, alpha=False)
    with Image.frombytes("RGB", (pixmap.width, pixmap.height), pixmap.samples) as image:
        image.save(output, "WEBP", quality=QUALITY, method=4, exact=True)
    # Decode each final file, catching truncated or invalid images before indexing.
    with Image.open(output) as actual:
        actual.load()
        if actual.format != "WEBP" or actual.width != WIDTH or actual.height != pixmap.height:
            raise ValueError(f"Unexpected reader image dimensions {output} {actual.size}")


def edition(lang: str) -> dict:
    source = MANUAL / f"eden-nexus-{lang}.pdf"
    target = MANUAL / lang
    target.mkdir(exist_ok=True)
    pages = []
    with pymupdf.open(source) as pdf:
        toc = pdf.get_toc()
        if len(pdf) != 18 or [i for _, _, i in toc] != list(range(1, len(pdf)+1)):
            raise ValueError(f"{source} requires one bookmark per page")
        for page, (_, heading, number) in zip(pdf, toc, strict=True):
            title = re.sub(r"^\d+[\s.)-]+", "", heading).strip()
            text = reflow(page, title)
            if not title or not text or "\ufffd" in text or "<" in text or ">" in text:
                raise ValueError(f"Unusable text on page {number} of {source}")
            pages.append({"title": title, "text": text})

        for i, page in enumerate(pdf, 1):
            render(page, target / f"{i}.webp")
            print(f"{lang} {i} / {len(pdf)}", flush=True)
    return {"bytes": source.stat().st_size, "pages": pages}


def main() -> None:
    if not features.check("webp"):
        raise RuntimeError("Pillow needs WebP support")
    data = {lang: edition(lang) for lang in ("en", "fr")}
    index = MANUAL / "index.json"
    index.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":"))+"\n", encoding="utf-8")
    if json.loads(index.read_text(encoding="utf-8")) != data:
        raise RuntimeError("Index encoding changed the reader content")
    for lang, content in data.items():
        total = sum(p.stat().st_size for p in (MANUAL / lang).glob("*.webp"))
        print(f"{lang} · {len(content['pages'])} reader pages · {total} WebP bytes")


if __name__ == "__main__":
    main()
