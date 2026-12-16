"""Publish the illustrated reader, text alternative and PDFs for the static edition."""
from hashlib import sha256
import json
import re

import pymupdf
from reportlab.pdfgen import canvas

from generate_localized_manuals import Chapter, chapter_page, cover, frame, link, validate
from generate_project_pdfs import GREEN, H, M, MUTED, ROOT, W, fonts, paragraph
from render_manual_pages import render

CAPTURES = ROOT / "docs/screenshots/public-manual"
TARGET = ROOT / "docs/user-guides/public"


def chapters(lang, nav):
    home, teachers, library, media, heritage, manual, vision = [
        f"<b>{row['label']}</b>" for row in nav
    ]
    if lang == "fr":
        return [
            Chapter("home", "Les sept rubriques du menu", "Sur ordinateur, la rubrique active est mise en évidence.", (
                f"Ouvrez {home} pour les cours, {teachers} pour les fiches de cours et {library} pour les documents.",
                f"Choisissez {media} pour écouter une leçon ou {heritage} pour explorer la chronologie.",
                f"Retrouvez ce guide dans {manual}. Ouvrez {vision} pour lire la présentation du projet.",
            ), "Cette édition publique contient sept liens de navigation. Les espaces personnels nécessitent une installation connectée à un serveur."),
            Chapter("install", "Installer EDEN NEXUS", "La fenêtre d’installation indique que vous êtes dans l’édition publique.", (
                "Dans <b>Découvrir</b>, sélectionnez <b>Installer l’application</b>.",
                "Si votre navigateur propose l’installation, confirmez la demande. Sinon, suivez les indications affichées pour votre appareil.",
                "Ouvrez EDEN NEXUS depuis la liste des applications ou l’écran d’accueil.",
            ), "L’installation conserve le même menu public. Pour lire le manuel sans réseau, téléchargez également le PDF."),
            Chapter("compact", "Réduire et rouvrir le menu", "Le menu réduit conserve une icône par rubrique.", (
                "Utilisez <b>Réduire la navigation</b> pour donner plus de place au contenu.",
                "Placez le pointeur sur une icône ou utilisez la touche Tab pour retrouver son intitulé. Sélectionnez-la pour ouvrir la rubrique.",
                "Utilisez <b>Développer la navigation</b> pour réafficher les noms.",
            ), "Les commandes de thème et d’économie de données sont des réglages. Elles ne changent pas la liste des rubriques."),
            Chapter("course", "Ouvrir un cours", "Le cours « Apprendre à apprendre » est accessible depuis l’accueil.", (
                "Dans <b>Découvrir</b>, repérez les cours proposés et choisissez <b>Apprendre à apprendre</b>.",
                "Consultez la présentation, puis ouvrez un chapitre dans la liste du cours.",
                "Revenez à <b>Découvrir</b> pour explorer un autre parcours, y compris les enseignements chrétiens.",
            ), "La consultation est libre. Cette édition ne crée pas de dossier étudiant et ne synchronise aucune progression avec un compte."),
            Chapter("teachers", "Consulter une fiche pédagogique", "Extrait de la ressource ouverte dans la rubrique Enseignants.", (
                "Ouvrez <b>Enseignants</b> et choisissez une fiche adaptée à votre séance.",
                "Sélectionnez <b>Lire la ressource</b> et repérez les activités proposées.",
                "Dépliez la traduction si elle est proposée. Refermez la fiche pour reprendre la consultation de la liste.",
            ), "Avant de réutiliser une ressource, vérifiez la licence indiquée et conservez les mentions de son auteur."),
            Chapter("library", "Retrouver et citer un document", "Les filtres de la Bibliothèque permettent de cibler un type de document.", (
                "Dans <b>Bibliothèque</b>, saisissez un mot du titre ou choisissez un type de ressource.",
                "Ouvrez un résultat pour lire son contenu et vérifier sa référence.",
                "Sélectionnez <b>Exporter la référence (.ris)</b> pour l’importer dans votre logiciel de bibliographie.",
            ), "Le fichier RIS contient les informations bibliographiques. Pour lire le document, ouvrez sa fiche dans la bibliothèque."),
            Chapter("listen", "Écouter une leçon hors ligne", "Eden Média propose un lecteur et des commandes de sauvegarde.", (
                "Dans <b>Eden Média</b>, lancez l’enregistrement de votre choix.",
                "Avec une connexion active, sélectionnez <b>Enregistrer hors ligne</b> et attendez la confirmation.",
                "Ouvrez les enregistrements sauvegardés pour écouter la leçon sans réseau. Utilisez <b>Supprimer la copie</b> pour libérer de la place.",
            ), "La copie reste dans ce navigateur. D’autres personnes utilisant le même profil peuvent aussi y accéder."),
            Chapter("heritage", "Explorer le patrimoine africain", "La sélection de l’année 1400 affiche deux entrées de la chronologie.", (
                "Ouvrez <b>Patrimoine africain</b> et sélectionnez <b>1400</b>.",
                "Repérez Mbanza Kongo et lisez le contexte présenté pour cette période.",
                "Consultez les sources indiquées, puis choisissez une autre date pour comparer les entrées.",
            ), "Une date sur la frise sert de repère. Consultez la notice et ses sources pour connaître la période et les incertitudes historiques."),
            Chapter("drawer", "Lire le manuel sur téléphone", "Le volet de navigation donne accès aux mêmes sept rubriques.", (
                "Touchez <b>Ouvrir la navigation</b>, puis <b>Manuel d’utilisation</b>.",
                "Choisissez <b>Lire en ligne</b> sous Français ou English. Utilisez <b>Choisir une page</b> pour aller directement à un chapitre.",
                "Choisissez <b>Texte</b> pour adapter la lecture au petit écran ou <b>Télécharger le PDF</b> pour garder une copie.",
            ), "Le réglage « Langue du manuel » permet de changer de langue sans quitter le chapitre. La langue des commandes dépend de celle de l’application."),
            Chapter("about", "Découvrir la mission du projet", "La page Notre vision présente EDEN NEXUS.", (
                "Sélectionnez <b>Notre vision</b> pour découvrir les objectifs éducatifs du projet.",
                "Utilisez le sélecteur de langue dans l’en-tête pour passer du français à l’anglais.",
                "Choisissez <b>Découvrir</b> pour revenir aux cours. Sur téléphone, ouvrez d’abord le volet de navigation.",
            ), "Vous utilisez le prototype public sur GitHub Pages. Si votre établissement propose un espace connecté, utilisez l’adresse qu’il vous a communiquée."),
        ]
    return [
        Chapter("home", "The seven menu sections", "On desktop, the sidebar highlights the current section.", (
            f"Open {home} for courses, {teachers} for teaching materials and {library} for documents.",
            f"Choose {media} to listen to a lesson or {heritage} to explore the timeline.",
            f"Return to this guide through {manual}. Open {vision} to read about the project.",
        ), "There are seven navigation links in this public edition. Personal workspaces require an installation connected to a server."),
        Chapter("install", "Install EDEN NEXUS", "The installation window identifies the public edition.", (
            "Open <b>Discover</b> and select <b>Install app</b>.",
            "Confirm the installation if your browser offers it. Otherwise, follow the instructions shown for your device.",
            "Launch EDEN NEXUS from your apps list or home screen.",
        ), "Installing the app keeps the same public menu. Download the manual PDF separately for offline reading."),
        Chapter("compact", "Collapse and reopen the menu", "The compact menu keeps one icon for each section.", (
            "Choose <b>Collapse navigation</b> to give the content more room.",
            "Hover over an icon or use the Tab key to see its label. Select it to open the section.",
            "Choose <b>Expand navigation</b> to restore all the labels.",
        ), "The theme and data-saving controls adjust your preferences. They leave the list of sections unchanged."),
        Chapter("course", "Open a course", "The home page includes a course called Learning how to learn.", (
            "In <b>Discover</b>, browse the available courses and choose <b>Learning how to learn</b>.",
            "Read the overview and open a chapter in the course list.",
            "Return to <b>Discover</b> to explore other courses, including Christian teaching.",
        ), "You can read freely. This edition does not create student records or sync progress to an account."),
        Chapter("teachers", "Read a teaching resource", "A teaching resource opened in Teachers Hub.", (
            "Open <b>Teachers Hub</b> and choose material for your lesson.",
            "Select <b>Read material</b> and review the suggested activities.",
            "Expand the translation if one is available. Close the resource to return to the list.",
        ), "Check the licence before reusing a resource and keep the author attribution."),
        Chapter("library", "Find and cite a document", "Digital library filters narrow your results by resource type.", (
            "In <b>Digital library</b>, enter a word from the title or choose a resource type.",
            "Open a result to read its content and check the citation.",
            "Select <b>Export citation (.ris)</b> to import the record into a reference manager.",
        ), "The RIS file contains bibliographic information. Open the resource in the library to read the document."),
        Chapter("listen", "Listen to a lesson offline", "Eden Media includes playback and offline controls.", (
            "Open <b>Eden Media</b> and play a recording.",
            "While connected, select <b>Save for offline listening</b> and wait for confirmation.",
            "Open your saved recordings to listen without a connection. Choose <b>Remove offline copy</b> to free up space.",
        ), "The copy stays in this browser. Other people who use the same browser profile can access it."),
        Chapter("heritage", "Explore African heritage", "Selecting the year 1400 displays two timeline entries.", (
            "Open <b>African heritage</b> and select <b>1400</b>.",
            "Find Mbanza Kongo and read the context for this period.",
            "Consult the sources, then select another date to compare the entries.",
        ), "A timeline date is a guide. Read the entry and its sources to understand the period and any historical uncertainty."),
        Chapter("drawer", "Read the manual on a phone", "The mobile navigation drawer offers the same seven sections.", (
            "Tap <b>Open navigation</b>, then <b>User manual</b>.",
            "Select <b>Read online</b> under English or Français. Use <b>Choose a page</b> to jump to a chapter.",
            "Choose <b>Text</b> for easier reading on a small screen or <b>Download PDF</b> to keep a copy.",
        ), "Use Manual language to switch languages without losing your place. The controls follow the app language."),
        Chapter("about", "Explore the project mission", "Our vision introduces EDEN NEXUS.", (
            "Choose <b>Our vision</b> to learn about the educational goals of the project.",
            "Use the language control in the header to switch between English and French.",
            "Choose <b>Discover</b> to return to the courses. On a phone, open the navigation drawer first.",
        ), "You are using the public prototype on GitHub Pages. If your institution offers a connected workspace, use the address it provides."),
    ]


