"""Build both localized EDEN NEXUS user manuals from browser captures with SHA-256 checksums.

Capture the English examples with npm run test:e2e, then the French examples
with node scripts/capture_manual_fr.mjs. Run this script from the repository
root with the PDF dependencies documented in docs/presentation/README.md.
"""

from __future__ import annotations

from dataclasses import dataclass
from hashlib import sha256
import json
import shutil
import subprocess

from reportlab.lib import colors
from reportlab.pdfbase.pdfmetrics import stringWidth
from reportlab.pdfgen import canvas

import generate_project_pdfs as project
from generate_project_pdfs import (
    GOLD, GREEN, H, IVORY, M, MUTED, OBSIDIAN, ROOT, W, fonts, logo, paragraph,
)

PUBLIC = ROOT / "apps" / "web" / "public" / "manual"
STAGING = ROOT / "tmp" / "pdfs" / "manual"
CAPTURES = ROOT / "docs" / "screenshots"
LEAF = colors.HexColor("#E3EAE1")
PAPER = colors.HexColor("#F8F6EF")
BRASS = colors.HexColor("#825B24")
MARK = colors.HexColor("#EDEDE3")


@dataclass(frozen=True)
class Chapter:
    shot: str
    heading: str
    caption: str
    instructions: tuple[str, str, str]
    reminder: str


