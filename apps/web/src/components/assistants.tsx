"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import {
  ArrowUpRight,
  BookOpen,
  Check,
  Search,
  ShieldCheck,
} from "lucide-react";

import { api, ApiError, type Locale, type User } from "@/lib/api";
import { Button } from "@/components/ui/button";
import css from "./assistants.module.css";

type Translate = (en: string, fr: string) => string;
type Props = { locale: Locale; tr: Translate; user?: User; onAuth: () => void };
type Source = {
  id: string;
  kind: "resource" | "lesson";
  title: string;
  excerpt: string;
  truncated: boolean;
  alternate_title?: string;
  alternate_excerpt?: string;
  href: string;
  label: string;
  position?: number;
  author: string;
  license?: string;
};
type Budget = { remaining: number; limit: number };
type SearchResults = Budget & {
  sources: Source[];
  status: "matches" | "insufficient_evidence";
};

function modes(tr: Translate) {
  return [
    [
      "tutor",
      tr("Student tutor", "Tuteur"),
      tr(
        "Explore study methods in approved lessons.",
        "Explorez des méthodes de travail dans les leçons approuvées.",
      ),
      tr("Active recall", "Rappel actif"),
    ],
    [
      "teacher",
      tr("Teacher", "Enseignant"),
      tr(
        "Search approved lesson plans and worksheets for an activity.",
        "Cherchez une activité dans les plans de cours et fiches approuvés.",
      ),
      tr("Learning goal", "Objectif"),
    ],
    [
      "historian",
      tr("Historian", "Historien"),
      tr(
        "Find heritage lessons. Research exercises are starting points for checking historical evidence.",
        "Consultez des leçons de patrimoine. Les exercices vous aident à rechercher des preuves historiques.",
      ),
      tr("Kingdom of Kongo", "Royaume du Kongo"),
    ],
    [
      "bible",
      tr("Bible study", "Étude biblique"),
      tr(
        "Explore discipleship lessons. These readings offer study guidance and carry no divine authority.",
        "Explorez les leçons de discipulat. Ces lectures guident votre étude sans prétendre à une autorité divine.",
      ),
      tr("Biblical context", "Contexte biblique"),
    ],
    [
      "research",
      tr("Research", "Recherche"),
      tr(
        "Compare passages in approved courses and library materials.",
        "Comparez des extraits de cours et de ressources approuvés.",
      ),
      tr("Oral tradition", "Tradition orale"),
    ],
    [
      "translator",
      tr("Translator", "Traducteur"),
      tr(
        "Compare published French and English editions. This mode does not translate new text.",
        "Comparez les éditions française et anglaise publiées. Ce mode ne traduit pas de nouveaux textes.",
      ),
      tr("Learning", "Apprentissage"),
    ],
    [
      "creator",
      tr("Content creator", "Créateur de contenu"),
      tr(
        "Gather examples and instructions. Check attribution and reuse permissions.",
        "Rassemblez des exemples et des consignes. Vérifiez les droits et les mentions d’auteur.",
      ),
      tr("Feedback", "Retour"),
    ],
    [
      "career",
      tr("Career mentor", "Orientation professionnelle"),
      tr(
        "Look for transferable skills in Academy lessons.",
        "Cherchez les compétences transférables dans les cours de l’Académie.",
      ),
      tr("Study plan", "Plan d’étude"),
    ],
  ];
}

export function AssistantsPage(props: Props) {
  return (
    <SearchDesk key={props.locale + (props.user?.id ?? "guest")} {...props} />
  );
}

