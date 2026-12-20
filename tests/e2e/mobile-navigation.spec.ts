import { expect, test, type Page } from '@playwright/test';

test.use({ hasTouch: true, isMobile: true });

async function expectNoOverflow(page: Page) {
  // A mobile browser can zoom the whole document out to fit overflowing
  // content. In that case innerWidth and scrollWidth both exceed the device.
  expect(await page.evaluate(() => window.innerWidth)).toBe(page.viewportSize()?.width);
  const overflow = await page.evaluate(() => {
    const root = document.documentElement;
    return root.scrollWidth - root.clientWidth;
  });
  expect(overflow, 'horizontal document overflow in CSS pixels').toBeLessThanOrEqual(0);
}

async function expectPinnedBar(page: Page) {
  // Measure before tapping. Playwright would scroll an off-screen button back into view.
  const bar = page.locator('header.topbar');
  await expect(bar).toBeInViewport({ ratio: 0.99 });
  expect(await bar.evaluate((element) => Math.abs(element.getBoundingClientRect().top))).toBeLessThanOrEqual(1);
  await expect(bar.locator('.language-button')).toBeInViewport({ ratio: 0.99 });
  await expectNoOverflow(page);
}

async function scrollHome(page: Page, french = false) {
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Learning how to learn', exact: true })).toBeVisible();
  if (french) {
    await page.getByRole('button', { name: 'EN · Switch to French' }).tap();
    await expect(page.getByRole('button', { name: 'Ouvrir la navigation' })).toBeVisible();
  }
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await expectPinnedBar(page);
  const depth = await page.evaluate(() => {
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
    return window.scrollY;
  });
  expect(depth).toBeGreaterThan(300);
  await expectPinnedBar(page);
  return depth;
}

for (const { width, height, french } of [
  { width: 320, height: 568, french: true },
  { width: 390, height: 844, french: false },
  { width: 760, height: 390, french: true },
]) {
  test.describe(`touch drawer at ${width}×${height}`, () => {
    test.use({ viewport: { width, height }, reducedMotion: french ? 'reduce' : 'no-preference' });

    test('opens after scrolling, restores focus and reading position, then navigates', async ({ page }) => {
      const depth = await scrollHome(page, french);
      const menu = page.locator('.mobile-menu');
      const sidebar = page.locator('#eden-sidebar');
      await expect(menu).toHaveAttribute('aria-controls', 'eden-sidebar');
      await expect(menu).toBeInViewport({ ratio: 0.99 });
      await menu.tap();
      await expect(menu).toHaveAttribute('aria-expanded', 'true');
      await expect(sidebar.locator('.drawer-close')).toBeFocused();
      const journal = sidebar.getByRole('link', { name: french ? 'Journal privé' : 'Private journal' });
      await journal.scrollIntoViewIfNeeded();
      await journal.focus();
      await expect(journal).toBeInViewport();
      await expectNoOverflow(page);
      await page.keyboard.press('Escape');
      await expect(sidebar).toBeHidden();
      await expect(menu).toHaveAttribute('aria-expanded', 'false');
      await expect(menu).toBeFocused();
      await expectPinnedBar(page);
      expect(Math.abs((await page.evaluate(() => window.scrollY)) - depth)).toBeLessThanOrEqual(1);

      await menu.press('Enter');
      await sidebar.getByRole('link', { name: french ? 'Bibliothèque' : 'Digital library' }).tap();
      await expect(page).toHaveURL(/\/library\/?$/);
      await expect(sidebar).toBeHidden();
      await expect(menu).toHaveAttribute('aria-expanded', 'false');
      await expect(page.getByRole('heading', { level: 1 })).toBeInViewport();
      await expectPinnedBar(page);
    });
  });
}

test.describe('tablet with a persistent sidebar', () => {
  test.use({ viewport: { width: 820, height: 900 } });

  test('keeps the collapse control and icon links usable after scrolling', async ({ page }) => {
    await scrollHome(page);
    const toggle = page.getByRole('button', { name: 'Collapse navigation' });
    await expect(toggle).toBeInViewport({ ratio: 0.99 });
    await toggle.tap();
    await expect(page.getByRole('button', { name: 'Expand navigation' })).toBeInViewport();
    await expectPinnedBar(page);
    const library = page.locator('#eden-sidebar').getByRole('link', { name: 'Digital library' });
    await expect(library).toBeInViewport();
    await library.tap();
    await expect(page).toHaveURL(/\/library\/?$/);
    await expect(library).toHaveAttribute('aria-current', 'page');
    await expectPinnedBar(page);
  });
});
