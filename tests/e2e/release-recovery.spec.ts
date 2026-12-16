import { expect, test, type Page } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

const acceptedKey = 'eden:accepted-release:/';
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Update required', exact: true });
const accepted = (page: Page) => page.evaluate(key => localStorage.getItem(key), acceptedKey);
const reconnect = (page: Page) => page.evaluate(() => { window.dispatchEvent(new Event('online')); });

async function release(page: Page, baseURL: string | undefined) {
  const endpoint = new URL('/app-version.json', baseURL);
  if (endpoint.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(endpoint.hostname)) {
    throw new Error('Release tests require a local HTTP preview.');
  }
  const response = await page.request.get(endpoint.href, { maxRedirects: 0 });
  expect(response.status()).toBe(200);
  const current: { app: string; scope: string; version: string } = await response.json();
  expect(current).toMatchObject({
    app: 'eden-nexus', scope: '/', version: expect.stringMatching(/^[a-f0-9]{64}$/),
  });
  const matches = (url: URL) => url.origin === endpoint.origin && url.pathname === endpoint.pathname;
  const [previous, next] = ['a', 'b', 'c'].map(c => c.repeat(64))
    .filter(version => !current.version.startsWith(version.slice(0, 8)));
  return { current, matches, previous, next };
}

async function returningProfile(page: Page, previous: string) {
  // Seed only the first visit. A successful confirmation must survive reload.
  await page.addInitScript(({ key, previous }) => {
    if (localStorage.getItem(key) === null) localStorage.setItem(key, previous);
  }, { key: acceptedKey, previous });
}

test('a copied refresh URL cannot confirm an update and the manual returns to the same chapter', async ({
  page, baseURL,
}) => {
  const { current, previous } = await release(page, baseURL);
  await returningProfile(page, previous);
  const bookmark = '#guide=fr-3-text-z125';
  const refresh = current.version + '-' + Date.now();
  await page.goto('/manual?source=bookmark&__eden_refresh=' + refresh + bookmark);
  await expect(dialog(page)).toBeVisible();
  expect(await accepted(page)).toBe(previous);
  const clean = new URL(page.url());
  expect(clean.search).toBe('?source=bookmark');
  expect(clean.hash).toBe(bookmark);
  await Promise.all([
    page.waitForEvent('domcontentloaded'),
    dialog(page).getByRole('button', { name: 'Update now' }).click(),
  ]);
  await expect.poll(() => accepted(page)).toBe(current.version);
  await expect(page).toHaveURL(clean.href);
  const reader = page.getByRole('region', {name:'Online reader'});
  await expect(reader.getByLabel('Choose a page')).toHaveValue('3');
  await expect(reader.getByLabel('Manual language')).toHaveValue('fr');
  await expect(reader.getByRole('button', { name: 'Reset zoom' })).toHaveText('125%');
  await expect(reader.getByRole('heading')).toBeVisible();
  await reader.getByRole('button', { name: 'Close reader' }).click();
  clean.hash = '';
  await expect(page).toHaveURL(clean.href);
});

test('confirming the running release unlocks the other tab without reloading it', async ({
  page, context, baseURL,
}) => {
  const { current, previous } = await release(page, baseURL);
  await returningProfile(page, previous);
  await page.goto('/manual?tab=passive#main-content');
  await expect(dialog(page)).toBeVisible();
  const address = page.url();
  let reloads = 0;
  page.on('request', request => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) reloads++;
  });

  const active = await context.newPage();
  await active.goto('/manual?tab=active');
  await expect(dialog(active)).toBeVisible();
  expect(await accepted(active)).toBe(previous);
  await Promise.all([
    active.waitForEvent('domcontentloaded'),
    dialog(active).getByRole('button', { name: 'Update now' }).click(),
  ]);
  await expect.poll(() => accepted(active)).toBe(current.version);
  await expect(dialog(active)).toBeHidden();
  await page.bringToFront();
  await expect(dialog(page)).toBeHidden();
  await page.getByRole('button', { name: 'Check for updates' }).click();
  await expect(page.getByText('App is up to date', { exact: true })).toBeVisible();
  await expect(page).toHaveURL(address);
  expect(reloads).toBe(0);
});

test('a newer release replaces the pending version while the dialog remains mandatory', async ({
  page, baseURL,
}) => {
  const { current, matches, previous, next } = await release(page, baseURL);
  await returningProfile(page, previous);
  await page.goto('/manual');
  const prompt = dialog(page);
  await expect(prompt).toContainText('Version ' + current.version.slice(0, 8));

  // The running bundle is now stale. Keep the previous acceptance until
  // the requested version is actually loaded.
  await page.route(matches, route => route.fulfill({ json: { ...current, version: next } }));
  await reconnect(page);
  await expect(prompt).toContainText('Version ' + next.slice(0, 8));
  await page.keyboard.press('Escape');
  await expect(prompt.getByRole('button', { name: 'Update now' })).toBeEnabled();
  expect(await accepted(page)).toBe(previous);
});

test('a malformed or unreachable release leaves the manual usable until a valid response arrives', async ({
  page, baseURL,
}) => {
  const { current, matches, previous } = await release(page, baseURL);
  await returningProfile(page, previous);
  let offline = false;
  await page.route(matches, route => offline
    ? route.abort('internetdisconnected')
    : route.fulfill({ json: { ...current, version: 'invalid' } }));
  await page.goto('/manual');
  const check = page.getByRole('button', { name: 'Check for updates' });
  const unavailable = page.getByText('Could not check. Try again online.', { exact: true });
  await check.click();
  await expect(unavailable).toBeVisible();
  await expect(dialog(page)).toBeHidden();
  expect(await accepted(page)).toBe(previous);

  offline = true;
  await Promise.all([
    page.waitForEvent('requestfailed', request => matches(new URL(request.url()))),
    check.click(),
  ]);
  await expect(check).toBeEnabled();
  await expect(unavailable).toBeVisible();
  await expect(dialog(page)).toBeHidden();
  expect(await accepted(page)).toBe(previous);

  await page.unroute(matches);
  await reconnect(page);
  await expect(dialog(page)).toContainText('Version ' + current.version.slice(0, 8));
  expect(await accepted(page)).toBe(previous);
});
