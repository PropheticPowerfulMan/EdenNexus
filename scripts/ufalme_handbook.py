"""Build both UFALME Group handbooks from the same bilingual, checked sources."""
from hashlib import sha256
import json

from pathlib import Path
from xml.sax.saxutils import escape

import pymupdf
from PIL import Image
from reportlab.lib import colors
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase.pdfmetrics import stringWidth
from reportlab.pdfgen import canvas
from reportlab.platypus import Paragraph

from generate_project_pdfs import ROOT, GREEN, OBSIDIAN, GOLD, IVORY, MUTED, W, H, fonts
from handbook_chapters import FR, EN, live_chapters

SHOTS = ROOT / "docs/screenshots/public-manual"
PUBLIC = ROOT / "docs/user-guides/public"
SITE = ROOT / "apps/web/public/manual"
OUT = ROOT / "output/pdf"
TMP = ROOT / "tmp/pdfs/ufalme"
M = 36
PAPER = colors.HexColor("#FCFBF6")
RULE = colors.HexColor("#DADFD2")
TINT = colors.HexColor("#E8F0E8")
BRASS = colors.HexColor("#825717")
SOFT = colors.HexColor("#E1E9DE")
BASE = "https://propheticpowerfulman.github.io/EdenNexus/"
FONT = "Interface"
BOLD = "InterfaceBold"
SERIF = "Editorial"


def mark(c, x, y, size, color=GOLD):
    c.saveState()
    c.setFillColor(color)
    c.translate(x, y + size)
    c.scale(size / 563, -size / 563)
    p = c.beginPath()
    p.moveTo(1, 1)
    p.lineTo(151, 1)
    p.lineTo(151, 316)
    p.curveTo(151, 353, 158, 381, 189, 407)
    p.curveTo(218, 432, 255, 444, 285, 443)
    p.curveTo(337, 442, 372, 406, 372, 337)
    p.lineTo(372, 117)
    p.lineTo(300, 159)
    p.curveTo(290, 165, 285, 175, 285, 187)
    p.lineTo(285, 396)
    p.curveTo(256, 369, 249, 338, 249, 295)
    p.lineTo(249, 106)
    p.curveTo(249, 99, 252, 93, 258, 90)
    p.lineTo(389, 11)
    p.curveTo(400, 4, 412, 1, 424, 1)
    p.lineTo(515, 1)
    p.lineTo(515, 315)
    p.curveTo(515, 460, 402, 562, 258, 562)
    p.curveTo(113, 562, 1, 458, 1, 316)
    p.close()
    c.drawPath(p, stroke=0, fill=1)
    c.restoreState()


def label(c, value, x, y, size=10, face=BOLD, color=GREEN, right=False, limit=W-2*M):
    assert stringWidth(value, face, size) <= limit, value
    c.setFont(face, size)
    c.setFillColor(color)
    (c.drawRightString if right else c.drawString)(x, y, value)


def text(c, value, x, top, width, size=12, color=OBSIDIAN, lines=3):
    for pt in [size, size-.5, size-1, size-1.5, size-2]:
        leading = pt * 1.36
        p = Paragraph(escape(value), ParagraphStyle("Guide", fontName=FONT, fontSize=pt,
                                                   leading=leading, textColor=color))
        _, height = p.wrap(width, 1000)
        if height <= leading * lines + 0.01:
            p.drawOn(c, x, top - height)
            return
    raise ValueError(value)


def line(c, y):
    c.setStrokeColor(RULE)
    c.setLineWidth(.65)
    c.line(M, y, W-M, y)


def anchor(c, number, title):
    c.bookmarkPage(f"p{number}")
    c.addOutlineEntry(title, f"p{number}", level=0)


def frame(c, number, fr, heading, category):
    anchor(c, number, heading)
    c.setFillColor(PAPER)
    c.rect(0, 0, W, H, fill=1, stroke=0)
    mark(c, M, H-48, 24, GREEN)
    label(c, "UFALME Group", M+30, H-42, 13, SERIF)
    label(c, category.upper(), W-M, H-41, 9, BOLD, BRASS, right=True, limit=310)
    line(c, H-62)
    label(c, heading, M, H-106, 27, SERIF)
    line(c, 50)
    label(c, "Sommaire" if fr else "Contents", M, 28, 9.5)
    c.linkRect("", "p2", (M, 18, M+74, 46), relative=0, thickness=0)
    label(c, "UFALME GROUP     /     " + ("MANUEL D’UTILISATION" if fr else "USER MANUAL"),
          M+95, 28, 8.5, FONT, MUTED)
    label(c, f"{number:02d}   /   18", W-M, 28, 10, BOLD, GREEN, True)


