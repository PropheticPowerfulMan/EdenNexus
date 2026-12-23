import { describe, it, expect } from "vitest";
import { countries, upcoming, calendarFile, countdown } from "./calendar";
import { associations } from "./diaspora";

describe("African anniversary calendar", () => {
  it("covers each member exactly once with public sources and bilingual notes", () => {
    expect(new Set(countries.map((c) => c.code)).size).toBe(55);
    expect(countries).toHaveLength(55);
    expect(Object.keys(associations).sort()).toEqual(
      countries.map((c) => c.code).sort(),
    );
    for (const c of countries) {
      expect(new URL(c.source).protocol).toBe("https:");
      expect(new URL(associations[c.code].url).protocol).toBe("https:");
      expect(c.noteFr.length * c.noteEn.length).toBeGreaterThan(0);
      expect(new Date(Date.UTC(2025, c.month - 1, c.day)).getUTCDate()).toBe(
        c.day,
      );
    }
  });
  it("uses the reference city through local midnight, independent of the viewer", () => {
    const cd = (iso: string) =>
      upcoming(new Date(iso), "fr").find((c) => c.code === "CD")!;
    expect(cd("2026-06-29T22:59:00Z").days).toBe(1);
    expect(cd("2026-06-29T23:00:00Z").days).toBe(0);
    expect(cd("2026-06-30T22:59:59Z").days).toBe(0);
    expect(cd("2026-06-30T23:00:00Z").occurrence).toBe(2027);
    expect(countdown(0, "fr")).toBe("Jour J");
    expect(countdown(7, "fr")).toBe("J − 7");
  });
  it("keeps simultaneous anniversaries across leap years and New Year", () => {
    const same = (iso: string) =>
      upcoming(new Date(iso + "T12:00:00Z"), "en")
        .filter((c) => !c.days)
        .map((c) => c.code)
        .sort();
    expect(same("2028-07-01")).toEqual(["BI", "RW", "SO"]);
    expect(same("2027-01-01")).toEqual(["CM", "SD"]);
    expect(same("2026-04-27")).toEqual(["SL", "TG", "ZA"]);
  });
  it("creates importable recurring iCalendar events with UTF-8 line folding", () => {
    const now = new Date("2026-05-02T00:00Z");
    const file = calendarFile(upcoming(now, "fr"), "fr", now);
    expect(file.match(/BEGIN:VEVENT/g)).toHaveLength(55);
    expect(file.match(/RRULE:FREQ=YEARLY/g)).toHaveLength(55);
    expect(file.match(/TRIGGER:-P7D/g)).toHaveLength(55);
    expect(file).toContain("DTSTART;VALUE=DATE:20260630");
    expect(
      file
        .split("\r\n")
        .every((row) => new TextEncoder().encode(row).length <= 75),
    ).toBe(true);
  });
});
