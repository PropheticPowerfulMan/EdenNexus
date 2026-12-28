import { expect, test } from '@playwright/test';

test('the installed sidebar shows its version, retries offline checks and confirms a returning release', async ({page,context,baseURL}) => {
  const origin = new URL(baseURL!);
  if (!['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname))
    throw new Error('Run worker tests on an isolated local preview only.');
  const url = '/about?from=sidebar#main-content';
  const release = await (await page.request.get('/app-version.json')).json();
  await page.goto(url);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const sidebar = page.locator('#eden-sidebar [data-release-check]');
  const check = sidebar.getByRole('button', { name:'Check for updates' });
  const status = sidebar.getByRole('status');
  const version = sidebar.locator(':scope > span:last-child');
  await expect(version).toContainText(release.version.slice(0,8));
  await check.click();
  await expect(status).toHaveText('App is up to date');
  await page.getByRole('button', {name:'Collapse navigation'}).click();
  await expect(version).toBeVisible();
  await context.setOffline(true);
  try {
    await check.click();
    await expect(status).toHaveText('Could not check. Try again online.');
    await expect(version).toContainText(release.version.slice(0,8));
  } finally {
    await context.setOffline(false);
  }
  await check.click();
  await expect(status).toHaveText('App is up to date');

  const key = 'eden:accepted-release:/';
  const previous = release.version === 'a'.repeat(64) ? 'b'.repeat(64) : 'a'.repeat(64);
  await page.evaluate(({key,previous}) => localStorage.setItem(key, previous), {key, previous});
  await page.setViewportSize({width:390,height:844});
  await page.getByRole('button',{name:'Open navigation'}).click();
  await check.click();
  const dialog = page.getByRole('dialog',{name:'Update required'});
  await expect(dialog).toBeVisible();
  await expect(page.locator('#eden-sidebar')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  await Promise.all([
    page.waitForEvent('domcontentloaded'),
    dialog.getByRole('button',{name:'Update now'}).click(),
  ]);
  await expect.poll(() => page.evaluate(key=>localStorage.getItem(key), key)).toBe(release.version);
  await expect(page).toHaveURL(new URL(url, origin).href);
  await expect(dialog).toHaveCount(0);
});
