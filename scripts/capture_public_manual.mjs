// Capture the actual published application in clean Chromium contexts.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium, expect } from "@playwright/test";
import { join } from "node:path";

import { site, scope as pagesScope } from "../tests/pages/target.mjs";
const live = process.env.UFALME_CAPTURE_LIVE === "1";
const scope = live ? "/" : pagesScope;
const preview = process.env.EDEN_PUBLIC_PREVIEW;
if (preview && (!/^http:\/\/(localhost|127\.0\.0\.1):\d+\//.test(preview) ||
    new URL(preview).pathname !== scope))
  throw Error("Use a loopback static server with the configured Pages scope");
const base = live ? "https://ufalmegroup.com/" : preview || site;
const dir = live ? "docs/screenshots/site-manual" : "docs/screenshots/public-manual";
const browser = await chromium.launch({
  executablePath:
    process.env.EDEN_CHROMIUM_PATH ||
    [
      "C:/Program Files/Google/Chrome/Application/chrome.exe",
      "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    ].find(existsSync),
  args: ["--disk-cache-size=4194304"],
});
await mkdir(dir, { recursive: true });
const wait = expect.configure({ timeout: 90000 });
const routes = [
  "",
  "about",
  "education",
  "publishing",
  "media",
  "projects",
  "contact",
  "forum",
];
const viewport = { width: 1536, height: 864 };
async function illustrate(lang) {
  const context = await browser.newContext({
    reducedMotion: "reduce",
    viewport,
    deviceScaleFactor: 2.5,
    locale: lang === "fr" ? "fr-FR" : "en-GB",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(90000);
  await page.addInitScript((l) => localStorage.setItem("eden-locale", l), lang);
  const release = await (
    await context.request.get(base + "app-version.json", { timeout: 90000 })
  ).json();
  assert.equal(release.scope, scope);
  const fr = lang === "fr";
  const menu = page.locator("#eden-sidebar nav:first-of-type a");
  const log = [];
  async function open(path, selector = "main h1") {
    const response = await page.goto(base + path, {
      waitUntil: "domcontentloaded",
      timeout: 120000,
    });
    assert.ok(response.ok());
    await wait(page.locator("html")).toHaveAttribute("lang", lang);
    await wait(menu).toHaveCount(8);
    await page.locator(selector).first().waitFor();
  }
  async function capture(key) {
    const nav = await menu.evaluateAll((links) =>
      links.map((link) => ({
        label: link.getAttribute("aria-label"),
        path: new URL(link.href).pathname,
      })),
    );
    assert.deepEqual(
      nav.map((link) => link.path.replace(/\/$/, "")),
      routes.map((r) => (scope + r).replace(/\/$/, "")),
    );
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all(
        Array.from(document.images)
          .filter((i) => i.loading !== "lazy")
          .map((i) => i.decode()),
      );
    });
    await wait(page.locator("main [aria-busy=true]")).toHaveCount(0);
    await wait(page.locator("main [role=alert]")).toHaveCount(0);
    await wait(page.getByRole("dialog")).toHaveCount(["install","register","recover"].includes(key) ? 1 : 0);
    await page.mouse.move(0, 0);
    const file = lang + "-" + key + ".jpg";
    const jpg = await page.screenshot({
      path: join(dir, file),
      type: "jpeg",
      quality: 94,
      animations: "disabled",
      scale: "device",
    });
    const { width, height } = await (
      await import("sharp")
    )
      .default(jpg)
      .metadata();
    assert.equal(width, 3840);
    assert.equal(height, 2160);
    log.push({
      file,
      nav,
      width,
      height,
      url: page.url(),
      sha256: createHash("sha256").update(jpg).digest("hex"),
    });
    console.log(file, width, height);
  }
  await open("", 'main img[src$="kingdom.webp"]');
  await page.getByText(fr ? "Matthieu 13:31–32" : "Matthew 13:31–32").waitFor();
  const upgrade = page.getByRole("button", {
    name: fr ? "Mettre à jour" : "Update now",
    exact: true,
  });
  if (
    await upgrade.waitFor({ timeout: 6500 }).then(
      () => true,
      () => false,
    )
  ) {
    await upgrade.click();
    await upgrade.waitFor({ state: "hidden" });
    await page.locator("main h1").waitFor();
  }
  await page
    .getByRole("link", { name: fr ? "Tout le calendrier" : "Full calendar" })
    .waitFor();
  await capture("home");
  await page
    .getByRole("button", { name: fr ? "Se connecter" : "Sign in", exact: true })
    .first()
    .click();
  await page.getByRole("dialog").waitFor();
  await capture("install");
  await page.keyboard.press("Escape");
  if (live) {
    const login = page.getByRole("button", {name: fr ? "Se connecter" : "Sign in", exact:true}).first();
    await login.click();
    await page.getByRole("dialog").getByRole("button",{name:fr?"Créer un compte":"Create account",exact:true}).click();
    await capture("register");
    await page.keyboard.press("Escape");
    await login.click();
    await page.getByRole("dialog").getByRole("button",{name:fr?"Mot de passe oublié ?":"Forgot password?",exact:true}).click();
    await capture("recover");
    await page.keyboard.press("Escape");
  }
  const collapse = page.locator('[data-eden-setting="sidebar"]');
  await collapse.click();
  await wait(page.locator("#eden-sidebar")).toHaveCSS("width", "76px");
  await capture("compact");
  await collapse.click();
  await wait(page.locator("#eden-sidebar")).not.toHaveCSS("width", "76px");
  await open("about/");
  await capture("about");
  if (live) {
    for (const [path,key] of [["education","education"],["publishing","publishing"],["media","listen"]]) {
      await open(path+"/");
      await capture(key);
    }
  } else {
  await open("education/", 'main a[href*="/courses/learning-how-to-learn"]');
  await capture("education");
  await open("courses/learning-how-to-learn/", "main h1");
  await capture("course");
  await open("publishing/", "#bookshop");
  await capture("publishing");
  await open("library/", "main article");
  await capture("library");
  await open("media/");
  await page
    .getByRole("button", {
      name: fr ? "Enregistrer hors ligne" : "Save for offline listening",
    })
    .first()
    .waitFor();
  await capture("listen");
  }
  await open("projects/", "main summary");
  await page.locator("main summary").first().click();
  await page
    .locator("main article")
    .first()
    .getByRole("checkbox")
    .first()
    .check();
  await capture("projects");
  await open("contact/", "#contact-subject");
  await wait(page.locator("#eden-sidebar [data-contact]")).toHaveAttribute(
    "aria-current",
    "page",
  );
  await wait(page.locator("main form button[type=submit]")).toHaveCSS(
    "border-radius",
    "999px",
  );
  await capture("contact");
  await open("calendar/?country=CD", "#record");
  await capture("calendar");
  const filter = page.getByLabel(
    fr ? "Rechercher un pays" : "Search countries",
  );
  await filter.evaluate((el) =>
    el.scrollIntoView({ block: "center", behavior: "instant" }),
  );
  await capture("countries");
  await open("forum/?country=CD", "#subscriptions");
  await capture("forum");
  await page
    .getByRole("button", { name: fr ? "Activités" : "Activities", exact: true })
    .click();
  await page
    .getByText(/Ottawa/)
    .first()
    .waitFor();
  await capture("activities");
  await page
    .locator("#subscriptions")
    .evaluate((el) =>
      el.scrollIntoView({ block: "start", behavior: "instant" }),
    );
  await capture("newsletter");
  assert.equal(log.length, 16);
  await writeFile(
    join(dir, lang + ".json"),
    JSON.stringify({ release, lang, log }, null, 2) + "\n",
  );
  await context.close();
}
try {
  const results = await Promise.allSettled(["fr", "en"].map(illustrate));
  for (const result of results)
    if (result.status === "rejected") throw result.reason;
} finally {
  await browser.close();
}
