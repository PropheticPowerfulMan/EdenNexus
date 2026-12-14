"""Generate screenshot-based EDEN NEXUS PDFs. Run after the browser test captures.

Dependency: reportlab. Optional verification/rendering: PyMuPDF (fitz).
No screenshot is synthesized: generation fails if required browser captures are absent.
"""
from __future__ import annotations

import json
import hashlib
import shutil
import subprocess
from pathlib import Path
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas
from reportlab.platypus import Paragraph

ROOT = Path(__file__).resolve().parents[1]
SHOTS = ROOT / 'docs' / 'screenshots'
OUT = ROOT / 'output' / 'pdf'
GREEN = colors.HexColor('#123D30')
OBSIDIAN = colors.HexColor('#0B1915')
GOLD = colors.HexColor('#C9A45C')
IVORY = colors.HexColor('#F5F1E8')
EARTH = colors.HexColor('#A66D48')
MUTED = colors.HexColor('#58645E')
W, H = 595.28, 841.89
M = 43


def fonts():
    windows = Path('C:/Windows/Fonts')
    candidates = [
        ('Interface', windows / 'segoeui.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'),
        ('InterfaceBold', windows / 'segoeuib.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'),
        ('Editorial', windows / 'georgia.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf'),
    ]
    for name, win, linux in candidates:
        path = win if win.exists() else Path(linux)
        if not path.exists():
            raise RuntimeError(f'Missing font {name}; install Segoe UI/Georgia or DejaVu fonts.')
        pdfmetrics.registerFont(TTFont(name, str(path)))
    pdfmetrics.registerFontFamily('Interface', normal='Interface', bold='InterfaceBold')


def logo(c, x, y, scale=1, color=GOLD):
    """Vector equivalent of apps/web/public/logo.svg for the PDF header and watermark."""
    c.saveState()
    c.translate(x, y + 42 * scale)
    c.scale(scale * .61, -scale * .61)
    c.setStrokeColor(color)
    c.setFillColor(color)
    c.setLineCap(1)
    c.setLineJoin(1)
    c.setLineWidth(2.3)
    c.line(32, 15, 32, 60)
    c.line(25, 23, 39, 23)

    def curve(x0, y0, cx, cy, x1, y1):
        p.curveTo((x0 + 2 * cx) / 3, (y0 + 2 * cy) / 3,
                  (x1 + 2 * cx) / 3, (y1 + 2 * cy) / 3, x1, y1)

    p = c.beginPath()
    p.moveTo(32, 47)
    curve(32, 47, 19, 37, 5, 42)
    p.lineTo(5, 57)
    curve(5, 57, 19, 53, 32, 63)
    curve(32, 63, 45, 53, 59, 57)
    p.lineTo(59, 42)
    curve(59, 42, 45, 37, 32, 47)
    p.close()
    p.moveTo(11, 36)
    curve(11, 36, 22, 35, 32, 44)
    curve(32, 44, 42, 35, 53, 36)
    c.drawPath(p)
    c.setLineWidth(1.5)
    p = c.beginPath()
    p.moveTo(24, 34)
    curve(24, 34, 8, 33, 10, 18)
    curve(10, 18, 24, 18, 24, 34)
    p.moveTo(40, 34)
    curve(40, 34, 56, 33, 54, 18)
    curve(54, 18, 40, 18, 40, 34)
    for sign in (-1, 1):
        p.moveTo(32 + sign * 25, 32)
        p.lineTo(32 + sign * 29, 19)
        p.lineTo(32 + sign * 18, 9)
        p.lineTo(32 + sign * 7, 11)
    c.drawPath(p)
    for x0, y0, r in ((32, 7, 3.3), (5, 32, 2.5), (59, 32, 2.5)):
        c.circle(x0, y0, r, stroke=0, fill=1)
    c.restoreState()


def paragraph(c, text, x, y, width=W-2*M, size=11, font='Interface', color=OBSIDIAN, leading=None):
    style = ParagraphStyle('text', fontName=font, fontSize=size, leading=leading or size*1.5,
                           textColor=color, alignment=TA_LEFT, spaceAfter=0)
    p = Paragraph(text, style)
    _, height = p.wrap(width, H)
    if y-height < 28:
        raise RuntimeError(f'Page {c.getPageNumber()} overflows at {text[:65]!r}')
    p.drawOn(c, x, y-height)
    return y-height


def bullet(c, text, y, width=W-2*M, color=OBSIDIAN):
    c.setFillColor(GOLD); c.circle(M+3, y-7, 2, fill=1, stroke=0)
    return paragraph(c, text, M+16, y, width-16, size=10.5, color=color)-10


