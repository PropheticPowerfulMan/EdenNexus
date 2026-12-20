import assert from "node:assert/strict";

// Exercise the actual exported CSS and JS, including the GitHub Pages base path.
export async function verifyMobileBar(page, wait, capture) {
  const original = page.viewportSize();
  const root = page.locator("html");
  const header = page.locator(".topbar");
  const opener = header.locator(".mobile-menu");
  const language = header.locator(".language-button");
  const sidebar = page.locator("#eden-sidebar");
  const close = sidebar.locator(".drawer-close");
  const lowData = sidebar.locator('[data-eden-setting="lowData"]');
  const scrollTo = async (top) =>
    page.evaluate((top) => {
      window.scrollTo({ top, behavior: "instant" });
      return window.scrollY;
    }, top);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const position = await scrollTo(640);
  assert.ok(position > 500);
  await wait(header).toHaveAttribute("data-scrolled", "");
  await wait(header).toHaveCSS("position", "sticky");
  assert.equal((await header.boundingBox()).y, 0);
  assert.ok(
    (await header.locator(".scroll-indicator").boundingBox()).width > 0,
  );
  await wait(opener).toBeInViewport({ ratio: 0.99 });
  await wait(header.locator(".global-search")).toBeInViewport({ ratio: 0.99 });
  await capture("mobile-fixed");

  await opener.click();
  await wait(close).toBeFocused();
  await wait(page.locator(".main-shell")).toHaveAttribute("inert", "");
  await page.keyboard.press("Shift+Tab");
  await wait(sidebar.locator("a[href],button:enabled").last()).toBeFocused();
  await page.keyboard.press("Tab");
  await wait(close).toBeFocused();
  await capture("mobile-drawer");
  await close.click();
  await wait(opener).toBeFocused();
  assert.ok(
    Math.abs((await page.evaluate(() => window.scrollY)) - position) <= 1,
  );

  // Observe the actual CSS animation, including its origin, without sleeping.
  await language.evaluate((button) => {
    button.addEventListener("animationstart", (event) => {
      if (
        event.pseudoElement === "::before" &&
        event.animationName.startsWith("eden-wave-")
      ) {
        button.dataset.observedWave = button.style.getPropertyValue("--tap-x");
      }
    });
  });
  await language.click({ position: { x: 8, y: 20 } });
  await wait(root).toHaveAttribute("lang", "fr");
  await wait(language).toHaveAttribute("data-observed-wave", /%$/);
  assert.ok(parseFloat(await language.getAttribute("data-observed-wave")) < 40);
  await language.press("Enter");
  await wait(root).toHaveAttribute("lang", "en");
  await wait(language).toHaveAttribute("data-observed-wave", "50%");
  await wait(language).not.toHaveAttribute("data-eden-press", /.+/);

  await opener.click();
  await lowData.click();
  await wait(root).toHaveAttribute("data-low-data", "true");
  await close.click();
  await language.click();
  await wait(root).toHaveAttribute("lang", "fr");
  assert.equal(await language.getAttribute("data-eden-press"), null);
  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 650 });
    const filters = page.locator(".catalog-tabs button");
    await wait(filters).toHaveCount(4);
    const measurement = await filters.evaluateAll((buttons) => ({
      page: document.documentElement.scrollWidth,
      visible: document.documentElement.clientWidth,
      inside: buttons.every((button) => {
        const rect = button.getBoundingClientRect();
        return (
          rect.left >= 0 &&
          rect.right <= document.documentElement.clientWidth &&
          rect.height >= 44
        );
      }),
    }));
    assert.equal(measurement.page, measurement.visible, "Overflow at " + width);
    assert.ok(measurement.inside, "French filter outside viewport at " + width);
  }
  const tabs = page.locator(".catalog-tabs");
  await tabs.evaluate((el) =>
    el.scrollIntoView({ block: "start", behavior: "instant" }),
  );
  assert.ok(
    (await tabs.boundingBox()).y >= (await header.boundingBox()).height,
  );
  await tabs.getByRole("button", { name: "Patrimoine africain" }).click();
  await wait(
    tabs.getByRole("button", { name: "Patrimoine africain" }),
  ).toHaveAttribute("aria-pressed", "true");
  await capture("mobile-catalog-fr");
  await tabs.getByRole("button", { name: "Tous les cours" }).click();
  await opener.click();
  await lowData.click();
  await wait(root).not.toHaveAttribute("data-low-data", "true");
  await close.click();

  await page.emulateMedia({ reducedMotion: "reduce" });
  await language.click();
  await wait(root).toHaveAttribute("lang", "en");
  assert.equal(await language.getAttribute("data-eden-press"), null);
  await page.setViewportSize({ width: 740, height: 375 });
  await scrollTo(840);
  await wait(header).toBeInViewport({ ratio: 0.99 });
  assert.ok((await header.boundingBox()).height <= 64);
  await opener.click();
  await sidebar.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await wait(close).toBeInViewport({ ratio: 0.99 });
  await wait(lowData).toBeInViewport({ ratio: 0.99 });
  await capture("mobile-landscape");
  await page.keyboard.press("Escape");
  await wait(opener).toBeFocused();
  await scrollTo(0);
  await page.setViewportSize(original);
  console.log(
    "Mobile bar, drawer focus, landscape, touch waves and motion preferences verified",
  );
}
