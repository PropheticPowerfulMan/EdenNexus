import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs/promises';
import { randomBytes, createHash } from 'node:crypto';
import path from 'node:path';

const captures = path.resolve(process.env.EDEN_CAPTURE_DIR || 'docs/screenshots');
const password = randomBytes(20).toString('hex') + 'Aa!';

async function capture(page: Page, name: string) {
  await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);
  await expect(page.locator('main [role="alert"]')).toHaveCount(0);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      [...document.images].filter((image) => image.loading !== 'lazy').map((image) => image.decode()),
    );
  });
  await fs.mkdir(captures, { recursive: true });
  const bytes = await page.screenshot({
    path: path.join(captures, `${name}.png`),
    fullPage: false,
    animations: 'disabled',
  });
  const log = path.join(captures, 'capture-log.jsonl');
  const records = (
    await fs.readFile(log, 'utf-8').catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw error;
      return '';
    })
  )
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as { file: string; [key: string]: unknown });
  const updated = records.filter((row) => row.file !== name + '.png');
  updated.push({
    file: name + '.png',
    url: page.url(),
    capturedAt: new Date().toISOString(),
    viewport: page.viewportSize(),
    sha256: createHash('sha256').update(bytes).digest('hex'),
    kind: 'actual-running-application',
  });
  await fs.writeFile(log, updated.map((row) => JSON.stringify(row)).join('\n') + '\n');
}

async function submitAuth(page: Page, action: 'register' | 'login') {
  const dialog = page.getByRole('dialog');
  const label = action === 'register' ? 'Create account' : 'Sign in';
  const submit = dialog.locator('form').getByRole('button', { name: label, exact: true });
  // Report the failing stage and status without logging credentials, bodies or cookies.
  const [response] = await Promise.all([
    page.waitForResponse((reply) => {
      const path = new URL(reply.url()).pathname;
      if (path === '/api/v1/auth/csrf/') return !reply.ok();
      return path === `/api/v1/auth/${action}/` && reply.request().method() === 'POST';
    }),
    submit.click(),
  ]);
  expect(response.status(), new URL(response.url()).pathname).toBe(action === 'register' ? 201 : 200);
  await expect(dialog).not.toBeVisible();
}

async function register(page: Page, screenshot = true) {
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Create account', exact: true }).click();
  const name = dialog.getByLabel('Full name', { exact: true });
  await expect(name).toBeEditable();
  if (screenshot) await capture(page, 'account-dialog');
  const email = `learner-${randomBytes(10).toString('hex')}@example.test`;
  await name.fill('Demonstration Learner');
  await dialog.getByLabel('Email', { exact: true }).fill(email);
  await dialog.getByLabel('Password', { exact: true }).fill(password);
  await expect(name).toHaveValue('Demonstration Learner');
  await submitAuth(page, 'register');
  return email;
}

