"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowUpRight, Download, MessagesSquare } from "lucide-react";
import { isPages } from "@/lib/base-path";
import type { Locale } from "@/lib/api";
import { associations } from "@/lib/diaspora";
import {
  calendarFile,
  countries,
  countdown,
  labelOf,
  linkTo,
  longDate,
  questions,
  translate,
  type EventDay,
} from "@/lib/calendar";
import { useDays, useReport } from "./spotlight";
import { Button } from "./ui/button";
import s from "./participation.module.css";

export function useSelection(locale: Locale) {
  const days = useDays(locale);
  const [selection, setSelection] = useState<URLSearchParams>();
  useEffect(() => {
    const update = () =>
      setSelection(new URLSearchParams(window.location.search));
    update();
    window.addEventListener("popstate", update);
    return () => window.removeEventListener("popstate", update);
  }, []);
  const day =
    selection &&
    (days.find((d) => d.code === selection.get("country")) ?? days[0]);
  const requested = Number(selection?.get("year"));
  const year =
    day &&
    Number.isInteger(requested) &&
    requested >= Math.max(1800, day.year) &&
    requested <= day.localYear + 1
      ? requested
      : (day?.occurrence ?? 0);
  function choose(d: EventDay, y = d.occurrence, category?: string) {
    const p = new URLSearchParams({ country: d.code, year: String(y) });
    if (category) p.set("category", category);
    window.history.replaceState(null, "", "?" + p);
    setSelection(p);
  }
  return { days, day, year, choose, category: selection?.get("category") };
}

export function EventsExport({
  days,
  locale,
}: {
  days: EventDay[];
  locale: Locale;
}) {
  const t = translate(locale);
  return (
    <Button
      variant="outline"
      onClick={() => {
        const file = new Blob([calendarFile(days, locale, new Date())], {
          type: "text/calendar;charset=utf-8",
        });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(file);
        a.download =
          "UFALME-" + (days.length === 1 ? days[0].code : "Africa") + ".ics";
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      }}
    >
      <Download size={16} aria-hidden />
      {days.length === 1
        ? t("Add annual reminder", "Ajouter un rappel annuel")
        : t("Download calendar", "Télécharger le calendrier")}
    </Button>
  );
}

export function Diaspora({ day, locale }: { day: EventDay; locale: Locale }) {
  const t = translate(locale),
    org = associations[day.code];
  if (!org) return null;
  return (
    <aside className={s.diaspora}>
      <h3>{t("Meet the diaspora", "À la rencontre de la diaspora")}</h3>
      <a
        className={s.link}
        target="_blank"
        rel="noopener noreferrer"
        href={org.url}
      >
        {org.name} · {org.location} <ArrowUpRight size={17} aria-hidden />
      </a>
      {day.code === "CD" && (
        <p>
          {t(
            "In Ottawa, a flag raising and a public debate marked 30 June 2025.",
            "À Ottawa, une levée de drapeau et une conférence-débat ont marqué le 30 juin 2025.",
          )}
        </p>
      )}
      {day.code === "GH" && (
        <p>
          {t(
            "In March 2026, the association joined Ghana’s independence celebrations in London.",
            "En mars 2026, l’association a participé à la célébration de l’indépendance du Ghana à Londres.",
          )}
        </p>
      )}
      <small>
        {t(
          "Public reference only. Check with the association before attending an event. No partnership is implied.",
          "Référence publique sans partenariat présumé. Vérifiez la programmation auprès de l’association.",
        )}
      </small>
    </aside>
  );
}

function ReportPanel({
  day,
  year,
  locale,
}: {
  day: EventDay;
  year: number;
  locale: Locale;
}) {
  const t = translate(locale),
    q = questions(locale),
    report = useReport(day.code, year);
  return (
    <section className={s.stack}>
      <h3>
        {t("Community report", "Rapport du forum")} · {year}
      </h3>
      {isPages ? (
        <p>
          {t(
            "This public preview includes the historical record. Moderated community reports are available on the connected site.",
            "Le prototype présente la fiche historique. Les rapports issus des contributions modérées sont disponibles sur le site connecté.",
          )}
        </p>
      ) : report.isError ? (
        <Button variant="outline" onClick={() => report.refetch()}>
          {t("Retry loading report", "Réessayer de charger le rapport")}
        </Button>
      ) : !report.data ? (
        <p role="status">{t("Loading report…", "Chargement du rapport…")}</p>
      ) : !report.data.count ? (
        <p>
          {t(
            "No approved contributions yet. Help document this anniversary.",
            "Aucune contribution validée pour le moment. Aidez-nous à documenter cet anniversaire.",
          )}
        </p>
      ) : (
        <>
          <p>
            {report.data.count}{" "}
            {t(
              "approved contribution(s). The latest three per topic are shown below. These are personal perspectives, not verified historical findings.",
              "contribution(s) validée(s). Les trois plus récentes par thème figurent ici. Ces témoignages expriment des points de vue personnels et nécessitent une vérification historique.",
            )}
          </p>
          {report.data.sections.map(({ category, count, excerpts }) => (
            <details key={category} open className={s.entry}>
              <summary>
                {q[category][0]} · {count}
              </summary>
              {excerpts.map((post) => (
                <div className={s.quotation} key={post.id}>
                  <strong>{post.title}</strong>
                  <p>{post.body}</p>
                </div>
              ))}
              <Link
                className={s.link}
                href={linkTo("forum", day, year) + "&category=" + category}
              >
                {t(
                  "See all discussions and replies",
                  "Voir les discussions et réponses",
                )}{" "}
                →
              </Link>
            </details>
          ))}
        </>
      )}
      <div className={s.row}>
        <Link
          className="button button-primary"
          href={linkTo("forum", day, year)}
        >
          <MessagesSquare size={17} aria-hidden />
          {t("Discuss in the forum", "Participer au forum")}
        </Link>
        <Link
          className={s.link}
          href={linkTo("forum", day, year) + "&category=activities"}
        >
          {t("Community activities", "Activités associatives")} →
        </Link>
      </div>
    </section>
  );
}