def page(c, number, chapter, title, subtitle=None):
    anchor = f'page-{number}'
    c.bookmarkPage(anchor)
    c.addOutlineEntry(f'{number:02d}  {title}', anchor)
    c.setFillColor(IVORY); c.rect(0, 0, W, H, fill=1, stroke=0)
    # Premix the watermark with the paper colour for PDF readers without transparency.
    logo(c, W-182, H-247, 3.0, colors.HexColor('#E9E7DE'))
    logo(c, M, H-62, .7, GREEN)
    c.setFont('InterfaceBold', 11); c.setFillColor(GREEN); c.drawString(M+40, H-46, 'EDEN NEXUS')
    c.setFont('Interface', 8); c.setFillColor(MUTED); c.drawRightString(W-M, H-46, chapter.upper())
    c.setStrokeColor(GOLD); c.setLineWidth(.7); c.line(M, H-78, W-M, H-78)
    c.setFont('Interface', 8); c.setFillColor(MUTED)
    c.drawString(M, 32, 'Foundation build | 14 December 2026 | Demonstration content')
    c.drawRightString(W-M, 32, f'{number:02d}')
    y = paragraph(c, title, M, H-105, size=28, font='Editorial', color=GREEN, leading=34)-18
    if subtitle:
        y = paragraph(c, subtitle, M, y, size=11, color=MUTED)-23
    return y


def section(c, title, text, y):
    roomy = c.getPageNumber() in (2, 3, 4, 7)
    y = paragraph(c, title, M, y, size=15 if roomy else 14, font='InterfaceBold', color=GREEN)-8
    return paragraph(c, text, M, y, size=11.5 if roomy else 10.5)-24


def screenshot(c, filename, y, max_height=330, caption=None):
    f = SHOTS / filename
    if not f.exists():
        raise RuntimeError(f'Required actual application screenshot missing: {f}. Run npm run test:e2e first.')
    records = (json.loads(row) for row in (SHOTS / 'capture-log.jsonl').read_text('utf-8').splitlines() if row.strip())
    digest = hashlib.sha256(f.read_bytes()).hexdigest()
    if not any(r['file'] == filename and r.get('sha256') == digest and r.get('kind') == 'actual-running-application' for r in records):
        raise RuntimeError(f'No matching browser capture record for {filename}.')
    img = ImageReader(str(f)); iw, ih = img.getSize()
    width = W-2*M; height = width*ih/iw
    if height > max_height:
        height = max_height; width = height*iw/ih
    x = (W-width)/2
    c.setFillColor(colors.white); c.roundRect(x-5, y-height-5, width+10, height+10, 5, fill=1, stroke=0)
    c.drawImage(img, x, y-height, width=width, height=height)
    y -= height+16
    if caption:
        y = paragraph(c, escape(caption), M, y, size=8, color=MUTED, leading=12)-16
    return y


def box(c, x, y, w, h, title, detail='', fill=GREEN):
    c.setFillColor(fill); c.roundRect(x, y-h, w, h, 6, fill=1, stroke=0)
    paragraph(c, title, x+11, y-10, w-22, size=10, font='InterfaceBold', color=IVORY, leading=13)
    if detail: paragraph(c, detail.replace(chr(10), '<br/>'), x+11, y-29, w-22, size=8, color=IVORY, leading=11)


def line(c, x1, y1, x2, y2):
    c.setStrokeColor(GOLD); c.setLineWidth(1.5); c.line(x1, y1, x2, y2)
    c.setFillColor(GOLD); c.circle(x2, y2, 2.3, fill=1, stroke=0)


def cover(c, manual=False):
    c.bookmarkPage('cover')
    c.addOutlineEntry('EDEN NEXUS', 'cover')
    c.setFillColor(OBSIDIAN); c.rect(0, 0, W, H, fill=1, stroke=0)
    c.setStrokeColor(GREEN); c.setLineWidth(.8)
    for i in range(10):
        c.circle(W+40, H-200, 110+i*27, stroke=1, fill=0)
    logo(c, M, H-134, 1.5)
    paragraph(c, 'GLOBAL EDUCATION &amp; DISCIPLESHIP NETWORK', M, H-170, size=9, font='InterfaceBold', color=GOLD)
    paragraph(c, 'EDEN<br/>NEXUS', M, H-224, size=66, font='Editorial', color=IVORY, leading=76)
    paragraph(c, 'Educate the Mind.<br/>Transform the Soul.<br/>Restore the Identity.', M, 400, size=20, font='Editorial', color=IVORY, leading=29)
    c.setStrokeColor(GOLD); c.line(M, 270, 190, 270)
    paragraph(c, 'ILLUSTRATED USER MANUAL' if manual else 'PROJECT PRESENTATION', M, 241, size=12, font='InterfaceBold', color=GOLD)
    paragraph(c, 'A practical guide to the implemented learning journey.' if manual else 'An educational network for learning, Christian faith and African heritage.', M, 211, width=410, size=12, color=IVORY)
    paragraph(c, 'Founder and Concept Designer<br/><b>LOKALA LOMBOTO Jonathan</b>', M, 123, size=12, color=IVORY)
    paragraph(c, 'Foundation edition | 14 December 2026<br/>Actual application captures. Development build. Production acceptance remains pending.', M, 63, width=470, size=7.5, color=GOLD, leading=11)
    c.setFont('Interface', 8)
    c.setFillColor(GOLD)
    c.drawRightString(W-M, 32, '01')
    c.showPage()


