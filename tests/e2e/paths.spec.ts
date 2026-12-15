import { expect, test } from '@playwright/test';

test('published learning paths work in both languages on a narrow viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/courses/learning-how-to-learn');
  const path = page.getByRole('navigation', { name: 'Learning path', exact: true });
  const next = path.getByRole('link', { name: /The art of purposeful teaching/ });
  await expect(next).toHaveAttribute('href', /\/courses\/the-art-of-teaching\/?$/);
  await next.click();
  await expect(page).toHaveURL(/\/courses\/the-art-of-teaching\/?$/);
  await expect(path.getByRole('link', { name: /Learning how to learn/ })).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('button', { name: 'EN · Switch to French', exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  const localized = page.getByRole('navigation', { name: 'Parcours de formation' });
  await expect(localized.getByRole('link', { name: /Apprendre à apprendre/ })).toBeVisible();
  expect(await localized.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
});