export function YearSelector({
  day,
  year,
  locale,
  change,
}: {
  day: EventDay;
  year: number;
  locale: Locale;
  change: (y: number) => void;
}) {
  const t = translate(locale);
  return (
    <label>
      {t("Report year", "Année du rapport")}
      <select value={year} onChange={(e) => change(Number(e.target.value))}>
        {Array.from(
          { length: day.localYear + 2 - Math.max(1800, day.year) },
          (_, i) => day.localYear + 1 - i,
        ).map((y) => (
          <option key={y}>{y}</option>
        ))}
      </select>
    </label>
  );
}

export function CalendarPage({ locale }: { locale: Locale }) {
  const { days, day, year, choose } = useSelection(locale);
  const [month, setMonth] = useState(0);
  const [filter, setFilter] = useState("");
  const t = translate(locale);
  const fold = (text: string) =>
    text
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .toLowerCase();
  const filtered = days.filter(
    (d) =>
      (!month || d.month === month) &&
      fold([d.fr, d.en, d.code].join(" ")).includes(fold(filter.trim())),
  );
  return (
    <>
      <header className="page-title">
        <span className="eyebrow">
          UFALME Group · {countries.length} {t("records", "fiches")}
        </span>
        <h1>
          {t(
            "Africa’s independence calendar",
            "Calendrier des indépendances africaines",
          )}
        </h1>
        <p>
          {t(
            "Independence days and other national milestones. Each countdown follows the local date in the reference city.",
            "Indépendances et autres repères nationaux. Chaque décompte suit la date locale de la ville de référence.",
          )}
        </p>
      </header>
      {day && (
        <div className={s.stack}>
          <section id="record" tabIndex={-1} className={s.panel}>
            <div className={s.row}>
              <div>
                <span className={s.kicker}>
                  {labelOf(day, locale)} · {longDate(day, locale, day.year)}
                </span>
                <h2>{day[locale]}</h2>
              </div>
              <strong className={s.pill}>
                {countdown(day.days, locale)} ·{" "}
                {longDate(day, locale, day.occurrence)}
              </strong>
            </div>
            <p>{locale === "fr" ? day.noteFr : day.noteEn}</p>
            <div className={s.row}>
              <a
                className={s.link}
                href={day.source}
                target="_blank"
                rel="noopener noreferrer"
              >
                {t("Historical source", "Source historique")}
                <ArrowUpRight size={16} aria-hidden />
              </a>
              <small>{day.zone.replaceAll("_", " ")}</small>
              <EventsExport days={[day]} locale={locale} />
            </div>
            <Diaspora {...{ day, locale }} />
            <YearSelector
              {...{ day, year, locale }}
              change={(y) => choose(day, y)}
            />
            <ReportPanel {...{ day, year, locale }} />
          </section>
          <section className={s.panel}>
            <div className={s.row}>
              <h2>{t("All countries", "Tous les pays")}</h2>
              <EventsExport {...{ days, locale }} />
            </div>
            <div className={s.fields}>
              <label>
                {t("Search countries", "Rechercher un pays")}
                <input
                  type="search"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                />
              </label>
              <label>
                {t("Month", "Mois")}
                <select
                  value={month}
                  onChange={(e) => setMonth(Number(e.target.value))}
                >
                  <option value={0}>{t("All months", "Tous les mois")}</option>
                  {Array.from({ length: 12 }, (_, i) => (
                    <option key={i} value={i + 1}>
                      {new Date(2025, i, 1).toLocaleString(locale, {
                        month: "long",
                      })}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <p role="status">
              {filtered.length} / {days.length} ·{" "}
              {t("By next occurrence", "Par ordre de proximité")}
            </p>
            <div className={s.grid}>
              {filtered.map((d) => (
                <button
                  type="button"
                  key={d.code}
                  aria-pressed={day.code === d.code}
                  onClick={() => {
                    choose(d);
                    document
                      .getElementById("record")
                      ?.focus({ preventScroll: true });
                    document.getElementById("record")?.scrollIntoView();
                  }}
                >
                  <span>
                    <strong>{d[locale]}</strong>
                    <small>
                      {longDate(d, locale)} · {labelOf(d, locale)}
                    </small>
                  </span>
                  <b>{countdown(d.days, locale)}</b>
                </button>
              ))}
            </div>
          </section>
        </div>
      )}
    </>
  );
}
