import { localize, type Locale, type Resource } from "./api";

export function resourceKind(kind: string | undefined, locale: Locale) {
  const labels: Record<string, [string, string]> = {
    "lesson-plan": ["Lesson plan", "Plan de cours"],
    reading: ["Reading", "Lecture"],
    worksheet: ["Worksheet", "Fiche d’exercices"],
  };
  const label = kind && Object.hasOwn(labels, kind) ? labels[kind] : null;
  return label
    ? label[locale === "fr" ? 1 : 0]
    : kind || (locale === "fr" ? "Ressource" : "Resource");
}

function normalize(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[’']/g, " ");
}

export function matchesResource(book: Resource, search: string) {
  const haystack = normalize(
    [
      book.title,
      book.title_fr,
      book.author,
      book.description,
      book.description_fr,
      book.summary,
      book.summary_fr,
      book.license,
      resourceKind(book.kind, "fr"),
      resourceKind(book.kind, "en"),
    ].join(" "),
  );
  return normalize(search)
    .trim()
    .split(/\s+/)
    .every((word) => haystack.includes(word));
}

// The bibliographic record contains only attributed catalogue metadata.
// Never include the body, personal fields, session URLs or invented dates.
export function citationRIS(book: Resource, locale: Locale) {
  const label = localize(book, locale);
  const fields = [
    ["TY", "GEN"],
    ["TI", label],
    ["AU", book.author],
    ["LA", locale === "fr" && book.title_fr ? "fr" : "en"],
    ["DB", "UFALME Group"],
    ["N1", book.license],
  ];
  return (
    fields
      .filter(([, value]) => value?.trim())
      .map(([key, value]) => key + "  - " + value!.replace(/\s+/g, " ").trim())
      .join("\r\n") + "\r\nER  - \r\n"
  );
}
