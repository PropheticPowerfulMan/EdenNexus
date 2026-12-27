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

test('a publication from the next page opens its own reading and HTTPS link', async ({page}) => {
  await page.route('**/api/v1/resources/**', route => {
    const second = new URL(route.request().url()).searchParams.get('page') === '2';
    const title = second ? 'Reading two' : 'Reading one';
    return route.fulfill({json:{
      count:2, next:second ? null : '/api/v1/resources/?page=2', previous:null,
      results:[{id:second ? 'second' : 'first', title, title_fr:title, kind:'reading',
        description:title, body:second ? 'Source https://example.org/reading-two.' : 'First body',
        license:'CC0',author:'Test'}]
    }});
  });
  await page.goto('/library');
  await page.locator('.catalogue-more button').click();
  await page.locator('.resource-card').filter({hasText:'Reading two'}).getByRole('button',{name:'Read resource'}).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Reading two');
  await expect(dialog.locator('a.reading-url')).toHaveAttribute('href','https://example.org/reading-two');
});
