import { expect, test } from '@playwright/test';

test('a guest can open registration directly from About', async ({ page }) => {
  await page.goto('/about');
  await page.getByRole('button', { name: 'Create your free account' }).click();
  await expect(page.getByRole('dialog').getByLabel('Full name')).toBeEditable();
});

test('a pending session and a signed-in member never see registration prompts', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('eden-locale', 'fr'));
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/v1/auth/me/', async route => {
    await pending;
    await route.fulfill({ json: {
      id: 'example-member', display_name: 'Test', email: 'test@example.org', locale: 'fr'
    } });
  });
  await page.route('**/api/v1/participation/preferences/', route => route.fulfill({
    json: { newsletter: false, reminders: false, countries: [], locale: 'fr' }
  }));
  const checking = page.waitForRequest('**/api/v1/auth/me/');
  await page.goto('/about', { waitUntil: 'domcontentloaded' });
  await checking;
  try {
    await expect(page.locator('.free-plan')).toBeVisible();
    await expect(page.locator('.free-plan button')).toHaveCount(0);
  } finally {
    release();
  }
  await expect(page.locator('.free-plan a')).toHaveAttribute('href', '/learn');
  await expect(page.locator('.free-plan')).not.toContainText('Créer votre compte gratuit');

  await page.goto('/forum');
  await expect(page.locator('main input[name="title"]')).toBeVisible();
  await expect(page.locator('main')).not.toContainText(/Créez un compte|Créer mon compte|Créer un compte pour/);

  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Se déconnecter', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Voir le forum', exact: true }).first()).toBeVisible();
  await expect(page.locator('main')).not.toContainText('Créez d’abord un compte');
});
