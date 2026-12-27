// Verify the exported Next application at the same repository path used by Pages.
import { createServer } from "node:http";
import { existsSync } from "node:fs";
import { readFile, stat, mkdir } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";
import { createHash } from "node:crypto";
import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
import {
  verifyPublicGuide,
  verifyPublicLinks,
  verifyPublicNavigation,
} from "./navigation.mjs";
import { verifyMobileBar } from "./mobile.mjs";

import { site, scope as prefix } from "./target.mjs";
import "./icons.mjs";

const root = resolve("apps/web/out");
const remote = process.argv.includes("--published");
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".txt": "text/plain",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".woff2": "font/woff2",
  ".png": "image/png",
  ".pdf": "application/pdf",
  ".wav": "audio/wav",
};
let cachedEdition = "previous";
let documentKey;
const server = createServer(async (req, res) => {
  try {
    const pathname = decodeURIComponent(
      new URL(req.url, "http://localhost").pathname,
    );
    if (!pathname.startsWith(prefix)) throw Error();
    if (pathname === prefix + "launch-probe/") {
      const query = new URL(req.url, "http://localhost").searchParams;
      documentKey = query.get("__eden_doc");
      res.writeHead(200, {
        "Content-Type": "text/html",
        "Cache-Control": "public, max-age=600",
      });
      const edition = documentKey || query.has("__eden_refresh") ? cachedEdition : "previous";
      res.end("<!doctype html><title>" + edition + "</title>");
      return;
    }
    let file = resolve(root, pathname.slice(prefix.length));
    if (file !== root && !file.startsWith(root + sep)) throw Error();
    if ((await stat(file)).isDirectory()) {
      if (!pathname.endsWith("/")) {
        res.writeHead(301, { location: pathname + "/" });
        res.end();
        return;
      }
      file = join(file, "index.html");
    }
    const bytes = await readFile(file);
    res.setHeader(
      "Content-Type",
      types[extname(file)] || "application/octet-stream",
    );
    res.end(bytes);
  } catch {
    res.writeHead(404);
    res.end();
  }
});
if (!remote)
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base =
  (remote
    ? new URL(site).origin
    : "http://127.0.0.1:" + server.address().port) + prefix;