EN = [
    Chapter("home-desktop", "Open the manual", "The public home page in a desktop browser.", (
        "Choose <b>User manual</b> in the sign-in window or sidebar. You can also open <b>/manual</b> from the app’s address.",
        "In the reader, choose <b>English</b> or <b>Français</b>. Select <b>Read online</b> to follow the guide in your browser.",
        "Select <b>Download PDF</b> to save your chosen edition. Open the file from Downloads before you disconnect.",
    ), "The screenshots show a demonstration build. The manual and installation controls may appear in a newer version of the sign-in window."),
    Chapter("home-mobile", "Install on a phone or tablet", "The home page at a narrow screen width. Installation menus vary by browser.", (
        "While online, open the site in your browser. In the sign-in window, choose <b>Install EDEN NEXUS</b> for the available options.",
        "<b>Android</b> · In Chrome, use the installation prompt or open the browser menu and look for Install app or Add to Home screen.",
        "<b>iPhone or iPad</b> · Open the site in Safari. Choose Share, then Add to Home Screen. Confirm the name and choose Add.",
    ), "Launch the app from its new icon. If your browser offers no installation option, bookmark the site and open it from your browser."),
    Chapter("library", "Install on a computer", "The library lists public resources and their licenses.", (
        "<b>Windows or Linux</b> · Try Chrome or Edge. Choose <b>Install EDEN NEXUS</b> at sign-in or look for the install icon in the address bar.",
        "<b>macOS</b> · In Safari, look for Add to Dock under File. In Chrome or Edge, look for the installation option in the address bar or browser menu.",
        "Confirm the installation and launch the app. If installation is unavailable, continue in the browser. Your institution may manage these settings.",
    ), "The GitHub Pages edition offers public material. Save the PDF or eligible audio while online. Installation alone does not download everything."),
    Chapter("account-dialog", "Create your account", "The registration form before any details are entered.", (
        "Use a connected edition with the Django service online. Select <b>Sign in</b> and then <b>Create account</b>.",
        "For the adult demonstration, enter a fictional name, a test email and a unique password with at least 12 characters.",
        "Choose <b>Create account</b>. Correct any highlighted field and retry. Your name in the top bar confirms that you are signed in.",
    ), "GitHub Pages alone cannot authenticate you. Private services require a live Django connection. Never enter real personal information in the demonstration."),
    Chapter("course-overview", "Choose a course and enroll", "A published course shows its lessons before enrollment.", (
        "Open <b>Discover</b>. Browse education, faith or African heritage, or use the search field to find a subject.",
        "Choose a title such as <b>Learning how to learn</b>. Check the description, estimated duration and lesson list.",
        "Sign in, then choose <b>Enroll for free</b>. Check that the enrollment banner changes to a progress indicator.",
    ), "Some lessons are available to read publicly. Saving progress requires your account. Private courses require membership in the relevant institution."),
    Chapter("learning-lesson", "Complete a lesson", "A learner reads the first chapter of an enrolled course.", (
        "Choose a lesson from <b>Your course chapters</b>. Read the text and try the activity at the end.",
        "Choose <b>Mark lesson complete</b>. Wait for <b>Lesson completed</b> and check the progress indicator before moving on.",
        "Choose <b>Next lesson</b> to continue. If you leave the app, open <b>My learning</b> to find the course again.",
    ), "If your connection drops, reconnect and check which chapters have a completion mark. A practice score, where available, is separate from lesson completion."),
    Chapter("certificate", "Verify a certificate", "The verification screen for a completed demonstration course.", (
        "Complete every required lesson. When progress reaches 100%, choose <b>View certificate</b> from the course or <b>My learning</b>.",
        "Check the course title, issue date and verification reference. Scan the QR code with a connected device to open the verification page.",
        "Choose <b>Print certificate</b> and use your system’s print or save option. Share a public verification link only with intended recipients.",
    ), "The certificate records completion of a course. It carries no academic credit. Verification of an institutional course may require active membership."),
    Chapter("teachers", "Use teaching materials", "A reader opens a teaching resource and checks the rating controls.", (
        "In <b>Teachers Hub</b>, choose <b>Read material</b>. Expand <b>Read in French</b> to compare editions.",
        "Check the author and license before copying, adapting or sharing a resource. For a catalog view, open <b>Digital library</b>.",
        "When signed in, choose a score under <b>Your rating</b>, select <b>Save rating</b> and wait for confirmation.",
    ), "Use Report a problem if a resource raises concerns. Include enough detail to identify the issue and leave out private information about students."),
    Chapter("heritage", "Compare historical evidence", "Two entries share the year 1400. One contains a source and one poses a research question.", (
        "Choose <b>African heritage</b> and select <b>1400</b> in the timeline. Read the evidence label beside each title.",
        "Open a research prompt. Write down its question and identify the kind of evidence you would need to answer it.",
        "Choose <b>Read with source</b> for the Mbanza Kongo reading. Follow the citation and compare the account with other relevant sources.",
    ), "A timeline marker can group related topics. Check the date and context in the cited material before using them in your own work. Editorial review may still be pending."),
    Chapter("private-journal", "Write a private reflection", "A fictional reflection saved inside a demonstration account.", (
        "Sign in and choose <b>Private journal</b>. Enter a <b>Title</b> and write a short fictional example in <b>Your reflection</b>.",
        "Select <b>Save private entry</b> and wait for the title under <b>Your reflections</b>. If no confirmation appears, reconnect and check before trying again.",
        "To remove an entry, choose its trash icon. Check the title, then confirm deletion or choose <b>Keep entry</b> to cancel.",
    ), "The app limits journal access to the author. Operators hold the encryption key. This demonstration should contain no personal or sensitive spiritual information."),
    Chapter("audio-lesson", "Listen in either language", "A public lesson with controls for speed and offline saving.", (
        "Open <b>Eden Media</b>. Choose an audio lesson, press play and adjust <b>Speed</b>. Read the transcript while listening.",
        "Use the language selector to switch editions. Each language has a separate recording and transcript.",
        "To listen without a network connection, select <b>Save for offline listening</b> while online. Wait for <b>Open saved audio</b>.",
    ), "Only eligible public recordings can be saved. Confirm that the intended language is selected before saving a copy on this device."),
    Chapter("offline-audio", "Listen without a connection", "A saved recording and transcript in the offline library.", (
        "Select <b>Open saved audio</b> in the same browser profile you used when saving the recording.",
        "Choose the saved item and press play. The transcript is available below the player. Reconnect if the file has been removed from the browser.",
        "Choose <b>Remove copy</b> when finished. Check that it disappears. Save another copy while online if needed.",
    ), "Anyone using this browser profile can play saved public recordings. Signing out does not make them private. Keep account information out of shared downloads."),
    Chapter("source-search", "Find a study passage", "The study assistant returns a passage from an approved course.", (
        "Sign in, open <b>Study assistants</b> and select <b>Student tutor</b>. In <b>Keywords</b>, type <b>Active recall</b>.",
        "Select <b>Find passages</b>. Read the excerpt and choose <b>Open course</b> to check its context.",
        "If there is no match, try fewer words or another study focus. The daily allowance is shared across the available modes.",
    ), "This preview searches approved sources by keyword. It does not generate answers or speak with spiritual authority. Keep personal details out of searches."),
    Chapter("campus-invitation", "Join an institution", "The invitation screen before the learner has joined a campus.", (
        "Ask your institution administrator for a one-time invitation. Keep the code private.",
        "Sign in, open <b>My campus</b>, enter the <b>Invitation code</b> and select <b>Join campus</b>.",
        "If the invitation has expired or was already used, ask for a new one. Once admitted, check the group name before posting a topic for review.",
    ), "Only authorized members can use private campus services. Report inappropriate material and avoid sharing student records or sensitive details."),
    Chapter("sandbox", "Try a payment simulation", "An example Mobile Money receipt generated by the local simulator.", (
        "When the payment sandbox is enabled, open <b>Plans &amp; billing</b>. Choose a sample plan and select <b>Mobile Money</b>.",
        "Apply the test coupon if you wish. Choose <b>Prepare simulation</b>, then check the sample amount.",
        "Choose <b>Simulate success</b> or <b>Simulate failure</b>. Verify the result under <b>Simulation history</b>.",
    ), "No funds move or real privileges change. Never enter card details, a banking password, a Mobile Money PIN or a verification code in this demonstration."),
    Chapter("devices", "Manage your signed-in devices", "The device list highlights the current session.", (
        "Select your name or initial in the top bar to open <b>Signed-in devices</b>. Compare sign-in dates. The label <b>This session</b> identifies your current browser.",
        "To close another session, choose <b>End session</b>. Check your selection, then choose <b>Confirm sign-out</b>. Review the updated list.",
        "When leaving a shared computer, use <b>Sign out</b> in the top bar. Check that the sign-in button reappears.",
    ), "Closing a tab alone may leave a session active. Remove saved public recordings and downloaded files from shared devices when you finish."),
]