async function signIn(page: Page, email: string) {
  await page.getByRole('button', { name: 'Sign in', exact: true }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Email', { exact: true }).fill(email);
  await dialog.getByLabel('Password', { exact: true }).fill(password);
  await submitAuth(page, 'login');
}

test('English learner journey: register, enroll, complete, and verify a certificate', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByRole('navigation').first()).toBeVisible();
  await expect(page.locator('main h1')).toHaveText('Where Faith, Knowledge, and Creativity Meet');
  await expect(page.locator('#eden-sidebar a.brand')).toHaveAccessibleName('UFALME Group');
  await expect(page.getByRole('link', { name: 'Learning how to learn', exact: true })).toBeVisible();
  await capture(page, 'home-desktop');
  const email = await register(page);
  const response = await page.request.get('/api/v1/courses/');
  expect(response.ok()).toBeTruthy();
  const payload = await response.json();
  const courses = Array.isArray(payload) ? payload : payload.results;
  expect(courses.length).toBeGreaterThan(0);
  const slug = 'learning-how-to-learn';
  expect(courses.some((c: { slug: string }) => c.slug === slug)).toBeTruthy();
  await page.getByRole('link', { name: 'Learning how to learn', exact: true }).click();
  await expect(page).toHaveURL(/\/courses\/learning-how-to-learn\/?$/);
  await expect(page.getByRole('button', { name: 'Enroll for free', exact: true })).toBeVisible();
  await capture(page, 'course-overview');
  await page.getByRole('button', { name: 'Enroll for free', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Mark lesson complete', exact: true })).toBeVisible();
  await capture(page, 'learning-lesson');
  const detail = await (await page.request.get(`/api/v1/courses/${slug}/`)).json();
  for (const lesson of detail.lessons) {
    const lessonButton = page.getByRole('button', {
      name: new RegExp(lesson.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')),
    });
    await lessonButton.first().click();
    const complete = page.getByRole('button', { name: 'Mark lesson complete', exact: true });
    await expect(complete).toBeEnabled();
    await complete.click();
    await expect(page.getByRole('button', { name: 'Lesson completed', exact: true })).toBeVisible();
  }
  const finished = await (await page.request.get(`/api/v1/courses/${slug}/`)).json();
  expect(finished.progress).toBe(100);
  expect(finished.certificate_id).toBeTruthy();
  await capture(page, 'learning-complete');
  await page.getByRole('link', { name: 'View certificate', exact: true }).click();
  await expect(page.getByText(/verified/i).first()).toBeVisible();
  await capture(page, 'certificate');
  const verification = await (
    await page.request.get(`/api/v1/certificates/${finished.certificate_id}/`)
  ).json();
  expect(JSON.stringify(verification)).not.toContain('@example.test');
  await page.goto('/journal');
  await page.getByLabel('Title', { exact: true }).fill('A small step with purpose');
  await page
    .getByLabel('Your reflection', { exact: true })
    .fill('Demonstration reflection: today I practiced careful reading and thoughtful questions.');
  await page.getByRole('button', { name: 'Save private entry', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'A small step with purpose', exact: true }),
  ).toBeVisible();
  await capture(page, 'private-journal');
  await page
    .getByRole('button', { name: 'Delete entry: A small step with purpose', exact: true })
    .click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Keep entry', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'A small step with purpose', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sign in', exact: true }).first()).toBeVisible();
  expect((await page.request.get('/api/v1/auth/me/')).status()).toBe(403);
  await signIn(page, email);
  await page.goto('/learn');
  await expect(page.getByRole('link', { name: 'View certificate', exact: true })).toBeVisible();
  await capture(page, 'my-learning');
});

test('a learner can read a bilingual teaching resource and save a rating', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Learning how to learn', exact: true })).toBeVisible();
  await register(page, false);
  await page.goto('/teachers');
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  const resource = page.getByRole('article').filter({ hasText: 'A purposeful lesson plan' });
  await resource.getByRole('button', { name: 'Read material' }).click();
  await expect(resource).toContainText('Learning goal');
  await resource.getByText('Read in French', { exact: true }).click();
  await expect(resource.getByText(/Objectif : que pourra/)).toBeVisible();
  await resource.getByText('Read in French', { exact: true }).click();
  await resource.getByRole('combobox', { name: 'Your rating' }).selectOption('5');
  await resource.getByRole('button', { name: 'Save rating' }).click();
  await expect(page.getByText('Rating saved.', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  await resource.getByRole('button', { name: 'Read material' }).click();
  await expect(resource.getByRole('combobox', { name: 'Your rating' })).toHaveValue('5');
  await capture(page, 'teachers');
});

test('local retrieval returns an approved source and clearly handles a missing result', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Learning how to learn', exact: true })).toBeVisible();
  await register(page, false);
  await page.goto('/assistants');
  await page.getByRole('button', { name: 'Student tutor', exact: true }).click();
  await page.getByLabel('Keywords').fill('Active recall');
  await page.getByRole('button', { name: 'Find passages' }).click();
  const citation = page.getByRole('article').filter({ hasText: 'Practice active recall' }).first();
  await expect(citation).toBeVisible();
  await expect(citation.getByRole('link', { name: 'Open course' })).toHaveAttribute(
    'href',
    '/courses/learning-how-to-learn',
  );
  await capture(page, 'source-search');
  await page.getByLabel('Keywords').fill('unlistedkeywordedennexus');
  await page.getByRole('button', { name: 'Find passages' }).click();
  await expect(page.getByText(/No matching passage/)).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(0);
  await page.goto('/campus');
  await expect(page.getByText(/haven’t joined an institution/)).toBeVisible();
  await capture(page, 'campus-invitation');
  await page.getByLabel('Invitation code').fill('invalid-demonstration-invite');
  await page.getByRole('button', { name: 'Join campus' }).click();
  await expect(page.getByRole('main').getByRole('alert')).toContainText(/invitation/);
  await expect(page.getByRole('heading', { name: 'Discussion board' })).toHaveCount(0);
});