const path =
  process.env.EDEN_CHROMIUM_PATH ||
  (!process.env.CI &&
    [
      "C:/Program Files/Google/Chrome/Application/chrome.exe",
      "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    ].find(existsSync));
const browser = await chromium.launch({
  executablePath: path || undefined,
  ignoreDefaultArgs: ["--hide-scrollbars"],
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  reducedMotion: "reduce",
});
const page = await context.newPage();
const faults = [];
await page.exposeFunction("edenReportPolicyViolation", (directive) => {
  faults.push(["CSP", directive]);
});
await page.addInitScript(() => {
  window.addEventListener("securitypolicyviolation", (event) => {
    window.edenReportPolicyViolation({
      directive: event.effectiveDirective,
      blocked: event.blockedURI,
      source: event.sourceFile,
      line: event.lineNumber,
      column: event.columnNumber,
    });
  });
});
page.on("response", (r) => {
  if (r.status() >= 400) faults.push([r.status(), r.url()]);
});
page.on("request", (r) => {
  const u = new URL(r.url());
  if (
    u.protocol.startsWith("http") &&
    (u.pathname.includes("/api/") || !r.url().startsWith(base))
  )
    faults.push(["unexpected", u.pathname]);
});
page.on("pageerror", (e) => faults.push(["browser", e.message]));
const wait = expect.configure({ timeout: 30000 });
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const guideRoot = "docs/user-guides/public/";
const captures = "docs/screenshots/public-manual/";
const expectedGuide = JSON.parse(
  await readFile(guideRoot + "index.json", "utf8"),
);

async function verifyIllustratedGuide(lang, guideQuery) {
  await wait(page.locator("html")).toHaveAttribute("lang", lang);
  const guide = expectedGuide[lang];
  verifyPublicGuide(guide, lang);
  const { log } = JSON.parse(await readFile(captures + lang + ".json", "utf8"));
  assert.equal(log.length, guide.pages.length - 2);
  assert.equal(new Set(log.map((shot) => shot.file)).size, log.length);
  for (const shot of log) {
    assert.deepEqual(shot.nav, guide.navigation, shot.file);
    assert.deepEqual([shot.width, shot.height], [3840, 2160], shot.file);
    const source = await readFile(captures + shot.file);
    assert.equal(hash(source), shot.sha256, shot.file);
    // Verify the decoded screenshot, not just the dimensions in the log.
    const size = await page.evaluate(async (encoded) => {
      const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
      const image = await createImageBitmap(new Blob([bytes]));
      const dimensions = [image.width, image.height];
      image.close();
      return dimensions;
    }, source.toString("base64"));
    assert.deepEqual(size, [3840, 2160], shot.file);
  }
  for (const number of [3, 5, 11, 18]) {
    const file = lang + "/" + number + ".webp";
    const image = await context.request.get(
      base + "manual/" + file + guideQuery,
    );
    assert.equal(
      hash(await image.body()),
      hash(await readFile(guideRoot + file)),
    );
  }
  console.log("Verified 18 pages and 16 original 4K screenshots", lang);
}
async function verifyGuideNavigation(lang) {
  const original = page.url();
  const toggle = page.getByRole("button", {
    name: lang === "fr" ? "Voir les 8 rubriques du menu" : "View the 8 menu sections",
    exact: true,
  });
  await toggle.click();
  const links = page.locator(".guide-navigation a");
  await verifyPublicLinks(links, lang, wait);
  for (const link of await links.all()) await wait(link).toBeVisible();
  await wait(page).toHaveURL(original);
}
await mkdir("tmp/pages", { recursive: true });
const capture = (name) =>
  page.screenshot({
    path: "tmp/pages/" + name + ".png",
    animations: "disabled",
  });
try {
  page.setDefaultNavigationTimeout(90000);
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await wait(
    page.getByRole("link", { name: "Learning how to learn", exact: true }),
  ).toBeVisible();
  console.log("Catalogue OK", base);
  const policy = await page
    .locator('meta[http-equiv="Content-Security-Policy"]')
    .getAttribute("content");
  assert.match(policy, /script-src 'self' 'sha256-/);
  assert.doesNotMatch(
    policy.split(";").find((rule) => rule.trim().startsWith("script-src ")),
    /unsafe-/,
  );
  const routePayload = await context.request.get(base + "manual.txt");
  assert.equal(routePayload.status(), 200);
  assert.equal(
    hash(await routePayload.body()),
    hash(await (await context.request.get(base + "manual/index.txt")).body()),
  );
  const manifest = await page
    .locator("link[rel=manifest]")
    .evaluate((el) => el.href);
  assert.equal(manifest, base + "manifest.webmanifest");
  const data = await (await context.request.get(manifest)).json();
  assert.equal(data.name, "UFALME Group");
  assert.deepEqual(data, JSON.parse(await readFile("apps/web/public/manifest.webmanifest", "utf8")));
  assert.equal(await page.locator('link[rel="apple-touch-icon"]').getAttribute("href"),
    prefix + "apple-touch-icon.png?v=ufalme-2");
  assert.equal(await page.locator('link[rel="icon"][type="image/svg+xml"]').getAttribute("href"),
    prefix + "icon.svg?v=ufalme-2");
  for (const key of ["scope", "start_url"])
    assert.equal(new URL(data[key], manifest).href, base);
  const scope = await page.evaluate(async () =>
    Promise.race([
      navigator.serviceWorker.ready.then((r) => r.scope),
      new Promise((r) => setTimeout(() => r("timeout"), 20000)),
    ]),
  );
  assert.equal(scope, base);
  if (!remote) {
    // Prime the HTTP cache on the ordinary path, confirm with a one-time URL,
    // then reopen the original path before its ten-minute lifetime expires.
    const launch = base + "launch-probe/";
    const probe = await context.newPage();
    try {
      const first = await probe.goto(launch);
      assert.equal(first?.fromServiceWorker(), true);
      await wait(probe).toHaveTitle("previous");
      cachedEdition = "confirmed";
      await probe.goto(launch + "?__eden_refresh=once");
      await wait(probe).toHaveTitle("confirmed");
      assert.equal(documentKey, null);
      const reopened = await probe.goto(launch);
      assert.equal(reopened?.fromServiceWorker(), true);
      await wait(probe).toHaveTitle("confirmed");
      assert.equal(probe.url(), launch);
      const manifest = JSON.parse(await readFile(join(root, "app-version.json"), "utf8"));
      assert.equal(documentKey, manifest.version);
      console.log("Public worker revalidates cacheable HTML after confirmation");
    } finally {
      await probe.close();
    }
  }
  const release = await context.request.get(base + "app-version.json", {
    maxRedirects: 0,
  });
  assert.equal(release.status(), 200);
  const version = await release.json();
  assert.equal(version.app, "eden-nexus");
  assert.equal(version.scope, prefix);
  assert.match(version.version, /^[a-f0-9]{64}$/);
  const guideQuery = "?edition=public&v=" + version.version.slice(0, 16);
  async function checkThumb(selector, expected) {
    const palette = await page
      .locator(selector)
      .first()
      .evaluate((el) => {
        if (!matchMedia("(forced-colors: none)").matches) return null;
        const style = getComputedStyle(el);
        return {
          grip: style.getPropertyValue("--scroll-grip").trim(),
          hover: style.getPropertyValue("--scroll-hover").trim(),
          width: getComputedStyle(el, "::-webkit-scrollbar").width,
          height: getComputedStyle(el, "::-webkit-scrollbar").height,
          corner: getComputedStyle(el, "::-webkit-scrollbar-corner")
            .backgroundColor,
          track: getComputedStyle(el, "::-webkit-scrollbar-track")
            .backgroundColor,
          thumb: getComputedStyle(el, "::-webkit-scrollbar-thumb")
            .backgroundColor,
        };
      });
    if (!palette) return;
    // Chromium may report the hovered pseudo-element after a pointer action,
    // even for a different scroller. Verify both tokens and the rendered state.
    const light = expected === "rgb(57, 112, 91)";
    assert.equal(palette.width, selector === "#eden-sidebar" ? "10px" : "12px");
    assert.equal(palette.height, palette.width);
    assert.equal(palette.track, palette.corner);
    assert.equal(palette.grip, light ? "#39705b" : "#c9a45c");
    assert.equal(palette.hover, light ? "#123d30" : "#e4c586");
    const hover = light ? "rgb(18, 61, 48)" : "rgb(228, 197, 134)";
    assert.ok(
      [expected, hover].includes(palette.thumb),
      JSON.stringify(palette),
    );
  }
  await wait(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.locator(".header-theme").click();
  await checkThumb("html", "rgb(57, 112, 91)");
  await checkThumb("#eden-sidebar", "rgb(201, 164, 92)");
  await capture("discover");
  const nav = page.locator("#eden-sidebar");
  const publishedIndex = await context.request.get(
    base + "manual/index.json" + guideQuery,
  );
  assert.deepEqual(await publishedIndex.json(), expectedGuide);
  await verifyIllustratedGuide("en", guideQuery);
  const hero = page.locator("main img[src$='kingdom.webp']");
  await wait(hero).toBeVisible();
  await hero.evaluate((image) => image.decode());
  await wait(page.locator("main")).toContainText("Matthew 13:31–32");
  await page.getByRole("link", { name: "Full calendar" }).click();
  await wait(page.locator("main button[aria-pressed]")).toHaveCount(55);
  await page.getByLabel("Search countries").fill("CD");
  const result = page.locator("main button[aria-pressed]");
  await wait(result).toHaveCount(1);
  await result.click();
  await wait(page.locator("#record")).toContainText("30 June 1960");
  await page.getByRole("link", {name:"Community activities"}).click();
  await wait(page.locator("main")).toContainText("Ottawa");
  await wait(page.locator("main")).toContainText("Create an account before participating");
  await wait(page.locator("main form")).toHaveCount(0);
  await wait(page.locator("#subscriptions")).toContainText("Newsletter and reminders");
  await page.goto(base);
  await wait(hero).toBeVisible();
  console.log("Kingdom hero, calendar, RDC record, association and public forum gate verified");
  await verifyPublicNavigation(page, wait);
  await verifyMobileBar(page, wait, capture);
  await page.getByRole("button", { name: "Collapse navigation" }).click();
  await wait(nav).toHaveCSS("width", "76px");
  await wait(nav.locator("a.brand")).toHaveAccessibleName("UFALME Group");
  await page.reload({ waitUntil: "domcontentloaded" });
  await wait(
    page.getByRole("button", { name: "Expand navigation" }),
  ).toBeVisible();
  await wait(nav).toBeVisible();
  await wait(nav).toHaveCSS("width", "76px");
  const compactLink = nav.getByRole("link", { name: "Publishing", exact: true });
  await compactLink.hover();
  await wait(compactLink).toHaveAttribute("title", "Publishing");
  await capture("menu-compact");
  await page.getByRole("button", { name: "Expand navigation" }).click();
  await wait(nav).toBeVisible();
  // Verify the visible state switches in the click task, before any timer or network work.
  for (const [key, off, on] of [
    ["theme", "light", "dark"],
    ["lowData", "false", "true"],
  ]) {
    const button = nav.locator('[data-eden-setting="' + key + '"]');
    for (const value of [on, off, on, off]) {
      const applied = await button.evaluate((element, key) => {
        element.click();
        return document.documentElement.dataset[key];
      }, key);
      assert.equal(applied, value);
      if (key === "theme")
        await checkThumb(
          "html",
          value === "dark" ? "rgb(201, 164, 92)" : "rgb(57, 112, 91)",
        );
      await wait(button).toHaveAttribute("aria-pressed", String(value === on));
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  const drawer = page.getByRole("button", { name: "Open navigation" });
  await drawer.click();
  await wait(nav).toBeVisible();
  const management = nav.getByRole("button", { name: "Administration", exact: true });
  await management.click();
  const access = page.getByRole("dialog", { name: "Site management" });
  await wait(access).toBeVisible();
  await wait(access.locator("input")).toHaveCount(0);
  await wait(access).toContainText("GitHub Pages");
  await page.keyboard.press("Escape");
  await wait(access).toBeHidden();
  await drawer.click();
  await page.keyboard.press("Escape");
  await wait(drawer).toBeFocused();
  await wait(nav).toBeHidden();
  await page.setViewportSize({ width: 1440, height: 1000 });
  console.log(
    "Menu persistence, keyboard dismissal and immediate display changes OK",
  );
  await management.click();
  await wait(access).toBeVisible();
  await page.keyboard.press("Escape");
  await wait(access).toBeHidden();
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await wait(dialog.locator("input")).toHaveCount(0);
  const install = dialog.getByRole("button", { name: "Install UFALME Group" });
  await wait(install).toBeVisible();
  await checkThumb(".dialog-content", "rgb(57, 112, 91)");
  await capture("access");
  await dialog.getByRole("link", { name: "User manual" }).click();
  await wait(
    page.getByRole("heading", { level: 1, name: "User manual" }),
  ).toBeVisible();
  await wait(
    page.getByRole("button", { name: /Read online/ }).first(),
  ).toBeEnabled();
  await capture("manual");
  await verifyGuideNavigation("en");
  for (const lang of ["en", "fr"]) {
    const file = "eden-nexus-" + lang + ".pdf";
    const link = page
      .locator('a[download][href$="' + file + guideQuery + '"]')
      .first();
    const pending = page.waitForEvent("download", { timeout: 60000 });
    await link.click();
    const item = await pending;
    assert.equal(item.suggestedFilename(), "UFALME-Group-public-" + lang + ".pdf");
    const downloaded = await readFile(await item.path());
    assert.equal(downloaded.length, expectedGuide[lang].bytes);
    assert.equal(hash(downloaded), hash(await readFile(guideRoot + file)));
    console.log("Downloaded", file, downloaded.length, hash(downloaded));
  }
  // Hold page two on the network, including any adjacent-page prefetch.
  let releaseImage;
  const delayed = new Promise((resolve) => {
    releaseImage = resolve;
  });
  await page.route("**/manual/en/2.webp" + guideQuery, async (route) => {
    await delayed;
    await route.continue();
  });
  await page.getByRole("button", { name: /Read online.*English/ }).click();
  const reader = page.getByRole("region", { name: "Online reader" });
  const readerWindow = page.getByRole("dialog", { name: "Online reader" });
  await wait(readerWindow).toBeVisible();
  assert.ok(await readerWindow.evaluate((node) => {
    const bounds = node.getBoundingClientRect();
    return bounds.x === 0 && bounds.y === 0 && Math.abs(bounds.width - innerWidth) < 17 &&
      Math.abs(bounds.height - innerHeight) < 2;
  }));
  await checkThumb(
    'section[tabindex="-1"] div[tabindex="0"]',
    "rgb(57, 112, 91)",
  );
  await wait(reader.locator("img")).toHaveAttribute(
    "src",
    prefix + "manual/en/1.webp" + guideQuery,
  );
  const viewport = reader.locator('[data-scroll="paper"]');
  const measure = () =>
    viewport.evaluate((el) => [
      el.clientHeight,
      el.getBoundingClientRect().top,
      window.scrollY,
      el.querySelector("img")?.naturalWidth,
    ]);
  const initial = await measure();
  assert.ok(initial[0] > 200 && initial[3] > 0);
  try {
    await reader.getByRole("button", { name: "Next page" }).click();
    await wait(viewport).toHaveAttribute("aria-busy", "true");
    await wait(reader.locator("img")).toHaveAttribute(
      "src",
      prefix + "manual/en/1.webp" + guideQuery,
    );
    assert.deepEqual(await measure(), initial);
  } finally {
    releaseImage();
  }
  await wait(reader.locator("img")).toHaveAttribute(
    "src",
    prefix + "manual/en/2.webp" + guideQuery,
  );
  assert.deepEqual(await measure(), initial);
  console.log("Reader stable during delayed transition", initial);
  await reader.getByLabel("Choose a page").selectOption("4");
  await reader.getByLabel("Manual language").selectOption("fr");
  await wait(reader.locator("img")).toHaveAttribute(
    "src",
    prefix + "manual/fr/4.webp" + guideQuery,
  );
  await reader.locator("img").evaluate((el) => el.decode());
  await reader.getByRole("button", { name: "Zoom in" }).click();
  await wait(reader.getByRole("button", { name: "Reset zoom" })).toHaveText(
    "125%",
  );
  const pane = reader.locator('[data-scroll="paper"]');
  await pane.evaluate((el) =>
    el.scrollTo({ left: 80, top: 128, behavior: "instant" }),
  );
  const before = await pane.evaluate((el) => [
    el.scrollLeft,
    el.scrollTop,
    el.clientHeight,
  ]);
  assert.equal(before[0], 80);
  assert.equal(before[1], 128);
  await capture("manual-scroll-light");
  const toggle = reader.locator('[data-eden-setting="theme"]');
  await toggle.click();
  await checkThumb('[data-scroll="paper"]', "rgb(201, 164, 92)");
  await capture("manual-scroll-dark");
  await toggle.click();
  await checkThumb('[data-scroll="paper"]', "rgb(57, 112, 91)");
  await pane.focus();
  await page.keyboard.press("ArrowRight");
  await wait(reader.locator("img")).toHaveAttribute(
    "src",
    prefix + "manual/fr/5.webp" + guideQuery,
  );
  assert.deepEqual(
    await pane.evaluate((el) => [el.scrollLeft, el.scrollTop, el.clientHeight]),
    [0, 0, before[2]],
  );
  await page.keyboard.press("ArrowLeft");
  await wait(reader.locator("img")).toHaveAttribute(
    "src",
    prefix + "manual/fr/4.webp" + guideQuery,
  );
  console.log("Reader height, keyboard and scrolling on both axes OK");
  await reader.getByRole("button", { name: "Text", exact: true }).click();
  await wait(reader.getByRole("heading")).toHaveText("Installer l’application");
  await page.keyboard.press("Escape");
  await wait(reader).toHaveCount(0);
  await page.getByRole("button", { name: "Switch to French" }).click();
  await verifyIllustratedGuide("fr", guideQuery);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base + "manual/");
  await wait(
    page.getByRole("heading", { level: 1, name: "Manuel d’utilisation" }),
  ).toBeVisible();
  await wait(
    page.getByRole("button", { name: /Lire en ligne.*Français/ }),
  ).toBeEnabled();
  await capture("manual-fr-mobile");
  const checkUpdates = page.getByRole("button", {
    name: "Vérifier les mises à jour",
  });
  await checkUpdates.click();
  await wait(
    page.getByText("Application à jour", { exact: true }),
  ).toBeVisible();
  await verifyGuideNavigation("fr");
  await capture("menu-fr-mobile");
  await page.goto(base + "manual/#guide=fr-3");
  await wait(page.locator('section[tabindex="-1"] img')).toHaveAttribute(
    "src",
    prefix + "manual/fr/3.webp" + guideQuery,
  );
  await capture("guide-fr-mobile");
  await wait(page).toHaveURL(base + "manual/#guide=fr-3");
  await page.reload();
  await wait(page.locator('section[tabindex="-1"] img')).toHaveAttribute(
    "src",
    prefix + "manual/fr/3.webp" + guideQuery,
  );
  await page.getByRole("button", { name: "Fermer le lecteur" }).click();
  await wait(page).toHaveURL(base + "manual/");
  await page.getByRole("button", { name: /Lire en ligne.*Français/ }).click();
  await wait(page.locator('section[tabindex="-1"] img')).toHaveAttribute(
    "src",
    prefix + "manual/fr/1.webp" + guideQuery,
  );
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
    false,
  );
  await page.goto(base + "library/");
  const worksheet = page.getByRole("button", {
    name: "Fiche d’exercices",
    exact: true,
  });
  await wait(worksheet).toBeVisible();
  await worksheet.click();
  await wait(page.locator("main article")).toHaveCount(1);
  const title = await page.locator("main article h2").innerText();
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
    false,
  );
  await page.getByRole("button", { name: "Lire la ressource" }).click();
  const [citation] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: /Exporter la référence/ }).click(),
  ]);
  assert.match(citation.suggestedFilename(), /-fr\.ris$/);
  const record = await readFile(await citation.path(), "utf8");
  assert.ok(record.includes("DB  - UFALME Group\r\n"));
  assert.ok(record.includes("TI  - " + title + "\r\n"));
  assert.ok(record.includes("LA  - fr\r\n"));
  await page.keyboard.press("Escape");
  await capture("public-library-fr");
  console.log("Mobile library filters and French citation OK");
  await page.goto(base + "courses/learning-how-to-learn/");
  await wait(
    page.getByRole("heading", { name: "Apprendre à apprendre", exact: true }),
  ).toBeVisible();
  await page.goto(base + "listen/");
  await wait(page.locator("audio")).toHaveAttribute(
    "src",
    new RegExp("^" + prefix + "listen/.*-fr\\.wav$"),
  );
  // Simulate one changed manifest only in this browser. Load all other
  // resources, including the registered worker and the refreshed page, normally.
  const changed =
    version.version === "a".repeat(64) ? "b".repeat(64) : "a".repeat(64);
  const manifestPath = (url) => url.pathname === prefix + "app-version.json";
  await page.route(manifestPath, (route) =>
    route.fulfill({ json: { ...version, version: changed } }),
  );
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  const mandatory = page.getByRole("dialog", {
    name: "Mise à jour obligatoire",
  });
  await wait(mandatory).toBeVisible();
  await page.keyboard.press("Escape");
  await wait(mandatory).toBeVisible();
  await capture("update-fr-mobile");
  await page.unroute(manifestPath);
  await Promise.all([
    page.waitForEvent("domcontentloaded"),
    mandatory
      .getByRole("button", { name: "Mettre à jour", exact: true })
      .click(),
  ]);
  await wait(page.locator("audio")).toHaveAttribute("src", /-fr\.wav$/);
  await wait(page).toHaveURL(base + "listen/");
  await wait(mandatory).toBeHidden();
  console.log("Mandatory update and return to the current page OK");
  // Migrate a profile from the previous Pages application. The network
  // manifest and the running bundle already agree on the new release.
  const key = "eden:accepted-release:" + prefix;
  assert.equal(
    await page.evaluate((key) => localStorage.getItem(key), key),
    version.version,
  );
  await page.evaluate((key) => localStorage.removeItem(key), key);
  await page.goto(base + "manual/");
  await wait(mandatory).toBeVisible();
  await page.reload();
  await wait(mandatory).toBeVisible();
  await Promise.all([
    page.waitForEvent("domcontentloaded"),
    mandatory
      .getByRole("button", { name: "Mettre à jour", exact: true })
      .click(),
  ]);
  await wait(page).toHaveURL(base + "manual/");
  await page.waitForFunction(
    ({ key, value }) => localStorage.getItem(key) === value,
    { key, value: version.version },
  );
  await page.reload();
  await wait(checkUpdates).toBeVisible();
  await checkUpdates.click();
  await wait(
    page.getByText("Application à jour", { exact: true }),
  ).toBeVisible();
  await wait(mandatory).toBeHidden();
  console.log("Legacy profile, restart, confirmation and next launch OK");
  if (!remote) {
    // Run in an isolated, worker-free first visit. Fail a critical script
    // before hydration, then fail both attempts and exercise manual recovery.
    const startup = await browser.newContext({ serviceWorkers: "block" });
    try {
      const probe = await startup.newPage();
      const runtime = (url) =>
        /\/_next\/static\/chunks\/webpack-[^/]+\.js$/.test(url.pathname);
      const button = probe.getByRole("button", {
        name: /Read online.*English/,
      });
      const warning = probe.locator("#eden-startup-recovery");
      let failures = 0;
      let attempts = 0;
      await probe.route(runtime, (route) => {
        attempts++;
        if (failures++ === 0) return route.abort("failed");
        return route.continue();
      });
      await probe.goto(base + "manual/");
      await wait(button).toBeEnabled();
      await wait(warning).toHaveCount(0);
      assert.equal(attempts, 2);
      await probe.unroute(runtime);
      attempts = 0;
      await probe.route(runtime, (route) => {
        attempts++;
        return route.abort("failed");
      });
      await probe.reload();
      await wait(warning).toBeVisible();
      assert.equal(attempts, 2);
      await probe.unroute(runtime);
      await warning.getByRole("button", { name: "Try again" }).click();
      await wait(button).toBeEnabled();
      await wait(warning).toHaveCount(0);
      console.log("Startup script retry, bounded failure and recovery OK");
    } finally {
      await startup.close();
    }
  }
  // Disable the HTTP cache and simulate a failed network fetch in the worker too.
  // Chromium can otherwise serve the manual while the page reports being offline.
  const coldURL = base + "manual/index.html?offline-check=" + Date.now();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await context.route(coldURL, (route) =>
    route.request().serviceWorker()
      ? route.abort("internetdisconnected")
      : route.continue(),
  );
  await context.setOffline(true);
  const response = await page.goto(coldURL);
  assert.equal(response?.fromServiceWorker(), true);
  assert.equal(page.url(), base + "offline.html");
  await wait(
    page.getByRole("heading", { name: /Offline library/ }),
  ).toBeVisible();
  await page.locator("header img").evaluate((image) => image.decode());
  assert.deepEqual(await page.evaluate(async () => {
    const manifest = await (await fetch("./manifest.webmanifest")).json();
    return Promise.all(manifest.icons.map(async ({src}) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      return image.naturalWidth;
    }));
  }), data.icons.map((i) => parseInt(i.sizes, 10)));
  assert.deepEqual(faults, []);
  console.log(
    "PASS · bilingual reader, public course, installation scope, audio paths, offline fallback, no private API requests",
  );
} catch (err) {
  await capture("failure").catch(() => {});
  console.error(faults.slice(0, 10));
  throw err;
} finally {
  await browser.close();
  if (!remote) server.close();
}
