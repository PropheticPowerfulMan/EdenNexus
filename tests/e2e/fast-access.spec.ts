import { expect, test, type Page } from '@playwright/test';

const signIn = (page: Page) =>
  page.locator('.topbar').getByRole('button', { name: 'Sign in', exact: true });

async function holdSession(page: Page, signedIn: boolean) {
  const endpoint = '**/api/v1/auth/me/';
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route(endpoint, async route => {
    await gate;
    await route.fulfill(signedIn
      ? { json: { id: 'test-member', display_name: 'Example Reader', email: 'reader@example.test', locale: 'en' } }
      : { status: 403, json: { detail: 'Anonymous visitor' } });
  });
  const checking = page.waitForRequest(endpoint);
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await checking;
  return async () => {
    const response = page.waitForResponse(endpoint);
    release();
    expect((await response).status()).toBe(signedIn ? 200 : 403);
  };
}

test('sign-in is editable before session lookup completes and clears fields when closed', async ({ page }) => {
  // Test the normal animation setting even when the project defaults to reduced motion.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const finishLookup = await holdSession(page, false);
  const dialog = page.getByRole('dialog');
  const email = dialog.getByLabel('Email', { exact: true });
  const password = dialog.getByLabel('Password', { exact: true });
  try {
    await signIn(page).click();
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveCSS('animation-name', 'none');
    await expect(page.locator('.dialog-overlay')).toHaveCSS('backdrop-filter', 'none');
    await expect(email).toBeEditable();
    await expect(password).toBeEditable();
    await email.fill('visitor@example.test');
    await password.fill('unused example input');
  } finally {
    await finishLookup();
  }
  await expect(email).toHaveValue('visitor@example.test');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await signIn(page).click();
  await expect(email).toHaveValue('');
  await expect(password).toHaveValue('');
});

test('a late authenticated session closes a guest sign-in dialog', async ({ page }) => {
  const finishLookup = await holdSession(page, true);
  const dialog = page.getByRole('dialog');
  try {
    await signIn(page).click();
    await expect(dialog.getByLabel('Email', { exact: true })).toBeEditable();
  } finally {
    await finishLookup();
  }
  await expect(dialog).toBeHidden();
  await expect(page.locator('.topbar').getByRole('link', { name: /Example Reader/ })).toBeVisible();
  await expect(signIn(page)).toHaveCount(0);
});

test('the header offers installation instructions separately from sign-in on mobile and desktop', async ({ page }) => {
  await page.addInitScript(() => {
    window.addEventListener('beforeinstallprompt', event => {
      event.preventDefault();
      event.stopImmediatePropagation();
    }, true);
  });
  await page.goto('/');
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 820 });
    const install = page.locator('.topbar [data-install-app]');
    await expect(install).toBeInViewport({ ratio: 1 });
    await expect(signIn(page)).toBeInViewport({ ratio: 1 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await install.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(/install/i);
    await expect(dialog.locator('input')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(signIn(page)).toBeVisible();
  }
});