def presentation():
    dest = OUT / 'eden-nexus-project-presentation.pdf'
    c = canvas.Canvas(str(dest), pagesize=(W,H))
    c.setTitle('EDEN NEXUS - Project presentation'); c.setAuthor('LOKALA LOMBOTO Jonathan')
    cover(c)
    y=page(c,2,'Executive summary','A shared campus for learning and faith', 'An inclusive international platform with an explicit Christian identity and a commitment to African historical awareness.')
    y=section(c,'The mission','Connect learners, teachers, Christian mentors, researchers and institutions through useful educational workflows. Knowledge, Faith, Heritage, Excellence, Community and Impact guide the product.',y)
    y=section(c,'The first measurable outcome','A learner creates an account, discovers a published course, enrolls, reads lessons, saves progress and receives a verifiable completion certificate. English and French interfaces support the implemented journey.',y)
    y=section(c,'Who can see what','Private spiritual journals belong to their author. Institutional content requires organization membership. Server-side permission checks, CSRF protection and explicit cache boundaries underpin the foundation.',y)
    y=section(c,'Current release','The first build covers the learning journey and a small public collection. It still needs independent security review, deployment tests and the remaining modules. The acceptance matrix describes the checks required for release.',y)
    paragraph(c,'The worked examples use fictional accounts, original learning material and historical research prompts.',M,y,size=10,color=EARTH)
    c.showPage()
    y=page(c,3,'Functional ecosystem','Learning, teaching and identity','Modules A-E establish the educational and editorial experience.')
    for title,text in [
      ('A | EDEN Academy','Learners can enroll, complete lessons and verify a certificate. Instructor tools support bilingual drafting, independent review and practice questions. Graded assignments and virtual classrooms remain planned.'),
      ('B | EDEN Teachers Hub','Teachers can submit bilingual materials for review and publish revisions. Readers can rate resources or report issues. File scanning, collections, portfolios and collaborative projects remain planned.'),
      ('C | EDEN Discipleship','Courses and private journals support personal reflection. Future plans include Bible reading, mentorship, prayer communities and ministry training. Eden does not rank spiritual growth.'),
      ('D | EDEN African Heritage','A timeline pairs three research prompts with three cited readings. Evidence labels distinguish interpretation from unverified prompts. Expert review, historical maps, oral archives and a digital museum remain planned.'),
      ('E | EDEN Media','Three original mini-lessons include synthetic narration, transcripts, playback speed and optional offline copies in English and French. Video streaming, captions, live events and protected delivery remain planned.')]:
        y=section(c,title,text,y)
    c.showPage()
    y=page(c,4,'Functional ecosystem','Community, research and scale','Modules F-J extend the foundation through separately validated increments.')
    for title,text in [
      ('F | EDEN Connect','Private campus discussions support review and reporting. Public profiles, direct messages and minor accounts still need safeguards, including age verification and controls on contact.'),
      ('G | EDEN Library','Readers can explore and open licensed teaching and research resources. Protected downloads, annotations, citation exports and advanced search require subsequent delivery.'),
      ('H | EDEN AI','Eight study modes search approved material by keyword, subject to access checks and a daily limit. The preview quotes existing passages without calling an external model. Semantic retrieval and answer generation remain planned.'),
      ('I | EDEN Institutions','Institution administrators can invite students, change membership roles, suspend access and review participation counts. Private courses require membership. Branding and database isolation still need work.'),
      ('J | EDEN Administration','Framework administration supports the foundation. Planned product administration adds moderation queues, audited sensitive operations, subscriptions, AI cost controls and data export/deletion.')]:
        y=section(c,title,text,y)
    c.showPage()
    y=page(c,5,'Technical architecture','One application, clear boundaries','A modular monolith keeps deployment understandable while preserving domain ownership.')
    box(c,M,y,W-2*M,64,'Responsive Next.js application','React + strict TypeScript | EN/FR interface | accessible components | public PWA shell')
    line(c,W/2,y-64,W/2,y-91)
    box(c,M,y-91,W-2*M,65,'Same-origin API boundary','Session cookies + CSRF | no-store private data | request validation and object authorization')
    line(c,W/2,y-156,W/2,y-183)
    box(c,M,y-183,W-2*M,82,'Django domain applications','Accounts + institutions | Academy | resources + heritage | private discipleship journal\nDRF schema and event log. Staff cannot browse private journals.')
    line(c,164,y-265,164,y-292); line(c,424,y-265,424,y-292)
    box(c,M,y-292,244,76,'Data and authorized storage','PostgreSQL + pgvector (planned retrieval)\nSQLite for development. Object storage planned.',GREEN)
    box(c,308,y-292,244,76,'Background and delivery','Redis + Celery + Channels configuration\nPlanned media, mail, AI and payment adapters',GREEN)
    y-=402
    y=section(c,'Deployment direction','Docker Compose and a reverse proxy describe the target environment. GitHub Actions provide repeatable checks. Production service integration, operational monitoring and rollback/restore exercises remain release gates.',y)
    paragraph(c,'Diagram describes implemented boundaries and intended integrations. Configured infrastructure is not evidence that every external service has been exercised.',M,y,size=9,color=EARTH)
    c.showPage()
    y=page(c,6,'Database structure','How a learner earns a certificate','A simplified foundation ERD. Full schema details and constraints live in database documentation and migrations.')
    top=y
    box(c,43,top,155,62,'User','Identity, locale and privacy')
    box(c,220,top,155,62,'Membership','User + institution + role')
    box(c,397,top,155,62,'Institution','Tenant boundary')
    line(c,198,top-30,220,top-30); line(c,375,top-30,397,top-30)
    box(c,43,top-116,155,62,'Journal entry','One owner per entry')
    box(c,220,top-116,155,62,'Enrollment','Unique user + course')
    box(c,397,top-116,155,62,'Course','Optional institution')
    line(c,120,top-62,120,top-116)
    line(c,172,top-62,246,top-116)
    line(c,475,top-62,475,top-116)
    line(c,375,top-146,397,top-146)
    box(c,43,top-232,155,62,'Certificate','One per completed enrollment')
    box(c,220,top-232,155,62,'Lesson completion','Unique enrollment + lesson')
    box(c,397,top-232,155,62,'Lesson','Unique position per course')
    line(c,246,top-178,172,top-232)
    line(c,297,top-178,297,top-232)
    line(c,475,top-178,475,top-232)
    line(c,397,top-262,375,top-262)
    y=top-330
    y=section(c,'Integrity and access','The database enforces one enrollment per learner and course. Each lesson can count once per enrollment. The server issues a certificate when every required lesson is complete. Journal access is scoped to the authenticated owner.',y)
    y=section(c,'Editorial and library content','Published resources retain licensing metadata. Historical content retains sources and classification. Future media, communications, payments and AI models must preserve the same ownership and tenant boundaries.',y)
    paragraph(c,'A gold line represents a foreign key. The certificate retains the course title as it appeared on the date of completion.',M,y,size=9,color=EARTH)
    c.showPage()
    y=page(c,7,'Security strategy','How the platform protects learners','Account controls and access checks protect the current learning workflow. The operational controls below still need validation.')
    for title,text in [
      ('Identity and sessions','Learners can review and revoke other sessions. Password checks, CSRF validation and secure production cookie settings protect sign-in. MFA, WebAuthn, recovery and operational abuse controls require further acceptance work.'),
      ('Authorization and confidentiality','Course visibility is evaluated on the server. Institution membership scopes private courses. Journals remain author-only even for staff. Certificates disclose only the minimum verification metadata.'),
      ('Browser and offline safety','A restrictive caching approach excludes API and sensitive personal data from the service worker. Explicit request errors, accessible forms and same-origin API routing reduce accidental disclosure.'),
      ('Production validation','Execute dependency/secret scans, object-access tests, deployment review, PostgreSQL isolation tests, backup restoration and accessibility assessment. Investigate and fix verified critical/high findings before release.'),
      ('Responsible content and AI','Historical publishing requires source review, licensing checks and human moderation. AI output must disclose uncertainty and sources, and must never be represented as divine revelation.')]:
        y=section(c,title,text,y)
    c.showPage()
    y=page(c,8,'Business and roadmap','Sustainable access, staged delivery','Essential discipleship and selected educational and historical materials remain freely accessible.')
    y=section(c,'Configurable freemium model','Free membership covers the first learning journey. Future paid plans could fund tools for teachers and institutional services. Scholarships, sponsorships and voluntary donations could expand access.',y)
    y=section(c,'Replaceable payments','A local adapter simulates card and Mobile Money outcomes. It validates signed events and rejects duplicate effects without collecting payment credentials. Real provider integration and settlement reconciliation remain planned.',y)
    box(c,M,y,244,64,'Free membership','Essential discipleship and selected learning')
    box(c,308,y,244,64,'Student Premium','Proposed enhanced student learning tools')
    box(c,M,y-80,244,64,'Teacher Pro','Proposed professional resource workflows')
    box(c,308,y-80,244,64,'Educator Premium','Proposed advanced educational support')
    box(c,M,y-160,244,64,'Institution','Proposed organization-wide private learning')
    box(c,308,y-160,244,64,'Enterprise','Proposed custom organizational agreements')
    paragraph(c,'The simulation uses sample amounts and a test coupon. It cannot charge a customer or grant a professional role.',M,y-250,size=9,color=EARTH)
    c.showPage()
    y=page(c,9,'Implementation roadmap','Five increments, one standard','Every phase must leave the application runnable and record completed features, tests, risks and pending integrations.')
    for title,text in [
      ('01 | Foundation','Architecture, design system, database, identity, roles and core security boundaries.'),
      ('02 | Educational MVP','Academy learning journey, teaching/library catalogs, essential discipleship and source-aware heritage.'),
      ('03 | Community and institutions','Current work includes campus discussions, membership tools and audio. Planned work covers profiles, safeguarding and mentorship.'),
      ('04 | Intelligence and monetization','The preview supports local source searches and payment simulations. Model integration and provider certification remain open.'),
      ('05 | Production hardening','Measured security, accessibility, performance, restore and deployment evidence with documentation and operational sign-off.')]:
        number, label = title.split(' | ')
        c.setFillColor(GREEN if number != '05' else MUTED)
        c.circle(M+18,y-17,17,fill=1,stroke=0)
        c.setFont('InterfaceBold',10)
        c.setFillColor(IVORY)
        c.drawCentredString(M+18,y-21,number)
        if number != '05':
            c.setStrokeColor(GOLD)
            c.line(M+18,y-36,M+18,y-101)
        paragraph(c,label,M+59,y,W-2*M-59,size=15,font='InterfaceBold',color=GREEN)
        paragraph(c,text,M+59,y-30,W-2*M-59,size=11.5)
        y -= 103
    paragraph(c,'Parts of phases 1 to 4 are available for development testing. The production review depends on the release checks described in the testing report.',M,y,size=9,color=EARTH)
    c.showPage()
    y=page(c,10,'Actual application','A distinctive place to begin','Genuine screenshot from the running development build. Demonstration content is clearly identified in the application.')
    y=screenshot(c,'home-desktop.png',y,350,'The public discovery page in a desktop browser.')
    y=section(c,'Original identity','Obsidian and deep emerald establish a calm foundation. Royal gold and warm ivory support the editorial hierarchy. The book, cross and connection mark reflects learning, faith and shared growth.',y)
    y=section(c,'Designed for participation','Navigation connects learning, resources, heritage and private reflection. The interface avoids fabricated statistics and partner claims. Responsive layouts and language controls support a wider audience.',y)
    c.showPage()
    y=page(c,11,'Actual application','The learning workflow','Course enrollment and progress are backed by authenticated API operations.')
    y=screenshot(c,'learning-lesson.png',y,300,'Enrolled lesson view from the actual application.')
    y=section(c,'From discovery to evidence','Course detail exposes the learning structure. Enrollment enables saved progress for freely readable published lessons. Completion is stored server-side and repeated requests do not create duplicate progress.',y)
    y=section(c,'A certificate with limited disclosure','Global course links confirm completion without publishing a learner’s email. Private course links require active institution membership. The certificate does not confer academic credit.',y)
    c.showPage()
    y=page(c,12,'Actual application','Accessible across contexts','English and French interfaces and responsive layouts are part of the foundation.')
    y=screenshot(c,'home-french.png',y,310,'French interface selected in the actual browser session.')
    y=section(c,'What is still to verify','Complete screen-reader review, device-specific PWA installation, representative performance measurement and production service validation remain necessary. Automated passes establish only the behaviors named in the test report.',y)
    y=section(c,'Next decision','The next milestone adds graded assignments, instructor assessment tools and protected multimedia. Production use depends on deployment, security and safeguarding checks.',y)
    c.showPage(); c.save(); return dest


