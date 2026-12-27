import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

async function audit(page: Page, step: string) {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  // Report selectors and rules only. Never persist the page or its form data.
  for (const issue of violations) {
    const seen = new Set<string>();
    for (const node of issue.nodes) {
      const detail = node.failureSummary || '';
      if (seen.has(detail)) continue;
      seen.add(detail);
      console.log('AXE', step, issue.id, node.target.join(' '), detail.replace(/\s+/g, ' ').slice(0, 275));
    }
  }
  expect.soft(violations.map(result => result.id), step).toEqual([]);
}

test('accessibility of discovery, account dialog and bilingual library at two sizes', async ({ page }) => {
  await page.addInitScript(() => { if (!localStorage.getItem('eden-theme')) localStorage.setItem('eden-theme','light'); });
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Learning how to learn', exact: true })).toBeVisible();
  await audit(page, 'discovery');
  await page.getByRole('button', { name: 'Sign in', exact: true }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await audit(page, 'sign-in');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.goto('/library');
  await expect(page.getByRole('heading', { name: 'Historical source log' })).toBeVisible();
  await audit(page, 'library');
  await page.locator('#eden-sidebar [data-eden-setting="theme"]').click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => localStorage.setItem('eden-locale', 'fr'));
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('main article').first()).toBeVisible();
  await audit(page, 'mobile-fr-dark');
  await page.goto('/manual');
  await expect(page.locator('main a[download]').first()).toBeVisible();
  await audit(page, 'manual-fr');
  const open = page.getByRole('button', { name: 'Lire en ligne · Français', exact: true });
  await open.click();
  const dialog = page.getByRole('dialog', { name: 'Lecteur en ligne', exact: true });
  const reader = dialog.getByRole('region', { name: 'Lecteur en ligne', exact: true });
  await expect(reader.locator('[data-scroll="paper"] img')).toBeVisible();
  await expect(dialog.getByRole('link', { name: 'Ouvrir dans un nouvel onglet' })).toBeInViewport();
  await expect(dialog.getByRole('button', { name: 'Fermer le lecteur' })).toBeInViewport();
  await audit(page, 'reader-fr-mobile-dark');
  await reader.getByRole('button', { name: 'Texte', exact: true }).click();
  await expect(reader.getByRole('article').getByRole('heading')).toHaveText('Manuel d’utilisation');
  await audit(page, 'reader-text-fr-mobile-dark');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(open).toBeFocused();
});
