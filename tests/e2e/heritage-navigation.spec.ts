import { test, expect } from '@playwright/test';

test('French heritage works with an empty article catalogue and keeps its language', async ({page}) => {
  await page.addInitScript(() => localStorage.setItem('eden-locale','fr'));
  await page.route('**/api/v1/heritage/', route => route.fulfill({
    json:{ count:0, next:null, previous:null, results:[] }
  }));
  await page.goto('/heritage');
  const periods = page.getByRole('combobox', {name:'Toutes les périodes'});
  await expect(periods).toBeVisible();
  const countries = page.locator('.country-history a');
  const total = await countries.count();
  expect(total).toBeGreaterThan(50);
  await periods.selectOption('1960');
  await expect(countries.first()).toContainText('1960');
  expect(await countries.count()).toBeLessThan(total);
  await page.locator('.global-search input').fill('cameroun');
  await expect(countries).toHaveCount(1);
  await page.getByRole('button', {name:'Réinitialiser les filtres'}).click();
  await expect(countries).toHaveCount(total);
  await page.evaluate(() => {
    const observer = new MutationObserver(() => {
      if (document.querySelector('aside nav')?.textContent?.includes('Home'))
        document.documentElement.dataset.localeFlash = 'yes';
    });
    observer.observe(document.body,{subtree:true,childList:true,characterData:true});
  });
  await countries.filter({hasText:'Cameroun'}).click();
  await expect(page.locator('#record h2')).toHaveText('Cameroun');
  await expect(page.locator('html')).not.toHaveAttribute('data-locale-flash','yes');
});