def manual():
    dest=OUT/'eden-nexus-illustrated-user-manual.pdf'
    c=canvas.Canvas(str(dest),pagesize=(W,H)); c.setTitle('EDEN NEXUS - Illustrated user manual'); c.setAuthor('LOKALA LOMBOTO Jonathan')
    cover(c,True)
    y=page(c,2,'Getting started','Create your learning account','The screenshots show the development application using fictional demonstration data.')
    y=screenshot(c,'account-dialog.png',y,315,'The account form before you enter your details.')
    y=bullet(c,'Choose <b>Sign in</b>, then <b>Create account</b>. Enter your name, email and a strong password.',y)
    y=bullet(c,'Submit the form. If an error appears in the dialog, correct the stated problem and try again.',y)
    y=bullet(c,'Account creation signs you in. For this development exercise, use a fictional name, a test email address and a unique password with at least 12 characters.',y)
    y=paragraph(c,'<b>FR</b> · choisissez <b>Se connecter</b>, puis la création de compte. Renseignez votre nom, votre adresse électronique et un mot de passe robuste. Corrigez les erreurs indiquées avant de continuer.',M,y-7,size=10,color=MUTED)
    c.showPage()
    y=page(c,3,'Discover a course','Find a course and enroll','Explore published courses and review the available lessons before enrolling.')
    y=screenshot(c,'course-overview.png',y,320,'Actual course detail before enrollment.')
    y=bullet(c,'Open the learning catalog and choose a course. Review its summary, category and lesson structure.',y)
    y=bullet(c,'Choose <b>Enroll for free</b> for an available demonstration course. Sign in first if prompted.',y)
    y=bullet(c,'Institution-only courses require an eligible organization membership. A direct link does not bypass access checks.',y)
    paragraph(c,'<b>FR</b> · ouvrez le catalogue, choisissez un cours et consultez sa présentation. Inscrivez-vous pour accéder au parcours. Les cours privés restent réservés aux membres autorisés.',M,y-7,size=10,color=MUTED)
    c.showPage()
    y=page(c,4,'Learn and progress','Read. Reflect. Complete.','Your completed lessons are saved with your authenticated account.')
    y=screenshot(c,'learning-lesson.png',y,315,'Actual enrolled lesson view.')
    y=bullet(c,'Choose a lesson from the course structure and read the material.',y)
    y=bullet(c,'When finished, choose <b>Mark lesson complete</b>. Repeat for each lesson in the course.',y)
    y=bullet(c,'Progress is stored on the server. If a request fails or the network is unavailable, wait for confirmation before assuming it was saved.',y)
    paragraph(c,'<b>FR</b> · sélectionnez une leçon, étudiez son contenu, puis marquez-la comme terminée. Votre progression est enregistrée lorsque le serveur confirme l’opération.',M,y-7,size=10,color=MUTED)
    c.showPage()
    y=page(c,5,'Verify completion','Check a completion certificate','A certificate becomes available after all required course lessons are completed.')
    y=screenshot(c,'certificate.png',y,320,'A completion record for a public demonstration course.')
    y=bullet(c,'Choose <b>View certificate</b>. Check the course title and issue date. Use <b>Print certificate</b> to print or save a PDF.',y)
    y=bullet(c,'Share a public course link only with your intended recipients. Private course links require active institutional membership.',y)
    y=bullet(c,'The certificate records course completion. It does not confer academic credit.',y)
    paragraph(c,'<b>FR</b> · après avoir terminé les leçons, ouvrez le certificat. Son lien permet de vérifier la fin du parcours sans donner accès à vos informations privées.',M,y-7,size=10,color=MUTED)
    c.showPage()
    y=page(c,6,'Resources and heritage','Explore with context','Compare two types of historical material and check the source of each claim.')
    y=screenshot(c,'heritage.png',y,305,'Two entries share a timeline marker. Only one links to a published source.')
    y=bullet(c,'Open <b>Digital library</b>, choose <b>Read resource</b> and check its license before sharing or adapting it.',y)
    y=bullet(c,'Use <b>African Heritage</b> to explore content with source context. Distinguish verified facts, scholarly interpretation and oral tradition.',y)
    y=bullet(c,'Choose the year <b>1400</b>. Open a research prompt, then compare it with <b>Read with source</b>. Consult the cited work and check whether editorial review is complete.',y)
    paragraph(c,'<b>FR</b> · consultez les ressources et leurs licences. Pour les articles historiques, examinez le type de contenu et les sources. Respectez les droits de diffusion.',M,y-7,size=10,color=MUTED)
    c.showPage()
    y=page(c,7,'Private reflection','Your journal stays personal','Only the signed-in author can open an entry in the application.')
    y=screenshot(c,'private-journal.png',y,305,'A fictional entry in a demonstration account.')
    y=bullet(c,'Open <b>Private journal</b>. Enter a title and a fictional example. Choose <b>Save private entry</b> and check that its title appears under your reflections.',y)
    y=bullet(c,'Only the owning account may access its journal entries through the API. Staff access does not automatically override this boundary.',y)
    y=bullet(c,'To remove an entry, select its trash icon and confirm. Choose <b>Keep entry</b> to cancel. This development build uses local encryption keys. Use fictional examples only.',y)
    paragraph(c,'<b>FR</b> · votre journal est privé et réservé à son auteur. Vérifiez la confirmation d’enregistrement. Évitez de saisir des informations concernant d’autres personnes sans nécessité.',M,y-7,size=10,color=MUTED)
    c.showPage()
    y=page(c,8,'Language and connectivity','Learn in your context','Language selection and conservative offline behavior support the initial experience.')
    y=screenshot(c,'home-french.png',y,300,'Actual French interface. Additional languages remain planned.')
    y=bullet(c,'Use the language control to switch between English and French. The selected interface language persists during navigation.',y)
    y=bullet(c,'Use your browser’s installation option when supported. Installation availability depends on the browser, device and secure connection.',y)
    y=bullet(c,'Offline access covers the help page and audio lessons you have saved. Enrollment, course progress and journal entries need a connection.',y)
    y=bullet(c,'Sign out on shared devices. The full acceptance matrix describes deferred features and production requirements.',y)
    paragraph(c,'<b>FR</b> · utilisez le sélecteur de langue. Les opérations privées nécessitent une connexion. Déconnectez-vous sur un appareil partagé. L’installation dépend des capacités du navigateur.',M,y-7,size=10,color=MUTED)
    c.showPage()
    y=page(c,9,'Mobile access','Find your way on a phone','On smaller screens, the main navigation moves into the menu at the top left.')
    y=screenshot(c,'home-mobile.png',y,369,'Discovery at 390 by 844 pixels in a desktop Chromium browser with a narrow viewport.')
    y=bullet(c,'Open the menu and choose <b>My learning</b> to return to an enrolled course. Choose <b>Digital library</b> to find teaching material.',y)
    y=bullet(c,'Switch to <b>Dark mode</b> in the menu for a darker background. Select the theme control again to return to the light display.',y)
    paragraph(c,'<b>FR</b> · ouvrez le menu en haut à gauche. Sélectionnez <b>Mes formations</b> pour reprendre un cours ou <b>Bibliothèque</b> pour lire une ressource. Le réglage du thème se trouve en bas du menu.',M,y-7,size=10,color=MUTED)
    c.showPage()
    y=page(c,10,'Teachers Hub','Read and rate teaching material','The Teachers Hub shows approved public resources. Readers can compare the two language editions.')
    y=screenshot(c,'teachers.png',y,320,'A signed-in demonstration learner opens a lesson plan and checks a saved rating.')
    y=bullet(c,'Choose <b>Read material</b>. Expand <b>Read in French</b> to compare the French text with the English edition.',y)
    y=bullet(c,'For another contributor’s work, choose a score under <b>Your rating</b> and select <b>Save rating</b>. Check for the confirmation before leaving.',y)
    y=bullet(c,'If the content raises a concern, open <b>Report a problem</b>. Describe the issue without including a learner’s personal information.',y)
    paragraph(c,'<b>FR</b> · ouvrez <b>Lire la ressource</b> et comparez les deux versions. Choisissez <b>Votre note</b> puis <b>Enregistrer la note</b>. Utilisez <b>Signaler un problème</b> pour transmettre un signalement à l’équipe.',M,y-7,size=10,color=MUTED)
    c.showPage()
    chapters = [
      ('Audio lessons','Listen in English or French','Three short public lessons offer transcripts and synthetic narration.',
       'audio-lesson.png','A public audio lesson with playback and offline controls.',
       ['Choose a topic, press play and select a listening <b>Speed</b>. Scroll down for the complete transcript.',
        'Change the language to hear the other edition. Each language has a separate local copy.',
        'Choose <b>Save for offline listening</b>. Wait for <b>Open saved audio</b> before disconnecting.'],
       'Choisissez le sujet et la vitesse de lecture. Passez au français pour écouter la version française. Sélectionnez <b>Enregistrer hors ligne</b> puis attendez la confirmation.'),
      ('Offline library','Play a saved recording','Anyone using this browser profile can access these saved public lessons.',
       'offline-audio.png','The saved recording and transcript opened while the test browser was offline.',
       ['Open <b>Open saved audio</b> from the player. While offline, visiting the app also opens the offline library.',
        'Press play to use the local copy. The transcript appears below the player.',
        'Choose <b>Remove copy</b> when finished. Reconnect to save another copy or return to your account.'],
       'Ouvrez la bibliothèque hors ligne pour écouter un fichier enregistré. La transcription accompagne chaque leçon. Cliquez sur <b>Supprimer la copie</b> pour effacer le fichier de cet appareil.'),
      ('Research tools','Check a source before citing it','The study preview searches approved texts by keyword. It does not generate new answers.',
       'source-search.png','A student tutor search for active recall returns passages with links to the corresponding course.',
       ['Sign in and select <b>Student tutor</b>. Enter a topic such as “Active recall” and select <b>Find passages</b>.',
        'Open the cited course to read the passage in context. A match shows shared words and requires your judgment.',
        'If no passage matches, revise your terms. The daily allowance is shared across study modes. Keep private information out of searches.'],
       'Choisissez <b>Tuteur</b>, saisissez « rappel actif » puis sélectionnez <b>Trouver des passages</b>. Consultez le cours cité pour vérifier le contexte. Évitez les informations privées.'),
      ('Campus membership','Join your institution','Your institution supplies a private invitation code. An account alone does not grant access.',
       'campus-invitation.png','An account without an institution sees the invitation form.',
       ['Open <b>My campus</b>. Enter the one-time code from your administrator and select <b>Join campus</b>.',
        'If the invitation has expired or was used already, ask your administrator for a new one. Keep all invitation codes private.',
        'Once admitted, submit a discussion topic for review. Leave out personal records and report inappropriate contributions.'],
       'Saisissez le code transmis par votre établissement puis choisissez <b>Rejoindre</b>. Gardez ce code confidentiel. En cas de refus, contactez votre administrateur.'),
      ('Development payments','Try a simulated checkout','This development tool uses fictional amounts. No payment credentials or money change hands.',
       'sandbox.png','A simulated Mobile Money payment with a test coupon. This screen is a demonstration receipt.',
       ['Sign in, select <b>Student Premium</b> and choose <b>Mobile Money</b>. Apply the test coupon if desired.',
        'Select <b>Prepare simulation</b>. Check the sample amount, then select <b>Simulate success</b> or <b>Simulate failure</b>.',
        'Review the result under <b>Simulation history</b>. Simulation status does not change your real account permissions.'],
       'Sélectionnez une formule et un moyen de paiement fictifs. Choisissez <b>Préparer la simulation</b> puis simulez le résultat. Aucun paiement réel ne sera effectué.'),
      ('Account security','End a session on another device','You can sign out a second session while keeping this browser signed in.',
       'devices.png','Two active sessions for the same fictional account.',
       ['Open <b>Signed-in devices</b>. Review the dates and look for <b>This session</b> to identify the current browser.',
        'Choose <b>End session</b> next to the session you want to close. Verify your choice and select <b>Confirm sign-out</b>.',
        'Check for the confirmation and updated session count. Anyone using the signed-out session will need to sign in again.'],
       'Ouvrez <b>Appareils connectés</b>. Repérez la session concernée, choisissez <b>Fermer la session</b> et confirmez. La session actuelle reste active.')
    ]
    for n, (chapter, title, description, filename, caption, steps, french) in enumerate(chapters, start=11):
        y=page(c,n,chapter,title,description)
        y=screenshot(c,filename,y,331,caption)
        for step in steps:
            y=bullet(c,step,y)
        paragraph(c,'<b>FR</b> · '+french,M,y-7,size=10,color=MUTED)
        c.showPage()
    c.save()
    return dest