FR = [
    Chapter("home-french", "Ouvrir le manuel", "La page d’accueil en français, sur un ordinateur.", (
        "Sélectionnez <b>Manuel d’utilisation</b> dans la fenêtre de connexion ou dans le menu latéral. Vous pouvez aussi ouvrir la page <b>/manual</b> de l’application.",
        "Dans le lecteur, choisissez <b>Français</b> ou <b>English</b>. Sélectionnez <b>Lire en ligne</b> pour consulter le guide dans le navigateur.",
        "Sélectionnez <b>Télécharger le PDF</b> pour conserver l’édition choisie. Ouvrez le fichier dans vos téléchargements avant de vous déconnecter.",
    ), "Les captures proviennent d’une version de démonstration. Une version plus récente peut afficher les boutons du manuel et de l’installation dans la fenêtre de connexion."),
    Chapter("home-mobile", "Installer sur mobile ou tablette", "L’accueil au format mobile. Les menus d’installation dépendent du navigateur.", (
        "Avec une connexion Internet, ouvrez le site dans votre navigateur. Dans la fenêtre de connexion, sélectionnez <b>Installer EDEN NEXUS</b>.",
        "<b>Android</b> · Dans Chrome, acceptez la proposition d’installation ou cherchez Installer l’application ou Ajouter à l’écran d’accueil dans le menu.",
        "<b>iPhone ou iPad</b> · Ouvrez le site dans Safari. Touchez Partager, puis Sur l’écran d’accueil. Vérifiez le nom et touchez Ajouter.",
    ), "Lancez l’application à partir de sa nouvelle icône. Si aucune option d’installation ne s’affiche, ajoutez le site à vos favoris et ouvrez-le dans le navigateur."),
    Chapter("library", "Installer sur un ordinateur", "La bibliothèque présente les ressources publiques et leurs licences.", (
        "<b>Windows ou Linux</b> · Dans Chrome ou Edge, choisissez <b>Installer EDEN NEXUS</b> à la connexion ou cherchez l’icône d’installation dans la barre d’adresse.",
        "<b>macOS</b> · Dans Safari, cherchez Ajouter au Dock dans le menu Fichier. Dans Chrome ou Edge, consultez la barre d’adresse ou le menu du navigateur.",
        "Confirmez l’installation et ouvrez l’application. Si votre établissement limite l’installation, continuez dans le navigateur.",
    ), "GitHub Pages donne accès aux contenus publics. Enregistrez le PDF ou les fichiers audio autorisés avant de passer hors ligne. L’installation ne télécharge pas tout le site."),
    Chapter("account-dialog", "Créer un compte", "Le formulaire d’inscription avant la saisie des informations.", (
        "Utilisez une version reliée au service Django en ligne. Sélectionnez <b>Se connecter</b>, puis <b>Créer un compte</b>.",
        "Pour cette démonstration réservée aux adultes, utilisez un nom fictif, une adresse de test et un mot de passe unique d’au moins 12 caractères.",
        "Sélectionnez <b>Créer un compte</b>. Corrigez les champs signalés et réessayez. Votre nom dans la barre supérieure confirme la connexion.",
    ), "GitHub Pages seul ne permet pas de vous identifier. Les services privés nécessitent une connexion au serveur Django. Utilisez uniquement des données fictives."),
    Chapter("course-overview", "Choisir un cours et s’inscrire", "La présentation d’un cours publié permet de parcourir les leçons avant l’inscription.", (
        "Ouvrez <b>Découvrir</b>. Parcourez les thèmes proposés, de l’éducation au patrimoine africain en passant par la foi, ou recherchez un sujet.",
        "Choisissez un titre, par exemple <b>Apprendre à apprendre</b>. Consultez le résumé, la durée estimée et la liste des leçons.",
        "Connectez-vous et choisissez <b>S’inscrire gratuitement</b>. Vérifiez que la barre de progression remplace l’invitation à vous inscrire.",
    ), "La lecture de certaines leçons est publique. Pour enregistrer vos progrès, connectez-vous. Les cours privés sont réservés aux membres de l’établissement concerné."),
    Chapter("learning-lesson", "Terminer une leçon", "Lecture du premier chapitre après l’inscription au cours.", (
        "Dans <b>Chapitres du cours</b>, sélectionnez une leçon. Lisez le texte et essayez l’activité proposée.",
        "Choisissez <b>Terminer la leçon</b>. Attendez la mention <b>Leçon terminée</b> et vérifiez la barre de progression.",
        "Sélectionnez <b>Leçon suivante</b> pour continuer. Après une interruption, ouvrez <b>Mes formations</b> pour retrouver votre cours.",
    ), "Après une coupure de réseau, reconnectez-vous et vérifiez les chapitres marqués comme terminés. Le résultat d’un exercice facultatif est indépendant de la fin du cours."),
    Chapter("certificate", "Vérifier un certificat", "La page de vérification d’un certificat de démonstration.", (
        "Terminez chaque leçon obligatoire. À 100 % de progression, choisissez <b>Voir le certificat</b> dans le cours ou dans <b>Mes formations</b>.",
        "Vérifiez le titre du cours, la date de délivrance et la référence. Scannez le code QR avec un appareil connecté pour ouvrir la page de vérification.",
        "Sélectionnez <b>Imprimer le certificat</b> et choisissez l’impression ou l’enregistrement. Réservez le lien de vérification aux destinataires prévus.",
    ), "Ce certificat atteste le suivi d’un cours et ne donne pas de crédit universitaire. Pour un cours privé, la vérification peut exiger une adhésion active à l’établissement."),
    Chapter("teachers", "Utiliser une ressource pédagogique", "Les outils de lecture et de notation d’une ressource partagée.", (
        "Dans <b>Enseignants</b>, sélectionnez <b>Lire la ressource</b>. Dépliez <b>Lire en anglais</b> pour comparer les deux versions.",
        "Vérifiez l’auteur et la licence avant de reproduire, d’adapter ou de partager un document. Pour parcourir le catalogue, ouvrez <b>Bibliothèque</b>.",
        "Une fois connecté, choisissez <b>Votre note</b>, puis <b>Enregistrer la note</b>. Attendez la confirmation.",
    ), "Utilisez Signaler un problème si un contenu vous préoccupe. Décrivez la difficulté avec précision en préservant la confidentialité des élèves."),
    Chapter("heritage", "Comparer des sources historiques", "Deux entrées partagent le repère 1400. Une lecture cite une source, l’autre propose une recherche.", (
        "Ouvrez <b>Patrimoine africain</b> et sélectionnez <b>1400</b> dans la chronologie. Observez la catégorie indiquée pour chaque titre.",
        "Ouvrez un sujet de recherche. Formulez la question à étudier et identifiez les éléments nécessaires pour y répondre.",
        "Sélectionnez <b>Lire avec la source</b> pour découvrir Mbanza Kongo. Consultez la référence et comparez le récit avec d’autres sources pertinentes.",
    ), "Un repère chronologique peut regrouper des thèmes proches. Vérifiez les dates et le contexte dans les documents cités. La validation éditoriale peut être en cours."),
    Chapter("private-journal", "Écrire dans son journal privé", "Une réflexion fictive dans un compte de démonstration.", (
        "Connectez-vous et ouvrez <b>Journal privé</b>. Renseignez le champ <b>Titre</b> et écrivez un exemple fictif dans <b>Votre réflexion</b>.",
        "Sélectionnez <b>Enregistrer une entrée privée</b>. Vérifiez que le titre apparaît sous <b>Vos réflexions</b>. En cas de doute, reconnectez-vous et vérifiez avant de recommencer.",
        "Pour supprimer un texte, choisissez la corbeille. Vérifiez le titre, puis confirmez la suppression ou sélectionnez <b>Conserver l’entrée</b> pour annuler.",
    ), "L’application réserve l’accès au journal à son auteur. Les opérateurs détiennent la clé de chiffrement. Évitez toute information personnelle ou spirituelle sensible."),
    Chapter("audio-lesson", "Écouter en français ou en anglais", "Le lecteur permet de régler la vitesse et de conserver une copie hors ligne.", (
        "Ouvrez <b>Eden Média</b>. Choisissez une leçon, lancez la lecture et réglez la <b>Vitesse</b>. Suivez la transcription pendant l’écoute.",
        "Utilisez le sélecteur de langue pour changer de version. Chaque langue possède son propre enregistrement et sa transcription.",
        "Pour écouter sans réseau, sélectionnez <b>Enregistrer hors ligne</b> pendant que vous êtes connecté. Attendez le lien <b>Ouvrir les fichiers enregistrés</b>.",
    ), "Seuls les enregistrements publics autorisés peuvent être conservés. Vérifiez la langue avant d’enregistrer la copie sur cet appareil."),
    Chapter("offline-audio", "Écouter sans connexion", "Une leçon en français et sa transcription dans la bibliothèque hors ligne.", (
        "Sélectionnez <b>Ouvrir les fichiers enregistrés</b> dans le profil du navigateur qui a servi à l’enregistrement.",
        "Lancez la lecture du fichier. La transcription figure sous le lecteur. Si le navigateur a effacé la copie, reconnectez-vous pour la récupérer.",
        "Lorsque vous avez terminé, choisissez <b>Supprimer la copie</b>. Vérifiez que le fichier disparaît. Vous pourrez le récupérer en ligne si nécessaire.",
    ), "Toute personne utilisant le même profil du navigateur peut écouter les fichiers publics enregistrés, même après la déconnexion du compte."),
    Chapter("source-search", "Retrouver un passage", "Le tuteur propose un extrait de cours issu des documents approuvés.", (
        "Connectez-vous, ouvrez <b>Assistants d’étude</b> et choisissez <b>Tuteur</b>. Dans <b>Mots-clés</b>, saisissez <b>Rappel actif</b>.",
        "Sélectionnez <b>Trouver des passages</b>. Lisez l’extrait, puis choisissez <b>Ouvrir le cours</b> pour vérifier le contexte.",
        "Si aucun passage ne correspond, simplifiez la recherche ou choisissez un autre domaine. Le quota quotidien est commun à tous les modes.",
    ), "Cette version recherche des mots-clés dans des sources approuvées. Elle ne génère aucune réponse et n’a aucune autorité spirituelle. Évitez les données personnelles."),
    Chapter("campus-invitation", "Rejoindre un établissement", "La fenêtre d’invitation avant l’adhésion à un établissement.", (
        "Demandez une invitation à usage unique à l’administrateur de votre établissement. Gardez le code confidentiel.",
        "Connectez-vous et ouvrez <b>Établissement</b>. Saisissez le <b>Code d’invitation</b>, puis sélectionnez <b>Rejoindre</b>.",
        "Si le code a expiré ou a déjà servi, demandez une nouvelle invitation. Une fois admis, vérifiez le nom du groupe avant de proposer un sujet de discussion.",
    ), "Les services privés de l’établissement sont réservés aux membres autorisés. Signalez les contenus inappropriés et préservez la confidentialité des dossiers scolaires."),
    Chapter("sandbox", "Simuler un paiement", "Un exemple de reçu Mobile Money produit par le simulateur local.", (
        "Si la simulation est activée, ouvrez <b>Abonnements</b>. Choisissez une formule de démonstration et sélectionnez <b>Mobile Money</b>.",
        "Appliquez le code de test si vous le souhaitez. Sélectionnez <b>Préparer la simulation</b> et vérifiez le montant fictif.",
        "Choisissez <b>Simuler un succès</b> ou <b>Simuler un échec</b>. Vérifiez le résultat dans <b>Historique des simulations</b>.",
    ), "Aucun débit ni changement de droits réels. Ne saisissez jamais de numéro de carte, de mot de passe bancaire, de code secret Mobile Money ou de code de vérification."),
    Chapter("devices", "Gérer les appareils connectés", "La liste des appareils identifie la session actuelle.", (
        "Sélectionnez votre nom ou votre initiale en haut de la page. Sous <b>Appareils connectés</b>, comparez les dates. La mention <b>Cette session</b> désigne votre navigateur actuel.",
        "Pour fermer une autre session, choisissez <b>Fermer la session</b>. Vérifiez votre choix, puis sélectionnez <b>Confirmer la déconnexion</b> et consultez la liste actualisée.",
        "Avant de quitter un ordinateur partagé, choisissez <b>Se déconnecter</b> dans la barre supérieure. Vérifiez que le bouton de connexion réapparaît.",
    ), "Fermer un onglet peut laisser une session active. Sur un appareil partagé, supprimez les fichiers téléchargés et les copies audio enregistrées après usage."),
]