def build(lang):
    fr = lang == "fr"
    log = json.loads((CAPTURES / f"{lang}.json").read_text(encoding="utf-8"))["log"]
    nav = log[0]["nav"]
    entries = chapters(lang, nav)
    count = len(entries) + 2
    (TARGET / lang).mkdir(parents=True, exist_ok=True)
    path = TARGET / f"eden-nexus-{lang}.pdf"
    c = canvas.Canvas(str(path), pagesize=(W, H), lang=lang, invariant=True, pageCompression=1)
    label = "Édition publique" if fr else "Public edition"
    title = "Manuel d’utilisation" if fr else "User manual"
    c.setTitle(f"EDEN NEXUS · {title} · {label}")
    c.setAuthor("EDEN NEXUS")
    cover(c, fr, public=True)
    frame(c, fr, 2, "Sommaire" if fr else "Contents", public_count=count)
    intro = ("Dans le PDF, chaque titre ouvre un chapitre. Dans le lecteur en ligne, utilisez « Choisir une page »."
             if fr else "In the PDF, select a title to open its chapter. In the online reader, use Choose a page.")
    paragraph(c, intro, M, H-146, size=11, color=MUTED)
    lines = []
    for number, entry in enumerate(entries, 3):
        y = H-214-(number-3)*47
        c.setFont("InterfaceBold", 11)
        c.setFillColor(GREEN)
        c.drawString(M, y, f"{number:02d}")
        c.setFont("Interface", 13)
        c.drawString(M+39, y, entry.heading)
        c.drawRightString(W-M, y, ">")
        c.line(M, y-12, W-M, y-12)
        link(c, number, M, y-12, W-M, y+24)
        lines.append(f"{number:02d}   {entry.heading}")
    info = ("Ce guide présente les sept rubriques de l’édition publique. Les dix chapitres expliquent aussi comment installer l’application, réduire le menu et utiliser le lecteur."
            if fr else "This guide covers the seven sections of the public edition. Its ten chapters also explain how to install the app, collapse the menu and use the reader.")
    paragraph(c, info, M, 140, size=11, color=MUTED)
    c.showPage()
    texts = [f"EDEN NEXUS · {label} · GitHub Pages\n\n{info}\n\nLOKALA LOMBOTO Jonathan",
             intro+"\n\n"+"\n".join(lines)+"\n\n"+info]
    for number, entry in enumerate(entries, 3):
        image = CAPTURES / f"{lang}-{entry.shot}.jpg"
        record, = [item for item in log if item["file"] == image.name]
        if record["nav"] != nav or record["sha256"] != sha256(image.read_bytes()).hexdigest():
            raise ValueError(f"Inconsistent screenshot or menu for {image}")
        chapter_page(c, fr, number, entry, public_count=count, public_image=image)
        steps = [f"{i}. {s}" for i, s in enumerate(entry.instructions, 1)]
        texts.append(re.sub(r"</?b>", "", "\n\n".join([entry.caption, *steps, entry.reminder])))
    c.save()
    print(validate(path, count=count, previews=False), flush=True)
    pages = []
    with pymupdf.open(path) as pdf:
        for page, (_, heading, number), text in zip(pdf, pdf.get_toc(), texts, strict=True):
            render(page, TARGET / lang / f"{number}.webp")
            pages.append({"title": heading, "text": text})
    return {"edition": "public", "navigation": nav, "bytes": path.stat().st_size, "pages": pages}


if __name__ == "__main__":
    fonts()
    index = {lang: build(lang) for lang in ("fr", "en")}
    (TARGET / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")