def verify(paths):
    try:
        import pymupdf as fitz
    except ImportError:
        print('PDFs generated. Install PyMuPDF to render and inspect them.');return
    render=ROOT/'tmp'/'pdfs'; render.mkdir(parents=True,exist_ok=True)
    report=[]
    for p in paths:
        doc=fitz.open(p)
        if len(doc.get_toc()) != len(doc):
            raise RuntimeError(f'Missing navigation bookmarks in {p}')
        poppler = shutil.which('pdftoppm')
        if poppler:
            subprocess.run([poppler, '-r', '90', '-png', str(p), str(render / p.stem)], check=True)
        for i,pg in enumerate(doc):
            if not poppler:
                pix=pg.get_pixmap(matrix=fitz.Matrix(1.25,1.25))
                pix.save(str(render/f'{p.stem}-{i+1:02}.png'))
            if not pg.get_text().strip(): raise RuntimeError(f'No extractable text: {p} page {i+1}')
            for block in pg.get_text('blocks'):
                if block[0] < 0 or block[2] > W or block[1] < 0 or block[3] > H:
                    raise RuntimeError(f'Content outside page {p} page {i+1}')
        report.append({'file':p.relative_to(ROOT).as_posix(), 'pages':len(doc), 'bytes':p.stat().st_size, 'rendered_pages':len(doc),
                       'bookmarks':len(doc.get_toc()),
                       'screenshot_count':sum(len(pg.get_images()) for pg in doc),
                       'sha256':hashlib.sha256(p.read_bytes()).hexdigest()})
    (OUT/'verification.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
    print(json.dumps(report,indent=2))


if __name__=='__main__':
    fonts();OUT.mkdir(parents=True,exist_ok=True)
    verify([presentation(),manual()])