test('a local simulated Mobile Money checkout verifies the coupon and account history', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Learning how to learn', exact: true })).toBeVisible();
  await register(page, false);
  const state = await page.request.get('/api/v1/billing/');
  expect(state.ok()).toBeTruthy();
  const history = await state.json();
  expect(history.sandbox).toBe(true);
  expect(history.current_plan).toBe('free');
  await page.goto('/billing');
  await page.getByRole('radio', { name: /Student Premium/ }).check();
  await page.getByRole('radio', { name: /Mobile Money/ }).check();
  await page.getByRole('checkbox', { name: /Apply test coupon/ }).check();
  await page.getByRole('button', { name: 'Prepare simulation' }).click();
  await expect(page.getByRole('article')).toContainText('UFALME-DEMO');
  await page.getByRole('button', { name: 'Simulate success' }).click();
  await expect(page.getByRole('heading', { name: 'Simulated success' })).toBeVisible();
  await capture(page, 'sandbox');
  const after = await (await page.request.get('/api/v1/billing/')).json();
  expect(after.current_plan).toBe('student');
  expect(after.results).toHaveLength(1);
  expect(after.results[0]).toMatchObject({
    state: 'paid',
    payment_method: 'mobile_money',
    coupon: 'UFALME-DEMO',
  });
  const price = history.plans.find((p: { code: string }) => p.code === 'student').amount_minor;
  expect(after.results[0].amount_minor).toBe(Math.round(price * 0.8));
});

test('public library and heritage routes render real catalog data', async ({ page }) => {
  await page.goto('/library');
  await expect(page.getByRole('main')).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'A purposeful lesson plan', exact: true }),
  ).toBeVisible();
  await capture(page, 'library');
  await page.getByRole('button', { name: 'Worksheet', exact: true }).click();
  await expect(page.getByRole('article')).toHaveCount(1);
  await expect(page.getByRole('article')).toContainText('Historical source log');
  await page.getByRole('button', { name: 'All resources', exact: true }).click();
  await page
    .getByRole('article')
    .filter({ hasText: 'A purposeful lesson plan' })
    .getByRole('button', { name: /Read resource/i })
    .click();
  await expect(page.getByRole('dialog')).toContainText('Learning goal');
  await expect(page.getByRole('dialog')).toContainText('CC BY 4.0');
  const [record] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /Export citation/ }).click(),
  ]);
  expect(record.suggestedFilename()).toMatch(/-en\.ris$/);
  const ris = await (await import('node:fs/promises')).readFile(await record.path(), 'utf8');
  expect(ris).toContain('TI  - A purposeful lesson plan');
  expect(ris).not.toContain('Learning goal');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await page.goto('/heritage');
  await expect(page.getByRole('main')).toBeVisible();
  await expect(page.getByRole('heading', { name: /Kingdom of Kongo/ })).toBeVisible();
  await page.getByRole('button', { name: '1400', exact: true }).click();
  await expect(page.getByRole('article')).toHaveCount(2);
  await expect(page.getByRole('heading', { name: 'Mbanza Kongo, a royal capital' })).toBeVisible();
  await capture(page, 'heritage');
  await page
    .getByRole('article')
    .filter({ hasText: 'Kingdom of Kongo' })
    .getByRole('button')
    .first()
    .click();
  await expect(page.getByRole('dialog')).toContainText('no verified citation yet');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Read with source' }).click();
  const reading = page.getByRole('dialog');
  await expect(reading).toContainText('Editorial review pending');
  await expect(reading.getByRole('link', { name: /UNESCO World Heritage Centre/ })).toHaveAttribute(
    'href',
    'https://whc.unesco.org/en/list/1511/',
  );
  await capture(page, 'heritage-reading');
});

