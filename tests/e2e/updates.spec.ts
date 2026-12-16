import { expect, test, type Page, type Request } from '@playwright/test';

// Exercise the update UI without installing a worker or changing a deployment.
test.use({ serviceWorkers: 'block' });

test('a returning browser must confirm a new release even after a cold start', async ({page}) => {
  const key = 'eden:accepted-release:/';
  const url = '/manual?test=returning#main-content';
  await page.goto(url);
  const original = page.url();
  const check = page.getByRole('button', {name:'Check for updates'});
  const upToDate = page.getByText('App is up to date', {exact:true});
  await check.click();
  await expect(upToDate).toBeVisible();
  const version = await page.evaluate(key => localStorage.getItem(key),key);
  expect(version).toMatch(/^[a-f0-9]{64}$/);
  const older = version === 'd'.repeat(64) ? 'c'.repeat(64) : 'd'.repeat(64);
  await page.evaluate(({key,older})=>{
    localStorage.setItem(key,older);
    localStorage.setItem(key+'EdenNexus/',older);
  },{key,older});
  await page.reload();
  const dialog = page.getByRole('dialog', {name:'Update required'});
  await expect(dialog).toBeVisible();
  await page.reload();
  await expect(dialog).toBeVisible();
  expect(await page.evaluate(key=>localStorage.getItem(key),key)).toBe(older);
  await Promise.all([
    page.waitForEvent('domcontentloaded'),
    dialog.getByRole('button',{name:'Update now'}).click(),
  ]);
  await expect.poll(()=>page.evaluate(key=>localStorage.getItem(key),key)).toBe(version);
  await expect(page).toHaveURL(original);
  await page.reload();
  await check.click();
  await expect(upToDate).toBeVisible();
  await expect(dialog).toBeHidden();
  expect(await page.evaluate(key=>localStorage.getItem(key+'EdenNexus/'),key)).toBe(older);
});

type Scenario = 'current' | 'updated' | 'other-scope' | 'offline';

async function openLibrary(page: Page, baseURL: string | undefined, french = false) {
  const origin = new URL(baseURL!);
  if (origin.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname)) {
    throw new Error('Update tests require a local HTTP preview.');
  }
  const versionUrl = new URL('/app-version.json', origin);
  const response = await page.request.get(versionUrl.href, { maxRedirects: 0 });
  expect(response.status()).toBe(200);
  const current = await response.json();
  expect(current).toMatchObject({
    app: 'eden-nexus',
    scope: '/',
    version: expect.stringMatching(/^[0-9a-f]{64}$/),
  });
  const changed = { ...current, version: current.version === 'f'.repeat(64) ? 'e'.repeat(64) : 'f'.repeat(64) };
  let scenario: Scenario = 'current';
  let documents = 0;
  const isLocalRead = (request: Request) =>
    request.method() === 'GET' && new URL(request.url()).origin === origin.origin;
  const isVersion = (request: Request) =>
    isLocalRead(request) && new URL(request.url()).pathname === versionUrl.pathname;

  await page.route('**/*', async (route) => {
    const request = route.request();
    if (!isLocalRead(request)) return route.abort('blockedbyclient');
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) {
      documents += 1;
      // The refresh loads the unchanged local bundle. Restore its actual version
      // before scripts execute, and bound any accidental automatic reload loop.
      scenario = 'current';
      if (documents > 2) return route.abort('blockedbyclient');
    }
    await route.continue();
  });
  await page.route('**/app-version.json*', async (route) => {
    if (!isVersion(route.request())) return route.abort('blockedbyclient');
    if (scenario === 'offline') return route.abort('internetdisconnected');
    const release = scenario === 'current' ? current : changed;
    await route.fulfill({
      json: scenario === 'other-scope' ? { ...release, scope: '/another-project/' } : release,
      headers: { 'Cache-Control': 'no-store', 'X-Test-Scenario': scenario },
    });
  });

  if (french) {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(() => localStorage.setItem('eden-locale', 'fr'));
  }
  const title = page.getByRole('heading', {
    name: french ? 'Une fiche de cours intentionnelle' : 'A purposeful lesson plan',
    exact: true,
  });
  await page.goto('/library?source=update-check#main-content');
  await expect(title).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', french ? 'fr' : 'en');
  await expect(page.getByRole('dialog')).not.toBeVisible();

  async function probe(next: Scenario) {
    scenario = next;
    const checked = next === 'offline'
      ? page.waitForEvent('requestfailed', isVersion)
      : page.waitForResponse((reply) =>
          isVersion(reply.request()) && reply.headers()['x-test-scenario'] === next,
        ).then((reply) => reply.finished());
    await Promise.all([checked, page.evaluate(() => { window.dispatchEvent(new Event('online')); })]);
    // Let the fetch continuation and any React commit run before negative assertions.
    await page.evaluate(() => new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    ));
  }
  return { probe, title, documents: () => documents, disconnect: () => { scenario = 'offline'; } };
}

