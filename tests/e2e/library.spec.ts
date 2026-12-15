import { expect, test } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";

test.use({ trace: "off", screenshot: "off", video: "off" });

test("a reader saves a bookmark and an encrypted note, then removes them independently", async ({
  page,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const target = new URL(baseURL!);
  if (
    target.protocol !== "http:" ||
    !["localhost", "127.0.0.1", "[::1]"].includes(target.hostname)
  ) {
    throw new Error(
      "Use a disposable loopback server for private reading tests.",
    );
  }
  const account = {
    email: "reader-" + randomBytes(12).toString("hex") + "@example.test",
    display_name: "Library test reader",
    password: randomBytes(24).toString("hex") + "Aa!",
  };
  for (let attempt = 0; attempt < 2; attempt++) {
    const csrf = await page.request.get("/api/v1/auth/csrf/");
    const reply = await page.request.post("/api/v1/auth/register/", {
      headers: { "X-CSRFToken": (await csrf.json()).csrfToken },
      data: account,
    });
    const wait = Number(reply.headers()["retry-after"]);
    if (attempt === 0 && reply.status() === 429 && wait > 0 && wait <= 60) {
      await sleep((wait + 1) * 1000);
      continue;
    }
    expect(reply.status()).toBe(201);
    break;
  }
  await page.goto("/library");
  const resource = page
    .getByRole("article")
    .filter({ hasText: "A purposeful lesson plan" });
  const dialog = page.getByRole("dialog");
  const note = "Use a diagram for this lesson.";
  await resource.getByRole("button", { name: "Add bookmark" }).click();
  await expect(
    resource.getByRole("button", { name: "Remove bookmark" }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "Bookmarks", exact: true }).click();
  await expect(page.getByRole("article")).toHaveCount(1);
  await resource.getByRole("button", { name: "Read resource" }).click();
  await dialog.getByLabel("Private note").fill(note);
  await dialog.getByRole("button", { name: "Save note" }).click();
  await expect(dialog.getByRole("status")).toHaveText("Note saved");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await resource.getByRole("button", { name: "Remove bookmark" }).click();
  await expect(
    page.getByText("Bookmark a resource to find it here."),
  ).toBeVisible();
  await page.reload();
  await page
    .getByRole("button", { name: "EN · Switch to French", exact: true })
    .click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Mes notes", exact: true }).click();
  await expect(page.getByRole("article")).toHaveCount(1);
  await page.getByRole("button", { name: "Lire la ressource" }).click();
  await expect(dialog.getByLabel("Note privée")).toHaveValue(note);
  page.once("dialog", (box) => box.accept());
  await dialog.getByRole("button", { name: "Supprimer la note" }).click();
  await expect(dialog.getByRole("status")).toHaveText("Note supprimée");
  await page.keyboard.press("Escape");
  await expect(
    page.getByText(/Ouvrez une ressource et enregistrez/),
  ).toBeVisible();
});
