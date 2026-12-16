// Capture the actual published application in clean Chromium contexts.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium, expect } from "@playwright/test";
import { join } from "node:path";

const preview = process.env.EDEN_PUBLIC_PREVIEW;
if (
  preview &&
  !/^http:\/\/(localhost|127\.0\.0\.1):\d+\/EdenNexus\/$/.test(preview)
)
  throw Error("Use a loopback static server under /EdenNexus/");
const base = preview || "https://propheticpowerfulman.github.io/EdenNexus/";
const dir = "docs/screenshots/public-manual";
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
const wait = expect.configure({ timeout: 60000 });
const routes = [
  "",
  "teachers",
  "library",
  "listen",
  "heritage",
  "manual",
  "about",
];
try {
  const context = await browser.newContext({
    reducedMotion: "reduce",
    serviceWorkers: "block",
    viewport: { width: 1280, height: 830 },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(60000);
  const release = await (
    await context.request.get(base + "app-version.json")
  ).json();
  assert.equal(release.scope, "/EdenNexus/");
  for (const lang of ["en", "fr"]) {
    const fr = lang === "fr";
    const menu = page.locator("#eden-sidebar nav a");
    const log = [];
    async function open(path, ready) {
      const response = await page.goto(base + (path ? path + "/" : ""), {
        waitUntil: "domcontentloaded",
        timeout: 90000,
      });
      assert.ok(response.ok());
      await wait(page.locator("html")).toHaveAttribute("lang", lang);
      await wait(ready).toBeVisible();
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      await wait(menu).toHaveCount(routes.length);
    }
    async function capture(key, element = page) {
      const nav = await menu.evaluateAll((links) =>
        links.map((link) => ({
          label: link.getAttribute("aria-label"),
          path: new URL(link.href).pathname,
        })),
      );
      assert.deepEqual(
        nav.map((n) => n.path.replace(/\/$/, "")),
        routes.map((r) => "/EdenNexus" + (r ? "/" + r : "")),
      );
      const file = lang + "-" + key + ".jpg";
      const jpg = await element.screenshot({
        type: "jpeg",
        quality: 88,
        animations: "disabled",
        path: join(dir, file),
      });
      log.push({
        file,
        nav,
        url: page.url(),
        sha256: createHash("sha256").update(jpg).digest("hex"),
      });
      console.log(file);
    }
    await page.setViewportSize({ width: 1280, height: 830 });
    const lesson = page
      .locator('main a[href*="/courses/learning-how-to-learn"]')
      .first();
    if (fr) {
      await page.goto(base, { waitUntil: "domcontentloaded", timeout: 90000 });
      await wait(lesson).toBeVisible();
      await page.locator(".language-button").click();
      await wait(page.locator("html")).toHaveAttribute("lang", lang);
    }
    await open("", lesson);
    await capture("home");
    await page.locator(".public-edition button").click();
    await wait(page.getByRole("dialog")).toBeVisible();
    await capture("install");
    await page.keyboard.press("Escape");
    await wait(page.getByRole("dialog")).toBeHidden();
    const collapse = page
      .locator('button[aria-controls="eden-sidebar"]:visible')
      .first();
    await collapse.click();
    await wait(page.locator("#eden-sidebar")).toHaveCSS("width", "76px");
    await capture("compact");
    await collapse.click();
    await wait(page.locator("#eden-sidebar")).not.toHaveCSS("width", "76px");
    await open(
      "courses/learning-how-to-learn",
      page.getByRole("heading", {
        name: fr ? "Apprendre à apprendre" : "Learning how to learn",
        exact: true,
      }),
    );
    await capture("course");
    const read = page
      .getByRole("button", { name: fr ? "Lire la ressource" : "Read material" })
      .first();
    await open("teachers", read);
    await read.click();
    const article = page
      .locator("main article")
      .filter({ has: page.locator("details") })
      .first();
    await wait(article).toBeVisible();
    await capture("teachers", article);
    await open("library", page.locator("main article").first());
    await capture("library");
    await open(
      "listen",
      page
        .locator("main audio")
        .first()
        .or(
          page.getByRole("button", {
            name: fr ? "Enregistrer hors ligne" : "Save for offline listening",
          }),
        )
        .filter({ visible: true })
        .first(),
    );
    await capture("listen");
    await open("heritage", page.locator("main article").first());
    await page.getByRole("button", { name: "1400", exact: true }).click();
    await wait(page.locator("main article")).toHaveCount(2);
    await capture("heritage");
    await open("about", page.locator("main h1"));
    await capture("about");
    await page.setViewportSize({ width: 390, height: 844 });
    await open("", lesson);
    await page
      .getByRole("button", {
        name: fr ? "Ouvrir la navigation" : "Open navigation",
        exact: true,
      })
      .click();
    await wait(page.locator(".sidebar.is-open")).toBeVisible();
    await capture("drawer");
    await page.keyboard.press("Escape");
    await writeFile(
      join(dir, lang + ".json"),
      JSON.stringify({ release, lang, log }, null, 2) + "\n",
    );
  }
} finally {
  await browser.close();
}
