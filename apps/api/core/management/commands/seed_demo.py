from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from academy.models import Course, Lesson
from library.models import Resource
from heritage.models import HistoricalArticle

COURSES = [
    ("learning-how-to-learn", "Learning how to learn", "Apprendre à apprendre", "academy", "learning", 45,
     "Build a thoughtful study practice through active recall, focused attention and reflection.",
     "Développez une méthode d'étude réfléchie grâce au rappel actif, à l'attention et à la réflexion.",
     [
      ("Start with a question", "Commencer par une question",
       "Learning begins with a useful question. Choose a topic that matters to you and write one question you want to answer. List what you already know and separate it from what you assume. This makes your study goal concrete.\n\nPractice: write a question about a subject you are studying, then explain why the answer would be useful. Save the question in your own notes. This demonstration lesson offers a learning activity, not a graded academic qualification.",
       "L'apprentissage commence par une question utile. Choisissez un sujet qui vous concerne et écrivez une question à laquelle vous souhaitez répondre. Distinguez ce que vous savez de ce que vous supposez. Votre objectif devient ainsi concret.\n\nExercice : formulez une question sur un sujet que vous étudiez, puis expliquez l'utilité de la réponse. Gardez cette question dans vos notes personnelles. Cette leçon de démonstration propose une activité, pas un diplôme académique."),
      ("Practice active recall", "Pratiquer le rappel actif",
       "Read a short passage, close it, and explain its main idea in your own words. Compare your explanation with the original and identify what you missed. Retrieval practice can reveal gaps that rereading alone may hide.\n\nPractice: choose three ideas from your notes and turn each into a question. Try answering without looking. Return to difficult questions after a break. Adjust the approach to your accessibility needs and learning context.",
       "Lisez un court passage, fermez-le et expliquez son idée principale avec vos propres mots. Comparez votre explication à l'original et repérez les éléments manquants. Le rappel peut révéler des lacunes que la relecture laisse passer.\n\nExercice : transformez trois idées de vos notes en questions. Répondez sans regarder. Revenez aux questions difficiles après une pause. Adaptez cette méthode à vos besoins d'accessibilité et à votre contexte."),
      ("Reflect and plan", "Réfléchir et planifier",
       "A useful study plan is realistic and revisable. Identify one idea you can explain, one that needs work, and one action for your next session. Progress is a record of participation, not a measure of your worth.\n\nPractice: schedule a short review and decide what evidence would show that you understand the topic. You can now mark this demonstration course complete. The completion certificate records participation only.",
       "Un plan d'étude utile est réaliste et adaptable. Identifiez une idée que vous savez expliquer, une autre à approfondir et une action pour votre prochaine séance. Les progrès reflètent votre participation, pas votre valeur.\n\nExercice : prévoyez une courte révision et décidez comment vérifier votre compréhension. Vous pouvez maintenant terminer ce parcours de démonstration. Le certificat atteste uniquement de la participation.")
     ]),
    ("the-art-of-teaching", "The art of purposeful teaching", "L'art d'enseigner avec intention", "academy", "teaching", 35,
     "Design clear learning goals, inclusive activities and meaningful feedback.",
     "Concevez des objectifs clairs, des activités inclusives et des retours constructifs.",
     [
      ("Define the learning goal", "Définir l'objectif d'apprentissage",
       "Describe what a learner should be able to do after your lesson. Prefer observable actions such as explain, compare or create. Match the scope to the time available.\n\nPractice: replace 'understand the topic' with a specific action and a simple way for the learner to demonstrate it.",
       "Décrivez ce que l'apprenant pourra faire après votre cours. Préférez des actions observables comme expliquer, comparer ou créer. Adaptez l'objectif au temps disponible.\n\nExercice : remplacez « comprendre le sujet » par une action précise et une manière simple de la démontrer."),
      ("Make participation accessible", "Rendre la participation accessible",
       "Offer information in readable text and an alternative format where possible. Explain unfamiliar vocabulary, provide adequate contrast and avoid making speed the only path to success.\n\nPractice: identify one barrier in a lesson you teach and describe a reasonable adjustment.",
       "Proposez des informations dans un texte lisible et, si possible, dans un autre format. Expliquez le vocabulaire inconnu, assurez un contraste suffisant et ne faites pas de la rapidité la seule voie vers la réussite.\n\nExercice : repérez un obstacle dans un cours et proposez une adaptation raisonnable."),
      ("Give actionable feedback", "Donner un retour constructif",
       "Feedback should identify a strength, explain a specific gap and suggest a next step. Invite the learner to respond. Avoid comments that label a person's fixed ability.\n\nPractice: write two sentences of feedback on a fictional assignment using evidence from the work.",
       "Un retour utile souligne un point fort, explique une difficulté précise et propose une prochaine étape. Invitez l'apprenant à réagir. Évitez les jugements sur ses capacités supposées immuables.\n\nExercice : rédigez deux phrases de retour sur un devoir fictif en vous appuyant sur le travail.")
     ]),
    ("foundations-of-faith", "Foundations of faith & everyday life", "Fondements de la foi et vie quotidienne", "discipleship", "faith", 40,
     "Explore Christian learning through context, reflection and service.",
     "Explorez la formation chrétienne par le contexte, la réflexion et le service.",
     [
      ("A posture of learning", "Une attitude d'apprentissage",
       "Christian discipleship includes learning, prayer, community and service. Christians express these practices in different traditions. This course introduces reflective activities without claiming to assess anyone's relationship with God.\n\nReflection: what do humility, curiosity and care for others look like in your learning?",
       "La formation chrétienne comprend l'apprentissage, la prière, la communauté et le service. Les traditions chrétiennes expriment ces pratiques de diverses manières. Ce cours propose des réflexions sans prétendre mesurer la relation de quiconque avec Dieu.\n\nRéflexion : comment l'humilité, la curiosité et le souci d'autrui se manifestent-ils dans vos études ?"),
      ("Read with care", "Lire avec attention",
       "When studying a biblical passage, consider its literary form, historical context and place in the wider text. Distinguish the text itself from a teacher's interpretation. Ask qualified mentors when a passage raises difficult questions.\n\nActivity: record one observation, one question and one possible application. No copyrighted Bible translation is reproduced in this demonstration.",
       "Pour étudier un passage biblique, considérez son genre littéraire, son contexte historique et sa place dans l'ensemble du texte. Distinguez le texte de l'interprétation d'un enseignant. Consultez des mentors qualifiés pour les questions difficiles.\n\nActivité : notez une observation, une question et une application possible. Aucune traduction biblique protégée n'est reproduite ici."),
      ("Serve with respect", "Servir avec respect",
       "Service begins by listening to a community's expressed needs. Seek consent, respect dignity and work with accountable local leaders. Spiritual practices must never be used to justify coercion or abuse.\n\nReflection: plan one modest act of service that respects the choices of those involved. Completion tracks the learning activity only.",
       "Le service commence par l'écoute des besoins exprimés par une communauté. Recherchez le consentement, respectez la dignité et collaborez avec des responsables locaux redevables. Les pratiques spirituelles ne doivent jamais justifier la contrainte ou les abus.\n\nRéflexion : préparez une action modeste qui respecte les choix des personnes concernées. La progression concerne uniquement l'activité pédagogique.")
     ]),
    ("reading-the-bible-with-context", "Reading the Bible with context", "Lire la Bible dans son contexte", "discipleship", "scripture", 25,
     "Practice observation and responsible interpretation without automated spiritual judgments.",
     "Pratiquez l'observation et l'interprétation responsable sans jugement spirituel automatisé.",
     [
      ("Observe before interpreting", "Observer avant d'interpréter",
       "Notice repeated words, speakers and literary structure before deciding what a passage means. Write down what the text says separately from what you infer.\n\nPractice: use a legally available Bible translation of your choice and list three observations from a short passage.",
       "Repérez les mots répétés, les personnes qui parlent et la structure littéraire avant de décider du sens d'un passage. Séparez ce que le texte dit de vos déductions.\n\nExercice : utilisez une traduction biblique légalement accessible et notez trois observations sur un court passage."),
      ("Respect context and community", "Respecter le contexte et la communauté",
       "Compare interpretations respectfully and consult qualified human teachers. AI can assist with organization but does not provide divine revelation or authoritative prophecy. Protect private reflections and choose carefully what you share.\n\nPractice: formulate a question you would discuss with a trusted mentor.",
       "Comparez les interprétations avec respect et consultez des enseignants humains qualifiés. L'IA peut aider à organiser les idées, mais elle ne fournit ni révélation divine ni prophétie faisant autorité. Protégez vos réflexions personnelles et choisissez ce que vous partagez.\n\nExercice : formulez une question à discuter avec un mentor de confiance.")
     ]),
    ("exploring-african-heritage", "Exploring African heritage", "Explorer les patrimoines africains", "heritage", "heritage", 35,
     "Learn how to ask historical questions and distinguish evidence, interpretation and oral tradition.",
     "Apprenez à poser des questions historiques et à distinguer sources, interprétations et traditions orales.",
     [
      ("Many histories, many voices", "Des histoires et des voix multiples",
       "Africa's histories are diverse. A responsible introduction avoids treating a continent as one culture or one timeless story. Begin with a particular place, period and historical question.\n\nPractice: choose a research question and identify whose perspectives might be missing. This is a demonstration research-methods lesson, not an expert-reviewed historical article.",
       "Les histoires africaines sont diverses. Une introduction responsable évite de réduire un continent à une seule culture ou à un récit immuable. Commencez par un lieu, une période et une question précise.\n\nExercice : choisissez une question et repérez les perspectives qui pourraient manquer. Cette leçon présente une méthode de recherche, pas un article historique validé par des experts."),
      ("Evaluate sources", "Évaluer les sources",
       "For each source, record its creator, date, purpose and limitations. A primary source can provide important evidence while still containing bias or gaps. Compare independent sources before making a confident claim.\n\nPractice: create a source log with columns for claim, evidence, uncertainty and citation. Never invent a citation to fill an empty field.",
       "Pour chaque source, relevez son auteur, sa date, son objectif et ses limites. Une source primaire peut apporter des preuves importantes tout en comportant des biais ou des lacunes. Comparez des sources indépendantes avant d'affirmer un fait.\n\nExercice : créez un registre avec les colonnes affirmation, preuve, incertitude et référence. N'inventez jamais une citation pour remplir une case vide."),
      ("Honor oral traditions", "Respecter les traditions orales",
       "Oral histories require informed consent, careful attribution and respect for community knowledge. Explain the difference between a recorded memory, an interpretation and a claim supported by multiple sources. Do not publish sensitive cultural knowledge without permission.\n\nPractice: draft a respectful interview invitation and a consent question.",
       "Les histoires orales exigent un consentement éclairé, une attribution précise et le respect des savoirs communautaires. Distinguez un souvenir recueilli, une interprétation et une affirmation corroborée. Ne publiez pas de connaissances culturelles sensibles sans autorisation.\n\nExercice : rédigez une invitation respectueuse à un entretien et une question de consentement.")
     ]),
    ("kingdom-of-kongo", "Researching the Kingdom of Kongo", "Étudier le royaume du Kongo", "heritage", "kongo", 25,
     "A guided demonstration of source literacy using a clearly identified historical research theme.",
     "Une démonstration guidée de lecture critique des sources autour d'un thème historique explicite.",
     [
      ("Frame the research", "Définir la recherche",
       "The Kingdom of Kongo is the theme for this demonstration exercise. Before writing an account, define a time period and compare scholarly work, archival material and oral tradition. The exercise does not supply invented historical evidence.\n\nPractice: formulate a question about political organization, language or cultural exchange and list the kinds of evidence you would seek.",
       "Le royaume du Kongo constitue le thème de cet exercice de démonstration. Avant de rédiger un récit, délimitez une période et comparez travaux universitaires, archives et traditions orales. L'exercice ne fournit aucune preuve historique inventée.\n\nExercice : formulez une question sur l'organisation politique, la langue ou les échanges culturels et indiquez les sources à rechercher."),
      ("Build a transparent account", "Construire un récit transparent",
       "Document the provenance of each source and distinguish documented facts from hypotheses. Mark uncertain dates as uncertain. A historical map should name its date and source rather than implying permanent boundaries.\n\nPractice: write a short research proposal containing a question, proposed sources and a statement of limitations. Expert review is required before publishing a historical article.",
       "Documentez la provenance de chaque source et distinguez les faits établis des hypothèses. Signalez les dates incertaines. Une carte historique doit indiquer sa date et sa source au lieu de suggérer des frontières permanentes.\n\nExercice : rédigez un projet comprenant une question, des sources envisagées et des limites. Un examen expert est nécessaire avant publication.")
     ]),
]