test('French interface is selectable and persists after navigation', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'EN · Switch to French', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  await expect(page.locator('main h1')).toHaveText('Là où se rencontrent foi, savoir et créativité');
  await expect(page.getByRole('button', { name: /Switch to English|Passer en anglais/ })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Apprendre à apprendre', exact: true })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.locator('.header-theme').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await capture(page, 'home-french');
  await page.getByRole('button', { name: 'Activer le mode sombre', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await capture(page, 'home-dark');
  await page.getByRole('button', { name: /\u00c9conomie/ }).click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('eden-low-data'))).toBe('true');
  const audioRequests: string[] = [];
  page.on('request', request => {
    if (new URL(request.url()).pathname.endsWith('.wav')) audioRequests.push(request.url());
  });
  await page.goto('/listen');
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('button', { name: /\u00c9conomie/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.locator('audio')).toHaveCount(1);
  await expect(page.locator('audio')).toHaveAttribute('preload', 'none');
  expect(audioRequests).toEqual([]);
  await expect(page.locator('audio')).toHaveAttribute('src', /-fr\.wav$/);
});

test('desktop navigation preference survives reload and stays independent of the mobile drawer', async ({
  page,
}) => {
  const sidebar = page.locator('#eden-sidebar');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  async function expectDesktopToggle(name: string, expanded: boolean) {
    const toggle = button(name);
    await expect(toggle).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-controls', 'eden-sidebar');
    await expect(toggle).toHaveAttribute('aria-expanded', String(expanded));
    await expect(sidebar).toBeInViewport();
    const width = () => sidebar.evaluate((element) => element.getBoundingClientRect().width);
    if (expanded) await expect.poll(width).toBeGreaterThan(76);
    else await expect.poll(width).toBe(76);
  }

  const desktop = { width: 1440, height: 1000 };
  await page.setViewportSize(desktop);
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Learning how to learn', exact: true })).toBeVisible();
  await expectDesktopToggle('Collapse navigation', true);
  const library = sidebar.getByRole('link', { name: 'Digital library', exact: true });
  await expect(library).toBeVisible();
  await button('Collapse navigation').click();
  await expectDesktopToggle('Expand navigation', false);
  await page.reload();
  await expectDesktopToggle('Expand navigation', false);
  await expect(library).toBeInViewport();
  await library.hover();
  await expect(library).toHaveAttribute('title', 'Digital library');
  await page.mouse.move(600, 200);
  await library.focus();
  await expect(library).toBeFocused();
  await expect(library).toHaveAccessibleName('Digital library');
  await expect(library).toHaveAttribute('title', 'Digital library');
  await library.click();
  await expect(page).toHaveURL(/\/library\/?$/);
  await expect(library).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('heading', { name: 'A purposeful lesson plan' })).toBeVisible();
  await expectDesktopToggle('Expand navigation', false);

  await page.setViewportSize({ width: 390, height: 844 });
  // The opener is inert while the modal drawer owns keyboard focus.
  const mobile = page.locator('.mobile-menu');
  await expect(mobile).toHaveAccessibleName('Open navigation');
  await expect(mobile).toHaveAttribute('aria-expanded', 'false');
  await mobile.press('Enter');
  await expect(mobile).toHaveAttribute('aria-expanded', 'true');
  await expect(library).toBeInViewport();
  await expect.poll(() => sidebar.evaluate((element) => element.getBoundingClientRect().width)).toBeGreaterThan(76);
  await library.focus();
  await expect(library).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(mobile).toHaveAttribute('aria-expanded', 'false');
  await expect(mobile).toBeFocused();
  await expect(sidebar).not.toBeInViewport();

  await page.setViewportSize(desktop);
  await expectDesktopToggle('Expand navigation', false);
  await button('EN · Switch to French').click();
  await expectDesktopToggle('Développer la navigation', false);
  await expect(sidebar.getByRole('link', { name: 'Bibliothèque', exact: true })).toHaveAttribute(
    'title',
    'Bibliothèque',
  );
  await button('Développer la navigation').click();
  await expectDesktopToggle('Réduire la navigation', true);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(button('Ouvrir la navigation')).toHaveAttribute('aria-expanded', 'false');
  await expect(sidebar).not.toBeInViewport();
});

