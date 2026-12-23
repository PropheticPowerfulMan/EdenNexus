import { expect, test } from "@playwright/test";

test("Contact validates and prepares a draft without opening an email client", async ({
  page,
}) => {
  // Capture the test draft in memory. Never touch the system clipboard.
  let copied = "";
  await page.exposeFunction("captureDraft", (text: string) => {
    copied = text;
  });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: (text: string) => Reflect.get(window, "captureDraft")(text),
      },
    });
  });
  await page.goto("/contact");
  const prepare = page.getByRole("button", { name: "Prepare message" });
  await prepare.click();
  await expect(page.locator("main").getByRole("alert")).toHaveCount(2);
  const subject = "Faith & creativity + publishing";
  const body = "How can I contribute to a workshop?\nI can share lesson plans.";
  await page.getByLabel("Subject", { exact: true }).fill(subject);
  const message = page.getByLabel("Message", { exact: true });
  await message.fill(body);
  await prepare.click();
  const review = page.getByRole("dialog", { name: "Review your message" });
  const link = review.getByRole("link", { name: "Open email app" });
  await expect(link).toHaveAttribute("href", /^mailto:/);
  const draft = new URL((await link.getAttribute("href"))!);
  expect(draft.searchParams.get("subject")).toBe(subject);
  expect(draft.searchParams.get("body")).toBe(body.replace("\n", "\r\n"));
  await review.getByRole("button", { name: "Copy", exact: true }).click();
  await expect(review.getByRole("status")).toHaveText("Message copied.");
  expect(copied).toBe(subject + "\n\n" + body);
  await review.getByRole("button", { name: "Edit message" }).click();
  await expect(review).toBeHidden();
  await expect(message).toHaveValue(body);
});

test("the French calendar opens a historical record and keeps guests read-only", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem("eden-locale", "fr"));
  await page.goto("/");
  await expect(page.locator("main img[src$='kingdom.webp']")).toBeVisible();
  await expect(page.locator("main")).toContainText("Matthieu 13:31–32");
  await page.getByRole("link", { name: "Tout le calendrier" }).click();
  const countries = page.locator("main button[aria-pressed]");
  await expect(countries).toHaveCount(55);
  await page.getByLabel("Rechercher un pays").fill("CD");
  await expect(countries).toHaveCount(1);
  await countries.first().click();
  await expect(page).toHaveURL(/country=CD/);
  await expect(page.locator("#record")).toContainText("30 juin 1960");
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Ajouter un rappel annuel" }).click(),
  ]);
  expect(file.suggestedFilename()).toBe("UFALME-CD.ics");
  await page.getByRole("link", { name: "Activités associatives" }).click();
  await expect(page.locator("main")).toContainText(
    "Créez un compte avant de participer",
  );
  await expect(page.locator("main")).toContainText("Ottawa");
  await expect(page.locator("main textarea")).toHaveCount(0);
  await expect(page.locator("main")).toContainText(
    "Lettre d’information et rappels",
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
test("adult registration opens a moderated submission and independent newsletter opt-out", async ({
  page,
}) => {
  await page.goto("/forum?country=CD");
  await page.getByRole("button", { name: "Create my account" }).click();
  const auth = page.getByRole("dialog");
  await auth.getByLabel("Full name", { exact: true }).fill("Test participant");
  await auth
    .getByLabel("Email", { exact: true })
    .fill("participant-" + crypto.randomUUID() + "@example.test");
  await auth
    .getByLabel("Password", { exact: true })
    .fill(crypto.randomUUID() + "Aa!");
  await auth
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await expect(auth).toBeHidden();
  await page.getByLabel("Discussion title").fill("A public debate");
  await page
    .getByLabel("Your contribution")
    .fill("How could libraries document the next debate?");
  await page.getByLabel("I confirm I am 18 or older.").check();
  await page.getByRole("button", { name: "Submit for review" }).click();
  await expect(page.locator("main")).toContainText("awaiting review");
  const form = page.locator("#subscriptions");
  const newsletter = form.getByLabel("Send me the UFALME newsletter");
  await newsletter.check();
  await form.getByLabel("I confirm I am 18 or older.").check();
  await form.getByRole("button", { name: "Save preferences" }).click();
  await expect(form).toContainText("Preferences saved.");
  await page.reload();
  await expect(newsletter).toBeChecked();
  await newsletter.uncheck();
  await form.getByRole("button", { name: "Save preferences" }).click();
  await expect(form).toContainText("Preferences saved.");
  await page.reload();
  await expect(newsletter).not.toBeChecked();
});