function SearchDesk({ user, onAuth, tr, locale }: Props) {
  const options = modes(tr);
  const [mode, setMode] = useState(options[0][0]);
  const [query, setQuery] = useState("");
  const current = options.find((option) => option[0] === mode)!;
  const client = useQueryClient();
  const key = ["assistant-budget", user?.id];
  const budget = useQuery({
    queryKey: key,
    queryFn: () => api<Budget>("/assistants/"),
    enabled: !!user,
    retry: false,
    staleTime: 0,
  });
  const search = useMutation({
    mutationFn: () =>
      api<SearchResults>("/assistants/", {
        method: "POST",
        body: JSON.stringify({ query, mode, locale }),
      }),
    gcTime: 0,
    onSuccess: (result) =>
      client.setQueryData<Budget>(key, {
        remaining: result.remaining,
        limit: result.limit,
      }),
    onError: () => client.invalidateQueries({ queryKey: key }),
  });
  const exhausted =
    budget.data?.remaining === 0 ||
    (search.error instanceof ApiError && search.error.status === 429);
  const busy = search.isPending;
  const results = search.data;

  return (
    <section className={css.desk}>
      <div className="page-title">
        <span className="eyebrow">
          {tr("UFALME AI · LOCAL PREVIEW", "UFALME IA · APERÇU LOCAL")}
        </span>
        <h1>{tr("Study with sources", "Étudier à partir des sources")}</h1>
        <p>
          {tr(
            "Choose a focus and search by keyword. This preview quotes approved materials. It uses no external model and generates no answers.",
            "Choisissez un domaine et recherchez par mots-clés. Cet aperçu cite les documents approuvés. Il n’utilise aucun modèle externe et ne génère pas de réponses.",
          )}
        </p>
      </div>
      <div
        className={css.modes}
        role="group"
        aria-label={tr("Study focus", "Domaine d’étude")}
      >
        {options.map(([value, name]) => (
          <button
            key={value}
            aria-pressed={mode === value}
            disabled={busy}
            onClick={() => {
              setMode(value);
              search.reset();
            }}
          >
            {mode === value && <Check size={15} />} {name}
          </button>
        ))}
      </div>
      <div className={css.panel}>
        <h2>{current[1]}</h2>
        <p>{current[2]}</p>
        {user ? (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (!busy && !exhausted) search.mutate();
            }}
          >
            <label htmlFor="evidence-query">
              {tr("Keywords", "Mots-clés")}
            </label>
            <div className={css.row}>
              <input
                id="evidence-query"
                autoComplete="off"
                minLength={3}
                maxLength={300}
                value={query}
                required
                disabled={busy}
                placeholder={current[3]}
                onChange={(event) => {
                  setQuery(event.target.value);
                  search.reset();
                }}
              />
              <Button
                type="submit"
                disabled={busy || !!exhausted || query.trim().length < 3}
              >
                <Search size={17} />
                {busy
                  ? tr("Searching…", "Recherche…")
                  : tr("Find passages", "Trouver des passages")}
              </Button>
            </div>
            <div className={css.row}>
              <button
                type="button"
                className={css.example}
                disabled={busy}
                onClick={() => {
                  setQuery(current[3]);
                  search.reset();
                }}
              >
                {tr("Try", "Essayer")} “{current[3]}”
              </button>
              {budget.data && (
                <span>
                  {budget.data.remaining}/{budget.data.limit}{" "}
                  {tr(
                    "searches left today (UTC)",
                    "recherches restantes aujourd’hui (UTC)",
                  )}
                </span>
              )}
            </div>
            {exhausted && (
              <div role="alert">
                {tr(
                  "Search limit reached. The daily allowance resets at 00:00 UTC.",
                  "Limite atteinte. Le quota quotidien se renouvelle à 00 h UTC.",
                )}
              </div>
            )}
            {search.isError && !exhausted && (
              <div role="alert">
                {tr(
                  "Search unavailable. Check your session and try again.",
                  "Recherche indisponible. Vérifiez votre session et réessayez.",
                )}
              </div>
            )}
          </form>
        ) : (
          <Button onClick={onAuth}>
            {tr("Sign in to search", "Se connecter pour rechercher")}
            <ArrowUpRight size={16} />
          </Button>
        )}
      </div>
      <p className={css.privacy}>
        <ShieldCheck size={19} />
        {tr(
          "Search uses accessible lessons and library materials only. The service records daily totals, excludes journal entries and student records, and does not save your query. Keep personal details out of searches.",
          "Seules les leçons et ressources autorisées sont consultées. Le service compte les recherches par jour, exclut les journaux privés et les dossiers scolaires et ne conserve pas votre requête. Évitez les données personnelles.",
        )}
      </p>
      <section aria-live="polite" aria-busy={busy}>
        {results &&
          (results.status === "insufficient_evidence" ? (
            <p className={css.empty}>
              {tr(
                "No matching passage in the reviewed material searched. Try a different keyword or study focus.",
                "Aucun extrait correspondant dans les documents vérifiés parcourus. Essayez un autre mot-clé ou domaine d’étude.",
              )}
            </p>
          ) : (
            <>
              <h2>{tr("Passages to check", "Passages à vérifier")}</h2>
              <p>
                {tr(
                  "Selected by keyword overlap. Read the whole source before drawing conclusions.",
                  "Sélection par mots-clés. Lisez la source entière avant de conclure.",
                )}
              </p>
              {results.sources.map((source, i) => (
                <article key={source.id} className={css.card}>
                  <div className={css.cite}>
                    <BookOpen size={16} /> [{i + 1}]{" "}
                    {source.kind === "lesson"
                      ? source.label +
                        " · " +
                        tr("Lesson", "Leçon") +
                        " " +
                        source.position
                      : tr("Library", "Bibliothèque")}
                  </div>
                  <h3>{source.title}</h3>
                  <blockquote>
                    {source.excerpt}
                    {source.truncated && "…"}
                  </blockquote>
                  {source.alternate_excerpt && (
                    <div
                      className={css.alternate}
                      lang={locale === "fr" ? "en" : "fr"}
                    >
                      <h3>{source.alternate_title}</h3>
                      <blockquote>{source.alternate_excerpt}</blockquote>
                    </div>
                  )}
                  <div className={css.row}>
                    <p>
                      {source.author}
                      {source.license && " · " + source.license}
                    </p>
                    <Link href={source.href}>
                      {source.kind === "lesson"
                        ? tr("Open course", "Ouvrir le cours")
                        : tr("Open library", "Ouvrir la bibliothèque")}
                      <ArrowUpRight size={15} />
                    </Link>
                  </div>
                </article>
              ))}
            </>
          ))}
      </section>
    </section>
  );
}
