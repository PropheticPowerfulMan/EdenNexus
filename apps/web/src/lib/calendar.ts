import countries from "./anniversaries.json";
import type { Locale } from "./api";

export type Country = (typeof countries)[number];
export type EventDay = Country & {
  days: number;
  occurrence: number;
  localYear: number;
};
export { countries };
export const translate = (locale: Locale) => (en: string, fr: string) =>
  locale === "fr" ? fr : en;

const clocks = new Map<string, Intl.DateTimeFormat>();

// Project both *civil* dates onto UTC before subtraction. Hours, daylight saving
// and the reader's own time zone must never shift the anniversary.
export function upcoming(now: Date, locale: Locale): EventDay[] {
  return countries
    .map((country) => {
      if (!clocks.has(country.zone)) {
        clocks.set(
          country.zone,
          new Intl.DateTimeFormat("en-US", {
            timeZone: country.zone,
            year: "numeric",
            month: "numeric",
            day: "numeric",
          }),
        );
      }
      const [month, day, localYear] = clocks
        .get(country.zone)!
        .format(now)
        .split("/")
        .map(Number);
      const today = Date.UTC(localYear, month - 1, day);
      const date = (y: number) => Date.UTC(y, country.month - 1, country.day);
      const occurrence = localYear + Number(date(localYear) < today);
      return {
        ...country,
        localYear,
        occurrence,
        days: (date(occurrence) - today) / 86400000,
      };
    })
    .sort(
      (a, b) => a.days - b.days || a[locale].localeCompare(b[locale], locale),
    );
}

export function labelOf(country: Country, locale: Locale) {
  const t = translate(locale);
  const kinds: Record<string, string> = {
    independence: t("Independence", "Indépendance"),
    national: t("National day", "Fête nationale"),
    proclamation: t("Proclamation", "Proclamation"),
    union: t("Union", "Union"),
    liberation: t("Liberation", "Libération"),
    sovereignty: t("Sovereignty", "Souveraineté"),
    republic: t("Republic", "République"),
  };
  return kinds[country.kind] ?? t("Commemoration", "Commémoration");
}

export function longDate(c: Country, locale: Locale, year?: number) {
  return new Date(
    Date.UTC(year ?? 2000, c.month - 1, c.day),
  ).toLocaleDateString(locale === "fr" ? "fr-FR" : "en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "long",
    year: year ? "numeric" : undefined,
  });
}

export function countdown(days: number, locale: Locale) {
  const t = translate(locale);
  return days === 0 ? t("Today", "Jour J") : t("D − ", "J − ") + days;
}

export function linkTo(
  page: "calendar" | "forum",
  country: Country,
  year: number,
) {
  return "/" + page + "/?country=" + country.code + "&year=" + year;
}

export function calendarFile(days: EventDay[], locale: Locale, now: Date) {
  // All-day recurring events, with a stable UID per observance. Fold at
  // UTF-8 byte boundaries to keep non-ASCII country names intact in iCalendar.
  const stamp = now.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
  const fold = (s: string) => {
    let line = "",
      size = 0;
    for (const char of s) {
      const bytes = new TextEncoder().encode(char).length;
      if (size + bytes > 75) {
        line += "\r\n ";
        size = 1;
      }
      line += char;
      size += bytes;
    }
    return line;
  };
  const escape = (s: string) =>
    s
      .replaceAll("\\", "\\\\")
      .replaceAll(",", "\\,")
      .replaceAll(";", "\\;")
      .replace(/\r?\n/g, "\\n");
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//UFALME Group//Anniversaries//EN",
    "CALSCALE:GREGORIAN",
    ...days.flatMap((c) => [
      "BEGIN:VEVENT",
      "UID:ufalme-africa-" + c.code + "@ufalme.invalid",
      "DTSTAMP:" + stamp,
      "DTSTART;VALUE=DATE:" +
        new Date(Date.UTC(c.occurrence, c.month - 1, c.day))
          .toISOString()
          .slice(0, 10)
          .replaceAll("-", ""),
      "RRULE:FREQ=YEARLY",
      "SUMMARY:" + escape(c[locale] + " · " + labelOf(c, locale)),
      "DESCRIPTION:" + escape(locale === "fr" ? c.noteFr : c.noteEn),
      "URL:" + c.source,
      "BEGIN:VALARM",
      "TRIGGER:-P7D",
      "ACTION:DISPLAY",
      "DESCRIPTION:" + escape(c[locale]),
      "END:VALARM",
      "END:VEVENT",
    ]),
    "END:VCALENDAR",
    "",
  ]
    .map(fold)
    .join("\r\n");
}

export const topics = [
  "progress",
  "mistakes",
  "outlook",
  "heritage",
  "education",
  "activities",
  "other",
] as const;
export type Topic = (typeof topics)[number];
export function questions(locale: Locale): Record<Topic, [string, string]> {
  const t = translate(locale);
  return {
    progress: [
      t("Progress", "Bilan"),
      t(
        "What has improved in daily life since independence? Describe one change in your town and give a dated source.",
        "Qu’est-ce qui a changé dans la vie quotidienne depuis l’indépendance ? Donnez un exemple dans votre ville et une source datée.",
      ),
    ],
    mistakes: [
      t("Lessons learned", "Erreurs et leçons"),
      t(
        "Which public decision deserves another look? What could have been done differently?",
        "Quelle décision publique mériterait d’être réexaminée ? Qu’aurait-on pu faire différemment ?",
      ),
    ],
    outlook: [
      t("Outlook", "Perspectives"),
      t(
        "What could residents and the diaspora achieve together before the next anniversary? How would you measure it?",
        "Que pourraient accomplir les habitants et la diaspora avant le prochain anniversaire ? Comment mesurer le résultat ?",
      ),
    ],
    heritage: [
      t("Living memory", "Mémoire vivante"),
      t(
        "Compare a family story you have permission to share with an archive. Where do the two accounts differ?",
        "Comparez un récit familial que vous avez l’autorisation de partager avec une archive. Où les deux récits divergent-ils ?",
      ),
    ],
    education: [
      t("Education and faith", "Éducation et foi"),
      t(
        "How could your school or church bring generations together to discuss truth, justice and reconciliation?",
        "Comment votre école ou votre Église pourrait-elle réunir plusieurs générations autour de la vérité, de la justice et de la réconciliation ?",
      ),
    ],
    activities: [
      t("Activities", "Activités"),
      t(
        "Introduce your association, town and public event. Include the date, local time, purpose, accessibility and official website. Year-round projects are welcome.",
        "Présentez votre association, la ville et l’activité publique. Précisez la date, l’heure locale, l’objectif, l’accessibilité et le site officiel. Les initiatives de toute l’année sont bienvenues.",
      ),
    ],
    other: [
      t("Open discussion", "Discussion libre"),
      t(
        "What would you like to ask someone who grew up in another generation or country?",
        "Quelle question poseriez-vous à une personne qui a grandi à une autre époque ou dans un autre pays ?",
      ),
    ],
  };
}