def anchor(c, number, title):
    key = f"p{number}"
    c.bookmarkPage(key)
    c.addOutlineEntry(title, key)


def link(c, number, left, bottom, right, top):
    c.linkRect("", f"p{number}", (left, bottom, right, top), relative=0, thickness=0)


def cover(c, fr, *, public=False):
    title = "Manuel d’utilisation" if fr else "User manual"
    anchor(c, 1, title)
    c.setFillColor(OBSIDIAN)
    c.rect(0, 0, W, H, fill=1, stroke=0)
    for r in range(140, 400, 26):
        c.setStrokeColor(GREEN)
        c.circle(W+50, H-125, r, stroke=1, fill=0)
    logo(c, M, H-122, 1.6)
    logo(c, W-230, 90, 4.1, colors.HexColor("#102E24"))
    edition = "ÉDITION FRANÇAISE" if fr else "ENGLISH EDITION"
    if public:
        edition = "ÉDITION PUBLIQUE   /   FR" if fr else "PUBLIC EDITION   /   EN"
    paragraph(c, edition, M, H-159,
              size=10, font="InterfaceBold", color=GOLD)
    paragraph(c, "EDEN<br/>NEXUS", M-2, H-203, size=69, leading=74,
              font="Editorial", color=IVORY)
    c.setStrokeColor(GOLD)
    c.line(M, 441, M+104, 441)
    paragraph(c, title, M, 414, size=30, font="Editorial", color=IVORY)
    message = ("Installer l’application, suivre un cours et emporter ses leçons audio."
               if fr else "Install the app, take a course and save audio lessons for later.")
    if public:
        message = ("Retrouvez les sept rubriques du menu, ouvrez un cours et emportez une leçon audio."
                   if fr else "Explore the seven menu sections, open a course and save a lesson for offline listening.")
    paragraph(c, message, M, 348, width=335, size=14, leading=22, color=IVORY)
    paragraph(c, "ACCÉDER AU SOMMAIRE  >" if fr else "OPEN CONTENTS  >",
              M, 252, size=10, font="InterfaceBold", color=GOLD)
    link(c, 2, M, 222, M+182, 265)
    founder = "Fondateur et concepteur" if fr else "Founder and Concept Designer"
    paragraph(c, founder+"<br/><b>LOKALA LOMBOTO Jonathan</b>", M, 143,
              size=11, color=IVORY)
    paragraph(c, "GitHub Pages" if public else ("Édition de démonstration" if fr else "Demonstration edition"),
              M, 65, size=9, color=GOLD)
    c.setFont("InterfaceBold", 9)
    c.drawRightString(W-M, 42, "01")
    c.showPage()