def cover(c, fr, title, subtitle, edition):
    anchor(c, 1, title)
    c.setFillColor(GREEN)
    c.rect(0, 0, W, H, fill=1, stroke=0)
    mark(c, M, H-86, 50)
    label(c, "UFALME Group", M+61, H-68, 22, SERIF, IVORY)
    label(c, "FR   /   2026" if fr else "EN   /   2026", W-M, H-64, 11, BOLD, GOLD, True)
    c.setStrokeColor(GOLD)
    c.line(M, H-114, W-M, H-114)
    label(c, edition.upper(), M, H-149, 10, BOLD, GOLD)
    label(c, title, M, H-205, 45 if fr else 54, SERIF, IVORY)
    text(c, subtitle, M, H-226, W-2*M, 15, SOFT, 2)
    c.drawImage(str(ROOT/"apps/web/public/kingdom.webp"), 0, 163, width=W, height=W*2/3)
    c.setFillColor(GOLD)
    c.rect(0, 160, W, 3, stroke=0, fill=1)
    label(c, "Le royaume des cieux" if fr else "The kingdom of heaven", M, 118, 18, SERIF, IVORY)
    label(c, "Matthieu 13, 31-32" if fr else "Matthew 13, 31-32", W-M, 119, 11, FONT, IVORY, True)
    label(c, "Ouvrir le sommaire  >" if fr else "Open contents  >", M, 55, 12, BOLD, GOLD)
    c.linkRect("", "p2", (M, 39, M+180, 80), thickness=0)
    label(c, "UFALME GROUP     /     01", W-M, 55, 9, BOLD, SOFT, True)
    c.showPage()


def contents(c, fr, entries, intro, title, edition):
    frame(c, 2, fr, title, edition)
    text(c, intro, M, H-126, W-2*M, 11.5, MUTED)
    for n, item in enumerate(entries, 3):
        y = H-200-(n-3)*36
        label(c, f"{n:02d}", M, y, 11, BOLD, BRASS)
        label(c, item[1], M+42, y, 12.5, FONT, GREEN, limit=W-2*M-75)
        label(c, ">", W-M, y, 12, BOLD, GREEN, True)
        line(c, y-12)
        c.linkRect("", f"p{n}", (M, y-10, W-M, y+21), thickness=0)
    c.showPage()


def chapter(c, fr, number, item, shot):
    key, title, caption, first, second, third, tip = item
    category = "Guide du site" if fr else "Website guide"
    frame(c, number, fr, title, category)
    text(c, caption, M, H-119, W-2*M, 11.5, MUTED, 2)
    w = W-2*M
    h = w*9/16
    top = H-157
    c.drawImage(str(shot), M, top-h, width=w, height=h)
    c.setStrokeColor(RULE)
    c.rect(M, top-h, w, h, stroke=1, fill=0)
    for i, step in enumerate([first, second, third]):
        y = top-h-26-i*70
        c.setFillColor(GREEN)
        c.circle(M+12, y-10, 11, stroke=0, fill=1)
        label(c, str(i+1), M+9, y-13.5, 10, BOLD, IVORY)
        text(c, step, M+38, y, w-38, 12, OBSIDIAN, 3)
    c.setFillColor(TINT)
    c.roundRect(M, 68, w, 86, 10, fill=1, stroke=0)
    label(c, "À RETENIR" if fr else "REMEMBER", M+16, 131, 9, BOLD, BRASS)
    text(c, tip, M+16, 123, w-32, 11.5, GREEN, 3)
    c.showPage()

def screenshot(key, lang, manifest, nav, shots):
    path = shots / f"{lang}-{key}.jpg"
    record, = [entry for entry in manifest if entry["file"] == path.name]
    assert sha256(path.read_bytes()).hexdigest() == record["sha256"], path
    assert record["nav"] == nav and len(nav) == 8
    with Image.open(path) as image:
        assert image.size == (3840, 2160), path
        image.verify()
    return path


def render(pdf, target, lang, entries, public):
    folder = target/lang
    folder.mkdir(exist_ok=True, parents=True)
    end = len(entries)+2
    with pymupdf.open(pdf) as doc:
        assert len(doc) == end and [i[2] for i in doc.get_toc()] == list(range(1, end+1))
        assert doc.metadata["author"] == "UFALME Group"
        assert len(doc[1].get_links()) == end-1
        for i, page in enumerate(doc, 1):
            assert page.get_text().strip()
            for block in page.get_text("blocks"):
                assert block[0] >= -.1 and block[1] >= -.1 and block[2] <= W+.1 and block[3] <= H+.1, (i, block)
            if i > 2:
                assert any((row[2],row[3])==(3840,2160) for row in page.get_images()), i
            dest = folder / f"{i}.webp"
            pix = page.get_pixmap(matrix=pymupdf.Matrix(2.55,2.55), alpha=False)
            with Image.frombytes("RGB", (pix.width, pix.height), pix.samples) as image:
                image.save(dest, "WEBP", quality=87, method=3)
            with Image.open(dest) as check:
                check.load()


