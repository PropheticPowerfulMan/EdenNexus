import assert from "node:assert/strict";

// The chapter on page 3 documents the links. Check the actual destination
// headings separately so a correct URL with the wrong page also fails.
const headings = {
  "": [
    "A place to learn. A purpose to grow.",
    "Un lieu pour apprendre. Un but pour grandir.",
  ],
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
  about: [
    "Knowledge with purpose. Growth with roots.",
    "Un savoir qui a du sens. Une croissance enracinée.",
  ],
};

export async function verifyPublicNavigation(page, guides, wait) {
  const viewport = page.viewportSize();
  const root = page.locator("html");
  const sidebar = page.locator("#eden-sidebar");
  const active = sidebar.locator('nav a[aria-current="page"]');
  const toggle = page.locator('[data-eden-setting="sidebar"]');
  const opener = page.locator(".mobile-menu");
  const language = page.locator(".language-button");
  const normalize = (path) => path.replace(/\/$/, "");

  for (const lang of ["en", "fr"]) {
    if (lang === "fr") await language.click();
    await wait(root).toHaveAttribute("lang", lang);
    const [home, ...sections] = guides[lang].navigation;
    for (const mode of ["expanded", "compact", "mobile"]) {
      const mobile = mode === "mobile";
      if (mobile) await page.setViewportSize({ width: 390, height: 844 });
      if (mode === "compact") await toggle.click();
      // Each click changes the route. End at Discover for the next pass.
      for (const { label, path } of [...sections, home]) {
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
        const route = path
          .slice(home.path.length)
          .replace(/^\//, "")
          .replace(/\/$/, "");
        assert.ok(
          Object.hasOwn(headings, route),
          "Missing destination check for " + path,
        );
        const title = page.locator("main h1");
        await wait(title).toHaveText(headings[route][Number(lang === "fr")]);
        await wait(title).toBeVisible();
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
      console.log("Seven public destinations verified", lang, mode);
    }
  }
  await language.click();
  await wait(root).toHaveAttribute("lang", "en");
  await wait(active).toHaveAttribute(
    "aria-label",
    guides.en.navigation[0].label,
  );
}
