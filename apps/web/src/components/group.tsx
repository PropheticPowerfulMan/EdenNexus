import Link from "next/link";
import {
  ArrowUpRight,
  ArrowRight,
  BookOpen,
  BookOpenText,
  FileText,
  Landmark,
  Headphones,
  Users,
  Feather,
  Mail,
  MessagesSquare,
} from "lucide-react";
import { publicPath } from "@/lib/base-path";
import { AnniversarySpotlight } from "./spotlight";
import { useEditorial } from "./editorial";
import type { Locale } from "@/lib/api";
import styles from "./group.module.css";

type Tr = (en: string, fr: string) => string;
const translate =
  (locale: Locale): Tr =>
  (en, fr) =>
    locale === "fr" ? fr : en;

export function motto(tr: Tr) {
  return tr(
    "Advancing Knowledge - Upholding Truth - Transforming Generations.",
    "Faire progresser le savoir - Défendre la vérité - Transformer les générations.",
  );
}

function introduction(tr: Tr) {
  return tr(
    "At UFALME Group, we believe that true education goes beyond the acquisition of knowledge. It develops wisdom, strengthens character, cultivates creativity, and prepares individuals to serve God and humanity.",
    "Chez UFALME Group, nous croyons que la véritable éducation va au-delà de l’acquisition de connaissances. Elle développe la sagesse, forge le caractère, cultive la créativité et prépare chacun à servir Dieu et l’humanité.",
  );
}

function foundations(tr: Tr) {
  return tr(
    "Grounded in a biblical worldview, we are committed to developing educational resources, publications, and media content that promote truth, academic excellence, critical thinking, moral integrity, and cultural understanding.",
    "Guidés par une vision biblique du monde, nous nous engageons à créer des ressources pédagogiques, des publications et des contenus médiatiques qui favorisent la vérité, l’excellence académique, l’esprit critique, l’intégrité morale et la compréhension des cultures.",
  );
}

function generations(tr: Tr) {
  return tr(
    "We seek to equip present and future generations with the knowledge, values, and perspectives necessary to understand the world, appreciate its rich cultural heritage, and contribute meaningfully to society.",
    "Nous voulons transmettre aux générations présentes et futures les connaissances, les valeurs et les perspectives nécessaires pour comprendre le monde, apprécier la richesse de son patrimoine culturel et contribuer de manière significative à la société.",
  );
}

function Scripture({ tr }: { tr: Tr }) {
  return (
    <figure className={styles.scripture}>
      <BookOpen strokeWidth={1.5} aria-hidden="true" size={25} />
      <blockquote>
        {tr(
          "“The fear of the LORD is the beginning of knowledge.”",
          "« La crainte de l’Éternel est le commencement de la connaissance. »",
        )}
      </blockquote>
      <figcaption>
        {tr("Proverbs 1:7 (KJV)", "Proverbes 1:7 (d’après la KJV)")}
      </figcaption>
    </figure>
  );
}

