import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { scope } from "./target.mjs";

// Both the interface and the illustrated guides must match this contract.
const destinations = [
  ["", "Home", "Accueil"],
  ["about", "About Us", "À propos"],
  ["education", "Education", "Éducation"],
  ["publishing", "Publishing", "Éditions"],
  ["media", "Media", "Médias"],
  ["projects", "Projects", "Projets"],
  ["contact", "Contact", "Contact"],
  ["forum", "Forum", "Forum"],
];

const homeHeading = {
  en: "Where Faith, Knowledge, and Creativity Meet",
  fr: "Là où se rencontrent foi, savoir et créativité",
};

function menu(lang, prefix = scope) {
  return destinations.map(([slug, en, fr]) => ({
    slug,
    label: lang === "fr" ? fr : en,
    path: prefix + slug,
  }));
}

const normalize = (path) => path.replace(/\/$/, "");

export function verifyPublicGuide(guide, lang) {
  assert.equal(guide.edition, "public");
  assert.ok(Number.isSafeInteger(guide.bytes) && guide.bytes > 0);
  assert.equal(guide.pages.length, 18);
  const titles = lang === "fr"
    ? ["Manuel d’utilisation", "Sommaire", "Les huit rubriques du menu", "Installer l’application", "Réduire le menu"]
    : ["User manual", "Contents", "The eight menu sections", "Install the app", "Collapse the menu"];
  assert.deepEqual(guide.pages.slice(0, titles.length).map((page) => page.title), titles);
  assert.match(guide.pages[0].text, /UFALME Group/i);
  assert.equal(guide.pages.at(-1).title, lang === "fr" ? "Choisir ses courriels" : "Choose your emails");
  for (const { title, text } of guide.pages) {
    assert.ok(title.trim() && text.trim());
    assert.doesNotMatch(title + "\n" + text, /EDEN NEXUS|Founder and Concept Designer|Fondateur et concepteur|superadmin|\/admin\//i);
  }
  // The guide records the exact URLs on which its 4K images were captured.
  const captured = guide.navigation[0].path;
  assert.ok(["/", "/EdenNexus", "/EdenNexus/"].includes(captured));
  const expected = menu(lang, captured === "/" ? "/" : "/EdenNexus/");
  assert.equal(guide.navigation.length, expected.length);
  let offset = 0;
  for (const [index, { label, path }] of expected.entries()) {
    const entry = guide.navigation[index];
    assert.equal(entry.label, label);
    assert.equal(normalize(entry.path), normalize(path), label);
    const position = guide.pages[2].text.indexOf(label, offset);
    assert.ok(position >= offset, "Check the public menu on page 3: " + label);
    offset = position + label.length;
  }
}

export async function verifyPublicLinks(links, lang, wait) {
  const expected = menu(lang);
  await wait(links).toHaveCount(expected.length);
  for (const [index, { label, path }] of expected.entries()) {
    const link = links.nth(index);
    await wait(link).toHaveAccessibleName(label);
    const target = await link.evaluate((a) => {
      const url = new URL(a.href);
      return url.origin === location.origin ? url.pathname : null;
    });
    assert.equal(target && normalize(target), normalize(path), label);
  }
}

export async function verifyPublicNavigation(page, wait) {
  const viewport = page.viewportSize();
  const root = page.locator("html");
  const sidebar = page.locator("#eden-sidebar");
  const active = sidebar.locator('nav a[aria-current="page"]');
  const toggle = page.locator('[data-eden-setting="sidebar"]');
  const opener = page.locator(".mobile-menu");
  const language = page.locator(".language-button");
  const title = page.locator("main h1");
  const main = page.locator("main");

  for (const lang of ["en", "fr"]) {
    if (lang === "fr") await language.click();
    await wait(root).toHaveAttribute("lang", lang);
    await wait(title).toHaveText(homeHeading[lang]);
    const welcome =
      lang === "en"
        ? [
            "Welcome to UFALME Group",
            "Advancing Knowledge - Upholding Truth - Transforming Generations.",
            "The fear of the LORD is the beginning of knowledge.",
            "Proverbs 1:7 (KJV)",
            "serve God and humanity",
            "Grounded in a biblical worldview",
            "equip present and future generations",
          ]
        : [
            "Bienvenue chez UFALME Group",
            "Faire progresser le savoir - Défendre la vérité - Transformer les générations.",
            "La crainte de l’Éternel est le commencement de la connaissance.",
            "Proverbes 1:7 (d’après la KJV)",
            "servir Dieu et l’humanité",
            "vision biblique du monde",
            "générations présentes et futures",
          ];
    for (const text of welcome) await wait(main).toContainText(text);
    await verifyPublicLinks(sidebar.locator("nav a"), lang, wait);
    const [home, ...sections] = menu(lang);
    for (const mode of ["expanded", "compact", "mobile"]) {
      const mobile = mode === "mobile";
      if (mobile) await page.setViewportSize({ width: 390, height: 844 });
      if (mode === "compact") await toggle.click();
      // End at Home for the next pass. Each click has to change the page.
      for (const { label, path, slug } of [...sections, home]) {
        if (mobile) {
          await opener.click();
          await wait(opener).toHaveAttribute("aria-expanded", "true");
          await wait(sidebar).toHaveClass(/\bis-open\b/);
        } else if (mode === "compact") {
          await wait(sidebar).toHaveCSS("width", "76px");
        } else {
          await wait(sidebar).not.toHaveCSS("width", "76px");
        }
        const link = sidebar
          .locator("nav")
          .getByRole("link", { name: label, exact: true });
        await link.click();
        await wait(page).toHaveURL(
          (url) => normalize(url.pathname) === normalize(path),
        );
        await wait(root).toHaveAttribute("lang", lang);
        await wait(active).toHaveCount(1);
        await wait(active).toHaveAttribute("aria-label", label);
        await wait(title).toHaveText(slug ? label : homeHeading[lang]);
        await wait(title).toBeVisible();
        if (slug === "projects" && mode === "expanded") {
          const brief = main.locator("article").first();
          await brief.locator("summary").click();
          await brief.getByRole("checkbox").first().check();
          const [file] = await Promise.all([
            page.waitForEvent("download"),
            brief.getByRole("button", {
              name: lang === "en" ? "Download brief" : "Télécharger la fiche",
            }).click(),
          ]);
          const text = await readFile(await file.path(), "utf8");
          assert.equal(file.suggestedFilename(), "ufalme-reading-circle-" + lang + ".txt");
          assert.ok(text.includes("[x] ") && text.includes("[ ] "));
          assert.ok(text.includes(new URL(scope, page.url()).href));
        }
        if (mobile) {
          await wait(opener).toHaveAttribute("aria-expanded", "false");
          await wait(sidebar).not.toHaveClass(/\bis-open\b/);
          await wait(page.locator(".sidebar-scrim")).toHaveCount(0);
        }
      }
      if (mobile) await page.setViewportSize(viewport);
      if (mode === "compact") {
        await toggle.click();
        await wait(sidebar).not.toHaveCSS("width", "76px");
      }
      console.log("Eight public destinations verified", lang, mode);
    }
    await verifyStandaloneRoutes(page, lang, wait);
  }
  await language.click();
  await wait(root).toHaveAttribute("lang", "en");
  await wait(active).toHaveAttribute("aria-label", "Home");
}

// Older bookmarks and the manual remain directly addressable outside the main menu.
async function verifyStandaloneRoutes(page, lang, wait) {
  const headings = {
    teachers: [
      "Materials for your classroom",
      "Des ressources pour votre classe",
    ],
    library: [
      "Good knowledge deserves to be shared.",
      "Le savoir mérite d’être partagé.",
    ],
    listen: ["Listen and reflect", "Écouter et réfléchir"],
    heritage: ["Our past is a beginning.", "Notre passé est un commencement."],
    manual: ["User manual", "Manuel d’utilisation"],
  };
  const current = page.url();
  for (const [slug, labels] of Object.entries(headings)) {
    const path = scope + slug;
    const response = await page.goto(new URL(path + "/", current).href, {
      waitUntil: "domcontentloaded",
    });
    assert.equal(response?.status(), 200, path);
    assert.equal(normalize(new URL(page.url()).pathname), path);
    await wait(page.locator("html")).toHaveAttribute("lang", lang);
    await wait(page.locator("main h1")).toHaveText(
      labels[Number(lang === "fr")],
    );
    await wait(page.locator("main h1")).toBeVisible();
  }
  await page.goto(current, { waitUntil: "domcontentloaded" });
  await wait(page.locator("html")).toHaveAttribute("lang", lang);
  await wait(
    page.getByRole("link", {
      name: lang === "en" ? "Learning how to learn" : "Apprendre à apprendre",
      exact: true,
    }),
  ).toBeVisible();
}
