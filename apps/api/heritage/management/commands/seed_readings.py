from django.core.management.base import BaseCommand
from heritage.models import HistoricalArticle

# Dates index the evidence being discussed. Source references are editorial metadata.
READINGS = [
    (1400, "mbanza-kongo", "Mbanza Kongo, a royal capital", "Mbanza Kongo, capitale royale",
     "Look for the spaces that brought political and spiritual life together.",
     "Repérez les lieux qui reliaient la vie politique à la vie spirituelle.",
     "UNESCO describes Mbanza Kongo as the political and spiritual centre of the Kingdom of Kongo. The historic town grew around sites including the royal residence and customary court. The year 1400 places this reading on the timeline. It is not a precise founding date.",
     "Selon l’UNESCO, Mbanza Kongo était le centre politique et spirituel du royaume du Kongo. La ville s’est développée notamment autour de la résidence royale et du tribunal coutumier. Le repère 1400 situe la lecture dans le temps sans donner de date précise de fondation.",
     "UNESCO World Heritage Centre · Mbanza Kongo, property 1511", "https://whc.unesco.org/en/list/1511/"),
    (1491, "kongo-baptism", "Kongo and Christianity in 1491", "Le Kongo et le christianisme en 1491",
     "Distinguish an event at court from the experiences of a whole population.",
     "Distinguez un événement à la cour du vécu de toute une population.",
     "The Metropolitan Museum of Art dates the baptism of the king of Kongo as João I to 1491. The chronology also describes the work of court artists who drew on Christian imagery and local artistic traditions. A royal baptism alone cannot tell us how every community practised its faith.",
     "Le Metropolitan Museum of Art situe en 1491 le baptême du roi du Kongo sous le nom de João Ier. La chronologie évoque aussi les artistes de la cour qui associaient des images chrétiennes aux traditions artistiques locales. Le baptême royal ne suffit pas à décrire la foi vécue par chaque communauté.",
     "The Metropolitan Museum of Art · Central Africa, 1400–1600 A.D.", "https://www.metmuseum.org/ko/toah/ht/08/afc"),
    (1960, "congo-independence", "30 June 1960 in the Congo", "Le 30 juin 1960 au Congo",
     "Read an institutional account of independence and identify its perspective.",
     "Lisez un récit institutionnel de l’indépendance et identifiez son point de vue.",
     "On 30 June 1960, the former Belgian Congo gained independence. The United Nations account of its Congo operation gives this date before describing the political crisis and the request for assistance in July. Read it alongside Congolese accounts to compare the questions each source addresses.",
     "Le 30 juin 1960, l’ancien Congo belge a accédé à l’indépendance. Le récit de l’ONU sur son opération au Congo mentionne cette date avant de décrire la crise politique et la demande d’assistance en juillet. Comparez les questions abordées par ce récit à celles de témoignages congolais.",
     "United Nations Peacekeeping · ONUC background", "https://peacekeeping.un.org/sites/default/files/past/onucB.htm"),
]


class Command(BaseCommand):
    help = "Install introductory readings with citations, preserving any existing edition."

    def handle(self, **options):
        for year, slug, title, title_fr, summary, summary_fr, body, body_fr, source, url in READINGS:
            HistoricalArticle.objects.get_or_create(slug=slug, defaults={
                "year": year, "period": str(year), "title": title, "title_fr": title_fr,
                "summary": summary, "summary_fr": summary_fr,
                "body": body + "\n\nDemonstration reading. Editorial review pending.",
                "body_fr": body_fr + "\n\nLecture de démonstration en attente de révision.",
                "source_title": source, "source_url": url, "evidence_type": "interpretation", "published": True,
            })