export function Welcome({ locale, guest }: { locale: Locale; guest: boolean }) {
  const tr = translate(locale);
  const { copy, hero } = useEditorial(locale);
  return (
    <>
      <section className={styles.welcome} aria-labelledby="group-welcome">
        <div className={styles.copy}>
          <p className={styles.eyebrow}>
            {copy.welcome ||
              tr("Welcome to UFALME Group", "Bienvenue chez UFALME Group")}
          </p>
          <h1 id="group-welcome">
            {copy.headline ||
              tr("Where Faith, Knowledge,", "Là où se rencontrent foi,")}{" "}
            <em>
              {copy.emphasis ||
                tr("and Creativity Meet", "savoir et créativité")}
            </em>
          </h1>
          <p className={styles.introduction}>
            {copy.introduction || introduction(tr)}
          </p>
          <div className={styles.actions}>
            <Link className="button button-secondary" href="/education">
              {tr("Explore education", "Explorer les formations")}{" "}
              <ArrowUpRight size={17} />
            </Link>
            <Link href="/about" className="hero-text-link">
              {tr("Our mission", "Notre mission")} <ArrowRight size={16} />
            </Link>
          </div>
        </div>
        <figure className={styles.landscape}>
          <img
            src={hero}
            width={1536}
            height={1024}
            fetchPriority="high"
            alt={
              copy.heroAlt ||
              tr(
                "Birds shelter in the branches of a great tree grown from a mustard seed.",
                "Les oiseaux trouvent refuge dans les branches d’un grand arbre né d’un grain de moutarde.",
              )
            }
          />
          <figcaption>
            <em>{tr("The kingdom of heaven", "Le royaume des cieux")}</em>
            <span>{tr("Matthew 13:31–32", "Matthieu 13:31–32")}</span>
          </figcaption>
        </figure>
        <p className={styles.motto}>{copy.tagline || motto(tr)}</p>
      </section>
      <AnniversarySpotlight locale={locale} guest={guest} />
      <Scripture tr={tr} />
      <div className={styles.portals}>
        {[
          {
            href: "/publishing",
            Icon: BookOpenText,
            title: tr("Publications", "Publications"),
            text: tr("Read and cite", "Lire et citer"),
          },
          {
            href: "/media",
            Icon: Headphones,
            title: tr("Audio lessons", "Leçons audio"),
            text: tr("Listen in two languages", "Écouter en deux langues"),
          },
          {
            href: "/heritage",
            Icon: Landmark,
            title: tr("Cultural heritage", "Patrimoine culturel"),
            text: tr(
              "Explore African history",
              "Explorer l’histoire africaine",
            ),
          },
          {
            href: "/projects",
            Icon: Feather,
            title: tr("Creative projects", "Projets créatifs"),
            text: tr("Make something together", "Créer ensemble"),
          },
        ].map(({ href, Icon, title, text }) => (
          <Link className="pillar" href={href} key={href}>
            <span className={styles.tileIcon}>
              <Icon size={21} strokeWidth={1.6} />
            </span>
            <span>
              <strong>{title}</strong>
              <small>{text}</small>
            </span>
            <ArrowUpRight size={15} />
          </Link>
        ))}
      </div>
      <section className={styles.mission} aria-labelledby="service">
        <div>
          <span className="eyebrow">
            {tr("OUR PURPOSE", "NOTRE RAISON D’ÊTRE")}
          </span>
          <h2 id="service">
            {tr("Serving God and humanity", "Servir Dieu et l’humanité")}
          </h2>
        </div>
        <div>
          <p>{copy.foundations || foundations(tr)}</p>
          <p>{copy.generations || generations(tr)}</p>
        </div>
      </section>
    </>
  );
}

export function EducationIntro({
  locale,
  name,
}: {
  locale: Locale;
  name?: string;
}) {
  const tr = translate(locale);
  return (
    <>
      <div className="page-title">
        <span className="eyebrow">UFALME Group</span>
        <h1>{tr("Education", "Éducation")}</h1>
        <p>
          {name && tr("Welcome back, ", "Bon retour, ")}
          {name && name.split(" ")[0] + ". "}
          {tr(
            "Choose a course in learning, teaching, Christian discipleship or African heritage. Each course opens with a lesson you can try.",
            "Choisissez un cours sur l’apprentissage, la pédagogie, le discipulat chrétien ou le patrimoine africain. Commencez par une première leçon.",
          )}
        </p>
      </div>
      <div className="group-resource-links">
        <Link className="button button-outline" href="/teachers">
          <Users size={17} />
          {tr("Teaching resources", "Ressources pédagogiques")}
        </Link>
        <Link className="button button-outline" href="/library">
          <FileText size={17} />
          {tr("Browse the library", "Parcourir la bibliothèque")}
        </Link>
        <Link className="button button-outline" href="/heritage">
          <Landmark size={17} />
          {tr("History and heritage", "Histoire et patrimoine")}
        </Link>
        <Link className="button button-outline" href="/forum">
          <MessagesSquare size={17} />
          {tr("Discussion topics", "Sujets de discussion")}
        </Link>
      </div>
    </>
  );
}

export function GroupStory({ tr }: { tr: Tr }) {
  return (
    <>
      <section className={styles.story}>
        <div>
          <img src={publicPath("/logo.svg")} alt="" width={66} height={66} />
          <h2>
            {tr(
              "Where Faith, Knowledge, and Creativity Meet",
              "Là où se rencontrent foi, savoir et créativité",
            )}
          </h2>
        </div>
        <div>
          <p>{introduction(tr)}</p>
          <p>{foundations(tr)}</p>
          <p>{generations(tr)}</p>
        </div>
      </section>
      <Scripture tr={tr} />
      <div className="group-resource-links">
        <Link href="/projects" className="button button-primary">
          {tr("Explore our projects", "Découvrir nos projets")}{" "}
          <ArrowRight size={16} />
        </Link>
        <Link href="/contact" className="button contact-link">
          <Mail size={17} aria-hidden />
          {tr("Contact us", "Nous contacter")} <ArrowUpRight size={16} aria-hidden />
        </Link>
      </div>
    </>
  );
}