test('mobile navigation and keyboard entry remain usable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('main')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Learning how to learn', exact: true })).toBeVisible();
  await capture(page, 'home-mobile');
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to content' });
  await expect(skip).toBeFocused();
  await expect(skip).toBeVisible();
  const horizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(horizontalOverflow).toBeFalsy();
  const menu = page.locator('.mobile-menu');
  await expect(menu).toHaveAccessibleName('Open navigation');
  await page.keyboard.press('Tab');
  await expect(menu).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(menu).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('link', { name: /Digital library/ }).click();
  await expect(page.getByRole('heading', { name: 'A purposeful lesson plan' })).toBeVisible();
});

test('the sign-in dialog offers installation and both editions of the user manual', async ({
  page,
  request,
}) => {
  // A real system install would escape browser isolation. Replace only the
  // browser's one-shot prompt and verify that the app handles its dismissal.
  await page.addInitScript(() => {
    window.addEventListener('beforeinstallprompt', (event) => {
      if (event.isTrusted) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    });
  });
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Learning how to learn', exact: true })).toBeVisible();
  const deferred = await page.evaluate(() => {
    const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: async () => ({ outcome: 'dismissed' }),
    });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  });
  expect(deferred).toBe(true);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  const dialog = page.getByRole('dialog');
  const install = dialog.getByRole('button', { name: 'Install UFALME Group', exact: true });
  await install.click();
  await expect(dialog.getByRole('status')).toContainText('Installation dismissed.');
  await expect(install).toHaveAttribute('aria-expanded', 'true');
  await install.click();
  await expect(install).toHaveAttribute('aria-expanded', 'false');
  await expect(dialog.getByLabel('Email', { exact: true })).toBeEditable();
  const manual = dialog.getByRole('link', { name: 'User manual', exact: true });
  await expect(manual).toHaveAttribute('href', /^\/manual\/?$/);
  await manual.click();
  await expect(page).toHaveURL(/\/manual\/?$/);
  await expect(dialog).not.toBeVisible();
  const downloads = page.getByRole('link', { name: /Download PDF/ });
  await expect(downloads).toHaveCount(2);
  const editions = await downloads.evaluateAll((links) => links.map((link) => link.getAttribute('href')));
  expect(editions.sort()).toEqual(['/manual/eden-nexus-en.pdf', '/manual/eden-nexus-fr.pdf']);
  for (const href of editions) {
    const file = await request.get(href!);
    expect(file.ok()).toBeTruthy();
    expect(file.headers()['content-type']).toContain('application/pdf');
    expect((await file.body()).subarray(0, 5).toString()).toBe('%PDF-');
  }
  const readers = page.getByRole('button', { name: /Read online/ });
  await expect(readers).toHaveCount(2);
  await readers.first().click();
  await expect(page.getByRole('region', { name: 'Online reader' }).locator('img[src*="/manual/en/1.webp"]')).toBeVisible();
});

