import { describe, expect, it } from "vitest";
import { citationRIS, matchesResource, resourceKind } from "./library";

const book = {
  id: "demo",
  title: "Reading history",
  title_fr: "Étudier l’histoire",
  author: "EDEN NEXUS",
  description_fr: "Comparer des sources écrites",
  kind: "worksheet",
  license: "CC BY 4.0",
  body: "Excluded text",
  annotation: "Private draft",
};

describe("library discovery and bibliography", () => {
  it("combines words across languages, author, type and description", () => {
    expect(matchesResource(book, "Etudier  sources history Eden")).toBe(true);
    expect(matchesResource(book, "fiche ecrites")).toBe(true);
    expect(matchesResource(book, "private")).toBe(false);
    expect(resourceKind("worksheet", "fr")).toBe("Fiche d’exercices");
  });
  it("exports only catalogue fields and preserves French accents", () => {
    expect(citationRIS(book, "fr")).toEqual(
      "TY  - GEN\r\nTI  - Étudier l’histoire\r\nAU  - EDEN NEXUS\r\nLA  - fr\r\nDB  - UFALME Group\r\nN1  - CC BY 4.0\r\nER  - \r\n",
    );
  });
  it("keeps metadata on one line and omits missing fields", () => {
    const result = citationRIS(
      { id: "demo", title: "Book\nAU  - Spurious", title_fr: "" },
      "fr",
    );
    expect(result).toContain("\r\nLA  - en");
    expect(result).not.toContain("\r\nAU  - ");
    expect(result).not.toContain("\r\nN1  - ");
  });
});
