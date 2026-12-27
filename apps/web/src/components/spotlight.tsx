"use client";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { ArrowRight, CalendarDays, Mail, MessagesSquare } from "lucide-react";
import { api, type Locale } from "@/lib/api";
import { isPages } from "@/lib/base-path";
import {
  upcoming,
  translate,
  labelOf,
  longDate,
  linkTo,
  countdown,
  type EventDay,
  type Topic,
} from "@/lib/calendar";
import styles from "./participation.module.css";

export type Report = {
  country: string;
  year: number;
  count: number;
  sections: {
    category: Topic;
    count: number;
    excerpts: { id: number; title: string; body: string }[];
  }[];
};

export function useDays(locale: Locale) {
  const [days, setDays] = useState<EventDay[]>([]);
  useEffect(() => {
    const update = () => setDays(upcoming(new Date(), locale));
    update();
    const id = window.setInterval(update, 60_000);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", update);
    };
  }, [locale]);
  return days;
}

export function useReport(code: string, year: number) {
  return useQuery({
    queryKey: ["anniversary-report", code, year],
    queryFn: ({ signal }) =>
      api<Report>("/participation/report/?country=" + code + "&year=" + year, {
        signal,
      }),
    enabled: !!code && !isPages,
    staleTime: 60000,
    retry: false,
  });
}

function Feature({ day, locale }: { day: EventDay; locale: Locale }) {
  const t = translate(locale);
  const { data } = useReport(day.code, day.occurrence);
  return (
    <article className={styles.feature}>
      <div className={styles.counter}>
        <span>{labelOf(day, locale)}</span>
        <strong>{countdown(day.days, locale)}</strong>
        <time>{longDate(day, locale, day.occurrence)}</time>
      </div>
      <div>
        <h3>{day[locale]}</h3>
        {data?.count ? (
          <p>
            {t("Community report", "Rapport du forum")} · {data.count}{" "}
            {t("contribution(s)", "contribution(s)")}
            <br />
            {data.sections[0]?.excerpts[0]?.title}
          </p>
        ) : (
          <p className={styles.teaser}>
            {locale === "fr" ? day.noteFr : day.noteEn}
          </p>
        )}
        <Link
          href={linkTo("calendar", day, day.occurrence)}
          className={styles.link}
        >
          {t("Read more", "Lire la suite")} <ArrowRight size={15} aria-hidden />
        </Link>
      </div>
    </article>
  );
}

export function AnniversarySpotlight({ locale, guest }: { locale: Locale; guest: boolean }) {
  const days = useDays(locale);
  const t = translate(locale);
  const next = days.filter((d) => d.days === days[0].days);
  const head = next[0];
  return (
    <section aria-labelledby="african-calendar" className={styles.spotlight}>
      <div className={styles.group}>
        <div className={styles.row}>
          <h2 id="african-calendar" className={styles.kicker}>
            <CalendarDays size={17} aria-hidden />
            {t("African anniversaries", "Indépendances africaines")}
          </h2>
          <Link href="/calendar" className={styles.link}>
            {t("Full calendar", "Tout le calendrier")}{" "}
            <ArrowRight size={16} aria-hidden />
          </Link>
        </div>
        {head ? (
          next.map((day) => <Feature key={day.code} {...{ day, locale }} />)
        ) : (
          <div className={styles.loading} aria-busy="true" />
        )}
      </div>
      <aside className={styles.invite}>
        <h2 className={styles.kicker}>
          <MessagesSquare size={17} aria-hidden />
          Forum
        </h2>
        <p>
          {t(
            "What has changed since independence? Share a memory, a lesson or an event.",
            "Depuis l’indépendance, qu’est-ce qui a changé ? Partagez un souvenir, une leçon ou une activité.",
          )}
          {guest && t(" Create an account first to participate.", " Créez d’abord un compte pour participer.")}
        </p>
        <div className={styles.row}>
          <Link
            href={head ? linkTo("forum", head, head.occurrence) : "/forum"}
            className={styles.link}
          >
            {t("Visit the forum", "Voir le forum")}{" "}
            <ArrowRight size={15} aria-hidden />
          </Link>
          <Link href="/forum/#subscriptions" className={styles.link}>
            <Mail size={16} aria-hidden />
            {t("Newsletter", "Lettre d’information")}
          </Link>
        </div>
      </aside>
    </section>
  );
}