def frame(c, fr, number, title, *, public_count=None):
    anchor(c, number, title)
    c.setFillColor(PAPER)
    c.rect(0, 0, W, H, fill=1, stroke=0)
    logo(c, W-M-94, H-148, 2.4, MARK)
    logo(c, M, H-56, .67, GREEN)
    c.setFillColor(GREEN)
    c.setFont("InterfaceBold", 11)
    c.drawString(M+36, H-44, "EDEN NEXUS")
    section = "MANUEL D’UTILISATION    /    FR" if fr else "USER MANUAL    /    EN"
    c.setFont("InterfaceBold", 8.5)
    c.drawRightString(W-M, H-44, section)
    c.setStrokeColor(GOLD)
    c.setLineWidth(.65)
    c.line(M, H-69, W-M, H-69)
    c.line(M, 57, W-M, 57)
    c.setFont("InterfaceBold", 9)
    if number != 2:
        c.drawString(M, 33, "<  Sommaire" if fr else "<  Contents")
        link(c, 2, M-4, 20, M+85, 50)
    c.drawRightString(W-M, 33, f"{number:02d}   /   {public_count or len(EN)+2:02d}")
    c.setFont("Interface", 8)
    c.setFillColor(MUTED)
    label = "Édition de démonstration" if fr else "Demonstration edition"
    if public_count:
        label = "Édition publique · GitHub Pages" if fr else "Public edition · GitHub Pages"
    c.drawCentredString(W/2, 33, label)
    size = min(27, 27*(W-2*M)/stringWidth(title, "Editorial", 27))
    paragraph(c, title, M, H-89, size=size, font="Editorial", color=GREEN, leading=33)


