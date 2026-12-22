"use client";
import { useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  Download,
  Feather,
  BookOpen,
  AudioLines,
} from "lucide-react";
import { publicPath, isPages } from "@/lib/base-path";
import type { Locale } from "@/lib/api";
import styles from "./group.module.css";

function briefs(locale: Locale) {
  const tr = (en: string, fr: string) => (locale === "fr" ? fr : en);
  return [
    {
      id: "reading-circle",
      icon: BookOpen,
      category: tr("Education", "Éducation"),
      title: tr(
        "A reading circle on wisdom",
        "Un cercle de lecture sur la sagesse",
      ),
      output: tr(
        "Write a discussion guide for a small group using Proverbs 1:7.",
        "Préparez un guide d’échange en petit groupe à partir de Proverbes 1:7.",
      ),
      steps: [
        tr(
          "Read the verse on the home page. Note the translation and the reference.",
          "Lisez le verset de l’accueil. Notez la traduction et la référence.",
        ),
        tr(
          "Ask how knowledge and wisdom differ. Invite an example from school or family life.",
          "Demandez en quoi le savoir et la sagesse diffèrent. Cherchez un exemple à l’école ou en famille.",
        ),
        tr(
          "Write two open questions and one practical way to serve someone this week.",
          "Rédigez deux questions ouvertes et proposez une façon concrète d’aider quelqu’un cette semaine.",
        ),
      ],
      resource: "/",
      link: tr("Read the verse", "Lire le verset"),
    },
    {
      id: "heritage-notebook",
      icon: Feather,
      category: tr("Publishing", "Éditions"),
      title: tr("A page of African history", "Une page d’histoire africaine"),
      output: tr(
        "Prepare an illustrated, sourced page for your class or reading group.",
        "Réalisez une page illustrée et sourcée pour votre classe ou votre groupe de lecture.",
      ),
      steps: [
        tr(
          "Pick an article in the heritage collection. Check its cited source and record its title.",
          "Choisissez un article sur le patrimoine. Consultez la source citée et notez son titre.",
        ),
        tr(
          "Write one documented fact and one interpretation. Label any oral tradition separately.",
          "Présentez un fait documenté et une interprétation. Distinguez clairement toute tradition orale.",
        ),
        tr(
          "Draw a scene or object. Add a caption and the source, then ask a reader to check the claims.",
          "Dessinez une scène ou un objet. Ajoutez la légende et la source, puis faites vérifier les affirmations.",
        ),
      ],
      resource: "/heritage",
      link: tr("Explore the sources", "Explorer les sources"),
    },
    {
      id: "audio-lesson",
      icon: AudioLines,
      category: tr("Media", "Médias"),
      title: tr("Teach in one minute", "Enseigner en une minute"),
      output: tr(
        "Produce a short audio lesson with a transcript for a learner who prefers to read.",
        "Créez une leçon audio courte et sa transcription pour une personne qui préfère lire.",
      ),
      steps: [
        tr(
          "Listen to a sample lesson and mark its opening question.",
          "Écoutez une leçon et repérez la question de départ.",
        ),
        tr(
          "Choose an idea. Write a question, an example and an invitation to practise.",
          "Choisissez une idée. Rédigez une question, un exemple et une invitation à pratiquer.",
        ),
        tr(
          "Record your own voice, time it and compare the recording with your transcript.",
          "Enregistrez votre voix, chronométrez la leçon et comparez le résultat à la transcription.",
        ),
      ],
      resource: "/media",
      link: tr("Listen to a lesson", "Écouter une leçon"),
    },
  ];
}

export function ProjectsPage({ locale }: { locale: Locale }) {
  const tr = (en: string, fr: string) => (locale === "fr" ? fr : en);
  return (
    <>
      <div className="page-title">
        <span className="eyebrow">UFALME Group</span>
        <h1>{tr("Projects", "Projets")}</h1>
        <p>
          {tr(
            "Try one of these guided activities independently or with a group. Download the brief to keep your checklist when you leave this page.",
            "Choisissez une activité à réaliser seul ou en groupe. Téléchargez la fiche pour conserver votre liste de tâches en quittant cette page.",
          )}
        </p>
      </div>
      <div className={styles.projects}>
        {briefs(locale).map((project) => (
          <Project key={project.id} project={project} locale={locale} />
        ))}
      </div>
      <Link href="/contact" className="button button-outline">
        {tr("Suggest a project", "Proposer un projet")}{" "}
        <ArrowUpRight size={17} />
      </Link>
    </>
  );
}

function Project({
  project,
  locale,
}: {
  project: ReturnType<typeof briefs>[number];
  locale: Locale;
}) {
  const [done, setDone] = useState<number[]>([]);
  const tr = (en: string, fr: string) => (locale === "fr" ? fr : en);
  const {
    icon: Icon,
    title,
    category,
    steps,
    id,
    output,
    link,
    resource,
  } = project;
  function save() {
    const text = [
      "UFALME Group · " + category,
      title,
      "",
      output,
      "",
      ...steps.map((step, i) => (done.includes(i) ? "[x] " : "[ ] ") + step),
      "",
      link +
        " · " +
        new URL(
          publicPath(resource) + (isPages && resource !== "/" ? "/" : ""),
          location.origin,
        ).href,
    ].join("\n");
    const file = new Blob(["\uFEFF", text], {
      type: "text/plain;charset=utf-8",
    });
    const url = URL.createObjectURL(file);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "ufalme-" + id + "-" + locale + ".txt";
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <article className={styles.project}>
      <div className={styles.projectIcon}>
        <Icon size={28} strokeWidth={1.5} />
      </div>
      <div>
        <span className="eyebrow">{category}</span>
        <h2>{title}</h2>
        <p>{output}</p>
        <details>
          <summary>
            {tr("Activity steps", "Étapes de l’activité")}
            <span aria-live="polite">
              {done.length} / {steps.length}
            </span>
            <ChevronDown size={17} />
          </summary>
          {steps.map((step, i) => (
            <label key={i}>
              <input
                type="checkbox"
                checked={done.includes(i)}
                onChange={() =>
                  setDone((ids) =>
                    ids.includes(i) ? ids.filter((n) => n !== i) : [...ids, i],
                  )
                }
              />
              <span>{step}</span>
            </label>
          ))}
          {done.length === steps.length && (
            <p role="status">
              <Check size={16} />{" "}
              {tr("Checklist complete", "Toutes les étapes sont terminées")}
            </p>
          )}
        </details>
        <div className={styles.actions}>
          <Link href={resource} className="button button-primary">
            {link} <ArrowUpRight size={16} />
          </Link>
          <button
            type="button"
            onClick={save}
            className="button button-outline"
          >
            <Download size={16} />
            {tr("Download brief", "Télécharger la fiche")}
          </button>
        </div>
      </div>
    </article>
  );
}