test('PWA manifest and service-worker privacy boundary', async ({ page, request }) => {
  await page.goto('/');
  const manifestHref = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(manifestHref).toBeTruthy();
  const manifestResponse = await request.get(new URL(manifestHref!, page.url()).href);
  expect(manifestResponse.ok()).toBeTruthy();
  const manifest = await manifestResponse.json();
  expect(manifest.name).toBe('UFALME Group');
  expect(manifest.icons.map((icon: { sizes: string }) => icon.sizes)).toEqual(
    expect.arrayContaining(['192x192', '512x512']),
  );
  const manifestURL = manifestResponse.url();
  const root = new URL('/', page.url());
  expect(new URL(manifest.start_url, manifestURL).href).toBe(root.href);
  expect(new URL(manifest.scope, manifestURL).href).toBe(root.href);
  for (const icon of manifest.icons) {
    const iconURL = new URL(icon.src, manifestURL);
    expect(iconURL.origin).toBe(root.origin);
    const response = await request.get(iconURL.href);
    expect(response.ok()).toBeTruthy();
    expect(response.headers()['content-type']).toContain('image/');
  }
  const worker = await request.get('/sw.js');
  expect(worker.ok()).toBeTruthy();
  const privateResponse = await request.get('/api/v1/auth/me/');
  expect(privateResponse.headers()['cache-control']).toContain('no-store');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await page.evaluate(async () => {
    await fetch('/api/v1/courses/');
  });
  const cachedApiUrls = await page.evaluate(async () => {
    const names = await caches.keys();
    const requests = (
      await Promise.all(names.map(async (name) => (await caches.open(name)).keys()))
    ).flat();
    return requests.map((r) => r.url).filter((url) => new URL(url).pathname.startsWith('/api/'));
  });
  expect(cachedApiUrls).toEqual([]);
  await page.context().setOffline(true);
  try {
    await page.goto('/journal');
    await expect(page.getByRole('heading', { name: /offline/i })).toBeVisible();
    await expect(page.getByRole('heading', { name: /Bibliothèque hors ligne/ })).toBeVisible();
    await expect(page.locator('p[lang=fr]')).toContainText('Reconnectez-vous');
  } finally {
    await page.context().setOffline(false);
  }
});

async function checkPlayback(page: Page) {
  const recording = page.locator('audio');
  // Keep CI playback independent of the Windows audio device. Decoding and
  // actual media-clock progress are still required for both sources.
  await recording.evaluate(async (audio: HTMLAudioElement) => {
    audio.muted = true;
    await audio.play();
  });
  await expect.poll(() => recording.evaluate((audio: HTMLAudioElement) => audio.currentTime)).toBeGreaterThan(0.1);
  await expect(recording).toHaveJSProperty('error', null);
  await recording.evaluate((audio: HTMLAudioElement) => audio.pause());
}

test('public audio plays online and its saved copy plays and can be deleted offline', async ({
  page,
}) => {
  await page.goto('/listen');
  await expect(page.getByRole('heading', { name: 'Transcript' })).toBeVisible();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.getByLabel('Speed').selectOption('1.5');
  const recording = page.locator('audio');
  await checkPlayback(page);
  await expect(recording).toHaveJSProperty('playbackRate', 1.5);
  await page.getByRole('button', { name: 'Save for offline listening' }).click();
  await expect(page.getByRole('button', { name: 'Remove offline copy' })).toBeVisible();
  await capture(page, 'audio-lesson');
  await page.context().setOffline(true);
  try {
    await page.getByRole('link', { name: 'Open saved audio' }).click();
    await expect(page.getByRole('heading', { name: 'Remembering what you learn' })).toBeVisible();
    await expect(page.getByRole('article')).toContainText('Close the book for a moment');
    await expect(recording).toHaveAttribute('src', /^blob:/);
    await checkPlayback(page);
    await capture(page, 'offline-audio');
    await page.getByRole('button', { name: /Remove copy/ }).click();
    await expect(recording).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('heading', { name: /Offline library/ })).toBeVisible();
    await expect(recording).toHaveCount(0);
  } finally {
    await page.context().setOffline(false);
  }
});