test('a mandatory update resists dismissal and refreshes the active URL exactly once', async ({
  page,
  baseURL,
}) => {
  const preview = await openLibrary(page, baseURL);
  const originalURL = page.url();
  await preview.probe('updated');
  const dialog = page.getByRole('dialog', { name: 'Update required', exact: true });
  const update = dialog.getByRole('button', { name: 'Update now', exact: true });
  await expect(update).toBeVisible();
  await expect(page.locator('main')).toBeAttached();
  expect(await page.locator('main').evaluate((node) => Boolean(node.closest('[aria-hidden="true"]')))).toBe(true);
  await page.keyboard.press('Tab');
  await expect(update).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  const rect = await dialog.boundingBox();
  expect(rect && (rect.x > 2 || rect.y > 2)).toBeTruthy();
  await page.mouse.click(2, 2);
  await expect(update).toBeVisible();
  expect(preview.documents()).toBe(1);

  await Promise.all([page.waitForEvent('domcontentloaded'), update.click()]);
  await expect(preview.title).toBeVisible();
  await expect(page).toHaveURL(originalURL);
  await preview.probe('current');
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await expect(page).toHaveURL(originalURL);
  expect(preview.documents()).toBe(2);
});

test('wrong scope and an unavailable version endpoint leave the library usable', async ({
  page,
  baseURL,
}) => {
  const preview = await openLibrary(page, baseURL);
  for (const scenario of ['other-scope', 'offline'] as const) {
    await preview.probe(scenario);
    await expect(page.getByRole('dialog')).not.toBeVisible();
    await expect(preview.title).toBeVisible();
    expect(preview.documents()).toBe(1);
  }
  await preview.probe('updated');
  await expect(page.getByRole('dialog', { name: 'Update required', exact: true })).toBeVisible();
});

test('the mobile update dialog offers its mandatory action in French', async ({ page, baseURL }) => {
  const preview = await openLibrary(page, baseURL, true);
  await preview.probe('updated');
  const dialog = page.getByRole('dialog', { name: 'Mise à jour obligatoire', exact: true });
  const update = dialog.getByRole('button', { name: 'Mettre à jour', exact: true });
  await expect(update).toBeInViewport();
  await expect(update).toBeEnabled();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  expect(preview.documents()).toBe(1);
});

test('a failed update keeps edited fields in memory and offers a retry', async ({ page, baseURL }) => {
  const preview = await openLibrary(page, baseURL);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  const email = page.locator('form input[type="email"]');
  await email.fill('fictional@example.test');
  await preview.probe('updated');
  const dialog = page.getByRole('dialog', { name: 'Update required', exact: true });
  const action = dialog.getByRole('button', { name: 'Update now', exact: true });
  await expect(action).toBeDisabled();
  await dialog.getByRole('checkbox').check();
  await expect(action).toBeEnabled();
  preview.disconnect();
  await action.click();
  await expect(dialog.getByRole('button', { name: 'Try again' })).toBeEnabled();
  await dialog.getByRole('button', { name: /Finish saving/ }).click();
  await expect(email).toHaveValue('fictional@example.test');
  await page.getByRole('button', { name: 'Return to update' }).click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: /Finish saving/ })).toHaveCount(0);
  expect(preview.documents()).toBe(1);
});
