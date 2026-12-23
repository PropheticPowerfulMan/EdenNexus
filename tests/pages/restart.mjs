// Run "before" on the previous live site, then "after" following deployment.
// This test uses a dedicated browser profile. No request or version is mocked.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium, expect } from "@playwright/test";
import { verifyPublicLinks } from "./navigation.mjs";
import { site as base, scope as expectedScope } from "./target.mjs";

const phase = process.argv[2];
assert.ok(["before", "after", "reopen"].includes(phase));
const root = resolve(expectedScope === "/" ? "tmp/ufalme-restart" : "tmp/pages-restart");
await mkdir(root, { recursive: true });
const wait = expect.configure({ timeout: 60000 });
const executablePath =
  process.env.EDEN_CHROMIUM_PATH ||
  [
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  ].find(existsSync);

async function run(step) {
  const context = await chromium.launchPersistentContext(root + "/profile", {
    executablePath,
    reducedMotion: "reduce",
    viewport: { width: 1250, height: 850 },
    args: ["--disk-cache-size=4194304", "--disable-background-networking"],
  });
  try {
    const page = context.pages()[0] || (await context.newPage());
    page.setDefaultTimeout(60000);
    const response = await context.request.get(
      base + "app-version.json?test=" + Date.now(),
    );
    const { version, scope } = await response.json();
    assert.equal(scope, expectedScope);
    assert.match(version, /^[0-9a-f]{64}$/);
    console.log(step, version);
    const address = base + "manual/";
    await page.goto(address, { waitUntil: "domcontentloaded", timeout: 90000 });
    const dialog = page.getByRole("dialog", {
      name: "Mise à jour obligatoire",
    });
    const read = page.getByRole("button", { name: /Lire en ligne.*Français/ });
    if (step === "before") {
      // The server markup starts in English even for a returning French reader.
      // Wait for hydration and the index before deciding whether to switch.
      await wait(
        page.getByRole("button", {
          name: /(?:Read online|Lire en ligne).*Français/,
        }),
      ).toBeEnabled();
      if ((await page.locator("html").getAttribute("lang")) !== "fr")
        await page.locator(".language-button").click();
      await wait(page.locator("html")).toHaveAttribute("lang", "fr");
      await wait(read).toBeEnabled();
      await page.waitForFunction(() => !!navigator.serviceWorker.controller);
      const worker = await page.evaluate(
        () => navigator.serviceWorker.controller.scriptURL,
      );
      assert.equal(worker, base + "sw.js");
      await writeFile(root + "/previous.txt", version);
    } else {
      assert.notEqual(version, await readFile(root + "/previous.txt", "utf8"));
      if (step === "after" || step === "unconfirmed") {
        await wait(dialog).toBeVisible();
        await page.keyboard.press("Escape");
        await wait(dialog).toBeVisible();
        await page.screenshot({
          path: root + "/update-fr.png",
          animations: "disabled",
        });
        if (step === "unconfirmed") return;
        await Promise.all([
          page.waitForEvent("domcontentloaded"),
          dialog
            .getByRole("button", { name: "Mettre à jour", exact: true })
            .click(),
        ]);
        await wait(page).toHaveURL(address);
      }
      await wait(
        page.getByRole("button", { name: "Vérifier les mises à jour" }),
      ).toBeVisible();
      await page
        .getByRole("button", { name: "Vérifier les mises à jour" })
        .click();
      await wait(
        page.getByText("Application à jour", { exact: true }),
      ).toBeVisible();
    }
    await wait(read).toBeEnabled();
    const pages = 18;
    await wait(page.getByText(new RegExp("\\b" + pages + " pages\\b"))).toHaveCount(2);
    const brand = page.locator("#eden-sidebar a.brand");
    const links = page.locator("#eden-sidebar nav a");
    await wait(brand).toHaveAccessibleName("UFALME Group");
    await verifyPublicLinks(links, "fr", wait);
    if (step !== "before") {
      const current = await page.evaluate(async (base) => {
        const keys = await caches.keys();
        const manifest = await (await fetch(new URL("manifest.webmanifest", base))).json();
        const stored = await Promise.all(manifest.icons.map(async (icon) =>
          !!(await caches.match(new URL(icon.src, base)))));
        return { keys, stored, icons: manifest.icons.map((icon) => icon.src) };
      }, base);
      assert.ok(current.keys.includes("eden-public:" + scope + ":v9"));
      assert.ok(!current.keys.includes("eden-public:" + scope + ":v8"));
      assert.deepEqual(current.stored, [true, true, true, true]);
      assert.ok(current.icons.every((src) => src.endsWith("?v=ufalme-2")));
      console.log("Updated icon cache OK", current.icons.length);
    }
    await wait(dialog).toBeHidden();
    await page.screenshot({
      path: root + "/" + step + "-fr.png",
      animations: "disabled",
    });
    console.log(
      "Public manual, " + pages + " pages in both languages, links:",
      await links.count(),
    );
  } finally {
    await context.close();
  }
}
if (phase === "after") await run("unconfirmed");
await run(phase);
if (phase === "after") await run("reopen");