def contents(c, fr, chapters):
    frame(c, fr, 2, "Sommaire" if fr else "Contents")
    line = ("Choisissez un titre pour accéder au chapitre. Sélectionnez Sommaire en bas de page pour revenir ici."
            if fr else "Choose a title to open a chapter. Select Contents at the foot of a page to return here.")
    paragraph(c, line, M, H-144, size=11, color=MUTED)
    for number, chapter in enumerate(chapters, 3):
        y = H-217-(number-3)*34
        c.setFillColor(BRASS)
        c.setFont("InterfaceBold", 10)
        c.drawString(M, y, f"{number:02d}")
        c.setFillColor(GREEN)
        c.setFont("Interface", 12)
        c.drawString(M+40, y, chapter.heading)
        c.drawRightString(W-M-2, y, ">")
        c.setLineWidth(.4)
        c.setStrokeColor(colors.HexColor("#CACFBE"))
        c.line(M, y-10, W-M, y-10)
        link(c, number, M, y-10, W-M, y+23)
    c.showPage()


def chapter_page(c, fr, number, chapter, *, public_image=None, public_count=None):
    frame(c, fr, number, chapter.heading, public_count=public_count)
    if public_image:
        from PIL import Image
        with Image.open(public_image) as photo:
            scale = min((W-2*M) / photo.width, 302 / photo.height)
            width, height = photo.width*scale, photo.height*scale
        y = H-146-height
        c.drawImage(str(public_image), (W-width)/2, y, width, height)
        y -= 12
    else:
        project.SHOTS = CAPTURES / "manual-fr" if fr and chapter.shot != "home-french" else CAPTURES
        try:
            y = project.screenshot(c, chapter.shot+".png", H-146, max_height=319)
        finally:
            project.SHOTS = CAPTURES
    y = paragraph(c, chapter.caption, M, y, size=9.2, color=MUTED, leading=13)-22
    for i, item in enumerate(chapter.instructions, 1):
        c.setFillColor(GREEN)
        c.circle(M+10, y-9, 10, fill=1, stroke=0)
        c.setFillColor(IVORY)
        c.setFont("InterfaceBold", 9)
        c.drawCentredString(M+10, y-12.4, str(i))
        y = paragraph(c, item, M+32, y, W-2*M-32,
                      size=10.8, leading=15.6)-13
    if y < 168:
        raise RuntimeError(f"Insufficient space on page {number} at {y} pt")
    c.setFillColor(LEAF)
    c.roundRect(M, 77, W-2*M, 85, 7, stroke=0, fill=1)
    paragraph(c, "À RETENIR" if fr else "REMEMBER", M+15, 150,
              size=8.4, font="InterfaceBold", color=GREEN)
    end = paragraph(c, chapter.reminder, M+15, 131, W-2*M-30, size=10, leading=14.3, color=OBSIDIAN)
    if end < 82:
        raise RuntimeError(f"Reminder exceeds box on page {number}")
    c.showPage()