def build(lang, public):
    fr = lang == "fr"
    entries = list(FR if fr else EN)
    shots = SHOTS if public else ROOT / "docs/screenshots/site-manual"
    if not public:
        entries = live_chapters(fr)
    log = json.loads((shots/f"{lang}.json").read_text(encoding="utf-8"))["log"]
    nav = log[0]["nav"]
    assert len(log) == len(entries) == 16
    target = PUBLIC if public else SITE
    target.mkdir(exist_ok=True, parents=True)
    pdf = target/f"eden-nexus-{lang}.pdf"
    title = "Manuel d’utilisation" if fr else "User manual"
    contents_title = "Sommaire" if fr else "Contents"
    edition = (("Guide du site public" if public else "Guide du site connecté") if fr else
               ("Public website guide" if public else "Connected website guide"))
    subtitle = ("Apprendre, explorer les indépendances africaines et participer à la vie du forum."
                if fr else "Learn, explore African independence days and take part in the forum.")
    intro = ("Choisissez un chapitre dans le PDF. En ligne, ouvrez Choisir une page ou passez à la vue Texte. Les captures montrent le site public. Les fonctions connectées sont indiquées dans les étapes."
             if fr else "Select a chapter in the PDF. Online, use Choose a page or switch to Text. Screenshots show the public site. The steps identify features requiring a connected account.")
    if not public:
        intro = ("Sur ufalmegroup.com, choisissez une rubrique du menu principal ou un outil personnel. Cliquez sur un chapitre pour y accéder. Les captures montrent le site en ligne." if fr else "At ufalmegroup.com, select a main section or personal tool. Click a chapter to jump to it. Screenshots show the live website.")
    c = canvas.Canvas(str(pdf), pagesize=(W,H), invariant=1, pageCompression=1)
    c.setAuthor("UFALME Group")
    c.setCreator("UFALME Group")
    c.setTitle("UFALME Group | "+title)
    c.setSubject(edition)
    cover(c, fr, title, subtitle, edition)
    contents(c, fr, entries, intro, contents_title, edition)
    pages = [
        {"title":title,"text":"UFALME Group\n\n"+edition+"\n\n"+subtitle+"\n\n"+("Le royaume des cieux · Matthieu 13, 31-32" if fr else "The kingdom of heaven · Matthew 13, 31-32")},
        {"title":contents_title,"text":intro+"\n\n"+"\n".join(f"{n:02d}   {item[1]}" for n,item in enumerate(entries,3))},
    ]
    for n, item in enumerate(entries, 3):
        chapter(c, fr, n, item, screenshot(item[0], lang, log, nav, shots))
        details = [item[2], *(f"{i}. {step}" for i, step in enumerate(item[3:6],1)), item[6]]
        pages.append({"title":item[1],"text":"\n\n".join(details)})
    c.save()
    print(pdf, pdf.stat().st_size, flush=True)
    render(pdf, target, lang, entries, public)
    result = {"bytes":pdf.stat().st_size, "pages":pages}
    if public:
        result.update(edition="public", navigation=nav)
    return result


def combined():
    output = OUT/"eden-nexus-illustrated-user-manual.pdf"
    book = pymupdf.open()
    toc = []
    for lang in ("fr", "en"):
        with pymupdf.open(SITE/f"eden-nexus-{lang}.pdf") as part:
            offset = len(book)
            book.insert_pdf(part)
            toc.extend([[1, title, offset + page] for _, title, page in part.get_toc()])
    book.set_toc(toc)
    book.set_metadata({"title":"UFALME Group | Manuel d’utilisation / User manual","author":"UFALME Group"})
    book.save(output,garbage=4,deflate=True)
    book.close()
    with pymupdf.open(output) as check:
        assert len(check) == 36 and len(check.get_toc()) == 36
        assert len(check[19].get_links()) == len(check[1].get_links()) == 17
        for pg in check:
            pg.get_pixmap(matrix=pymupdf.Matrix(.5,.5))
    report = OUT/"verification.json"
    records = json.loads(report.read_text(encoding="utf-8"))
    records = [r for r in records if Path(r["file"]).name != output.name]
    records.append({"file":output.relative_to(ROOT).as_posix(), "pages":36,
                    "bytes":output.stat().st_size,"rendered_pages":36,"bookmarks":36,
                    "screenshot_count":32,"sha256":sha256(output.read_bytes()).hexdigest()})
    report.write_text(json.dumps(records,indent=2)+"\n",encoding="utf-8")
    return output


def main():
    from reportlab import rl_config
    rl_config.useA85 = False
    fonts()
    TMP.mkdir(exist_ok=True, parents=True)
    OUT.mkdir(exist_ok=True, parents=True)
    for public,target in ((True,PUBLIC),(False,SITE)):
        index = {lang:build(lang,public) for lang in ("fr","en")}
        (target/"index.json").write_text(json.dumps(index,ensure_ascii=False,indent=2)+"\n", encoding="utf-8")
    return combined()


if __name__ == "__main__":
    main()