class Command(BaseCommand):
    help = "Create idempotent bilingual demonstration content. Never creates user accounts or credentials."

    @transaction.atomic
    def handle(self, *args, **options):
        if not settings.DEVELOPMENT:
            raise CommandError("Seed data is restricted to development.")
        starts = {}
        for slug, title, title_fr, category, image_key, duration, summary, summary_fr, lessons in COURSES:
            course, created = Course.objects.get_or_create(slug=slug, defaults={
                "title": title, "title_fr": title_fr, "category": category, "image_key": image_key,
                "duration_minutes": duration, "summary": summary, "summary_fr": summary_fr,
                "instructor_name": "UFALME Group demonstration faculty · fictional",
                "status": Course.Status.PUBLISHED, "institution": None,
                "prerequisite": starts.get(category),
            })
            if not created:
                continue  # Never overwrite courses, lessons or tenant ownership on a repeat run.
            starts.setdefault(category, course)
            for position, (heading, heading_fr, body, body_fr) in enumerate(lessons, start=1):
                Lesson.objects.create(course=course, position=position, title=heading, title_fr=heading_fr, body=body, body_fr=body_fr)
        resources = [
            ("A purposeful lesson plan", "Une fiche de cours intentionnelle", "lesson-plan",
             "A reusable planning worksheet for teachers.", "Une fiche de préparation réutilisable pour enseignants.",
             "1. Learning goal: what will the learner be able to do?\n2. Starting point: what do they already know?\n3. Activity: how will they practice?\n4. Access: what barriers can you remove?\n5. Evidence: how will they demonstrate learning?\n6. Reflection: what will you change next time?",
             "1. Objectif : que pourra faire l'apprenant ?\n2. Point de départ : que sait-il déjà ?\n3. Activité : comment pratiquer ?\n4. Accès : quels obstacles supprimer ?\n5. Preuve : comment montrer les acquis ?\n6. Réflexion : que changer la prochaine fois ?"),
            ("Historical source log", "Registre de sources historiques", "worksheet",
             "Record evidence and uncertainty without fabricated citations.", "Consignez les preuves et les incertitudes sans inventer de références.",
             "For each claim, record: source creator; title; date; location or stable URL; quoted page; source type; interpretation; uncertainty. Leave unknown fields explicitly marked unknown. Ask for expert review before publication.",
             "Pour chaque affirmation, relevez : auteur, titre, date, lieu ou URL stable, page citée, type de source, interprétation et incertitude. Indiquez les données inconnues. Demandez un examen expert avant publication."),
            ("A week of reflective learning", "Une semaine d'apprentissage réfléchi", "reading",
             "An original guide to study, reflection and community service.", "Un guide original d'étude, de réflexion et de service.",
             "Day 1: choose a question. Day 2: read carefully. Day 3: practice recall. Day 4: ask someone to explain another perspective. Day 5: connect learning to service. Day 6: review. Day 7: rest and reflect. Adapt the plan to your circumstances.",
             "Jour 1 : choisissez une question. Jour 2 : lisez avec attention. Jour 3 : pratiquez le rappel. Jour 4 : écoutez une autre perspective. Jour 5 : reliez apprentissage et service. Jour 6 : révisez. Jour 7 : reposez-vous et réfléchissez. Adaptez ce programme à votre situation."),
        ]
        for title, title_fr, kind, desc, desc_fr, body, body_fr in resources:
            if Resource.objects.filter(title=title, institution=None).exists():
                continue
            Resource.objects.create(title=title, institution=None, **{
                "title_fr": title_fr, "kind": kind, "description": desc, "description_fr": desc_fr,
                "body": body, "body_fr": body_fr, "license": "CC BY 4.0 — original demonstration material",
                "author": "UFALME Group demonstration editorial team · fictional", "published": True,
            })
        for slug, title, title_fr, year, period in [
            ("research-ancient-civilizations", "Investigating ancient civilizations", "Étudier les civilisations anciennes", -3000, "Research theme · ancient history"),
            ("research-kongo", "Research theme: Kingdom of Kongo", "Thème de recherche : royaume du Kongo", 1400, "Research theme · precolonial histories"),
            ("research-independence", "Researching independence movements", "Étudier les mouvements d'indépendance", 1960, "Research theme · modern history"),
        ]:
            HistoricalArticle.objects.get_or_create(slug=slug, defaults={
                "title": title, "title_fr": title_fr, "summary": "Demonstration research prompt. Dates are navigation markers, not verified claims.",
                "summary_fr": "Sujet de recherche de démonstration. Les dates sont des repères de navigation, pas des faits validés.",
                "body": "Define a question, seek reliable sources, compare perspectives and document uncertainty. This sample is a research prompt, not a historical account. No archival evidence or citations are asserted. Expert editorial review is pending.",
                "body_fr": "Définissez une question, recherchez des sources fiables, comparez les perspectives et documentez les incertitudes. Cet exemple propose une recherche, pas un récit historique. Aucune archive ni référence n'est affirmée. Une validation experte reste nécessaire.",
                "year": year, "period": period, "evidence_type": "demonstration", "source_title": "", "source_url": "", "published": True,
            })
        from django.core.management import call_command
        call_command("seed_readings")
        from assistants.approvals import approve_demo_materials
        approve_demo_materials(COURSES, resources)
        self.stdout.write(self.style.SUCCESS("Demo seed complete. Existing content preserved. No user accounts created."))