def build(lang, chapters):
    fr = lang == "fr"
    target = STAGING / f"eden-nexus-{lang}.pdf"
    c = canvas.Canvas(str(target), pagesize=(W, H), lang=lang, invariant=True, pageCompression=1)
    title = "Manuel d’utilisation" if fr else "User manual"
    c.setTitle(f"EDEN NEXUS - {title}")
    c.setAuthor("EDEN NEXUS")
    c.setSubject("Guide illustré" if fr else "Illustrated guide")
    cover(c, fr)
    contents(c, fr, chapters)
    for n, chapter in enumerate(chapters, 3):
        chapter_page(c, fr, n, chapter)
    c.save()
    return target


def validate(target, *, count=len(EN)+2, previews=True):
    import pymupdf as fitz

    with fitz.open(target) as pdf:
        if len(pdf) != count or len(pdf.get_toc()) != count:
            raise RuntimeError("Wrong chapter or bookmark count")
        if [entry[2] for entry in pdf.get_toc()] != list(range(1, count+1)):
            raise RuntimeError("Bookmark destinations are out of order")
        expected = [[1], list(range(2, count))] + [[1]]*(count-2)
        for index, page in enumerate(pdf):
            if [l["page"] for l in page.get_links()] != expected[index]:
                raise RuntimeError(f"Broken contents link on page {index+1}")
            if len(page.get_images()) != int(index >= 2):
                raise RuntimeError(f"Unexpected image count on page {index+1}")
            text = page.get_text()
            if not text or "\ufffd" in text:
                raise RuntimeError(f"Problem extracting page {index+1}")
            for x0, y0, x1, y1, *_ in page.get_text("blocks"):
                if x0 < 0 or x1 > W+.1 or y0 < 0 or y1 > H+.1:
                    raise RuntimeError(f"Content outside page {index+1}")
        if not previews:
            pass
        elif shutil.which("pdftoppm"):
            subprocess.run(["pdftoppm", "-scale-to", "1024", "-png", str(target), str(target.with_suffix(""))], check=True)
        else:
            for n, page in enumerate(pdf, 1):
                page.get_pixmap(matrix=fitz.Matrix(1.25, 1.25)).save(
                    str(STAGING/f"{target.stem}-{n:02d}.png"))
    return {"file": target.name, "pages": count, "bookmarks": count, "illustrations": count-2,
            "bytes": target.stat().st_size, "sha256": sha256(target.read_bytes()).hexdigest()}


def main():
    fonts()
    STAGING.mkdir(parents=True, exist_ok=True)
    targets = [build("en", EN), build("fr", FR)]
    reports = [validate(t) for t in targets]
    PUBLIC.mkdir(parents=True, exist_ok=True)
    for target in targets:
        shutil.copyfile(target, PUBLIC / target.name)
    (STAGING / "verification.json").write_text(json.dumps(reports, indent=2), encoding="utf-8")
    print(json.dumps(reports, indent=2))


if __name__ == "__main__":
    main()