test('a failed catalog request can be retried and a keyboard user can leave registration', async ({
  page,
}) => {
  const unavailable = '**/api/v1/courses/**';
  await page.route(unavailable, (route) =>
    route.fulfill({ status: 503, json: { detail: 'Temporarily unavailable' } }),
  );
  await page.goto('/');
  const feedback = page.getByRole('main').getByRole('alert');
  await expect(feedback).toBeVisible();
  await page.unroute(unavailable);
  await feedback.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('link', { name: 'Learning how to learn', exact: true })).toBeVisible();
  const signIn = page.getByRole('button', { name: 'Sign in', exact: true }).first();
  await signIn.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Create account' }).click();
  await dialog.getByLabel('Email').fill('demo@example.test');
  await dialog.getByLabel('Password', { exact: true }).fill('short');
  await page.keyboard.press('Enter');
  await expect(dialog.getByRole('alert')).toContainText('12 characters');
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
});

test('a learner can revoke another session and keep the current one', async ({
  page,
  browser,
  baseURL,
}) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Learning how to learn', exact: true })).toBeVisible();
  const email = await register(page, false);
  const other = await browser.newContext({ baseURL });
  try {
    const device = await other.newPage();
    await device.goto('/');
    await expect(device.getByRole('link', { name: 'Learning how to learn', exact: true })).toBeVisible();
    await signIn(device, email);
    await expect(device.getByRole('button', { name: 'Sign out' })).toBeVisible();
    expect((await device.request.get('/api/v1/auth/me/')).status()).toBe(200);
    await page.goto('/sessions');
    await expect(page.getByRole('heading', { name: /Active sessions \(2\)/ })).toBeVisible();
    await capture(page, 'devices');
    const photo = page.locator('#photo');
    await expect(photo.locator('img')).toHaveCount(0);
    const pixels = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 64;
      canvas.getContext('2d')!.fillRect(0, 0, 64, 64);
      return canvas.toDataURL().split(',')[1];
    });
    await photo.locator('input[type=file]').setInputFiles({
      name: 'portrait.png', mimeType: 'image/png', buffer: Buffer.from(pixels, 'base64'),
    });
    await photo.getByRole('button', { name: 'Save photo' }).click();
    await expect(photo.locator('img')).toHaveJSProperty('naturalWidth', 64);
    await expect(page.locator('.topbar .uf-avatar img')).toHaveJSProperty('naturalWidth', 64);
    page.once('dialog', dialog => dialog.accept());
    await photo.getByRole('button', { name: 'Remove' }).click();
    await expect(photo.getByRole('status')).toHaveText('Photo removed.');
    await expect(page.locator('.uf-avatar img')).toHaveCount(0);
    await page.getByRole('button', { name: 'End session', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Confirm sign-out' }).click();
    await expect(page.getByText('Sign-out confirmed.', { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: /Active sessions \(1\)/ })).toBeVisible();
    expect((await device.request.get('/api/v1/auth/me/')).status()).toBe(403);
    await device.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
    await expect(device.getByRole('button', { name: 'Sign out', exact: true })).toBeHidden();
    await expect(device.getByText(/Your session ended/)).toBeVisible();
    expect((await page.request.get('/api/v1/auth/me/')).status()).toBe(200);
  } finally {
    await other.close();
  }
});
