import { expect, test, type Locator, type Page } from '@playwright/test';

// Intercept only the reader's public images, including any adjacent-page preload.
test.use({ serviceWorkers: 'block' });
const secondPage = '**/manual/en/2.webp*';

async function openReader(page: Page) {
  await page.goto('/manual', { waitUntil: 'domcontentloaded' });
  const open = page.getByRole('button', { name: 'Read online · English' });
  await expect(open).toBeEnabled();
  await open.click();
  const dialog = page.getByRole('dialog', { name: 'Online reader', exact: true });
  const reader = dialog.getByRole('region', { name: 'Online reader', exact: true });
  const pane = reader.locator('[data-scroll="paper"]');
  await expect(pane).toHaveAttribute('tabindex', '0');
  await expectPage(pane, 1);
  // Locators resolve again after a React remount. Keep the actual scroll node
  // so replacing the pane with an identical-looking element fails this test.
  const original = await pane.elementHandle();
  const expectSamePane = async () => {
    await expect(pane).toHaveCount(1);
    expect(await pane.evaluate((node, first) => node === first, original)).toBe(true);
  };
  return { dialog, reader, pane, open, expectSamePane };
}

async function expectPage(pane: Locator, number: number) {
  const image = pane.locator('img');
  await expect(image).toHaveCount(1);
  await expect(image).toHaveAttribute('src', '/manual/en/' + number + '.webp');
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate((node) =>
    node instanceof HTMLImageElement && node.complete && node.naturalWidth > 0 && Number(getComputedStyle(node).opacity) > 0,
  )).toBe(true);
}

test('the reader fills the window, locks the background and restores keyboard focus on Escape', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 800 });
  const { dialog, pane, open } = await openReader(page);
  await expect(page).toHaveURL(/#guide=en-1$/);
  expect(await page.evaluate(() => document.fullscreenElement)).toBeNull();
  expect(page.context().pages()).toHaveLength(1);
  const focusInside = () => dialog.evaluate((el) => el.contains(document.activeElement));
  await expect.poll(focusInside).toBe(true);
  await expect.poll(() => dialog.evaluate((el) =>
    el.matches(':modal') || el.getAttribute('aria-modal') === 'true',
  )).toBe(true);
  for (const size of [{ width: 1440, height: 800 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(size);
    await expect.poll(() => dialog.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      return Math.abs(rect.left) <= 2 && Math.abs(rect.top) <= 2 &&
        Math.abs(rect.width - innerWidth) <= 16 && Math.abs(rect.height - innerHeight) <= 2;
    })).toBe(true);
    await expect(dialog.getByRole('button', { name: 'Close reader' })).toBeInViewport();
    await expect(dialog.getByRole('link', { name: 'Open in a new tab' })).toBeInViewport();
    await expect(pane).toBeInViewport();
  }
  // Wheel over the toolbar so the scrollable paper cannot absorb the gesture.
  const close = dialog.getByRole('button', { name: 'Close reader' });
  await close.hover();
  const offset = await page.evaluate(() => window.scrollY);
  await page.mouse.wheel(0, 650);
  await page.evaluate(() => new Promise<void>((done) =>
    requestAnimationFrame(() => requestAnimationFrame(() => done())),
  ));
  expect(await page.evaluate(() => window.scrollY)).toBe(offset);
  await pane.focus();
  await page.keyboard.press('Tab');
  await expect.poll(focusInside).toBe(true);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/manual\/?$/);
  await expect(open).toBeFocused();
});

test('a separate tab opens the selected chapter, language, text mode and zoom', async ({ page }) => {
  const { dialog, reader } = await openReader(page);
  await reader.getByLabel('Choose a page').selectOption('4');
  await reader.getByLabel('Manual language').selectOption('fr');
  await reader.getByRole('button', { name: 'Zoom in', exact: true }).click();
  await reader.getByRole('button', { name: 'Text', exact: true }).click();
  await expect(page).toHaveURL(/#guide=fr-4-text-z125$/);
  const bookmark = page.url();
  const link = dialog.getByRole('link', { name: 'Open in a new tab', exact: true });
  await expect(link).toHaveAttribute('target', '_blank');
  await expect.poll(() => link.evaluate((el) => (el as HTMLAnchorElement).href)).toBe(bookmark);
  const [copy] = await Promise.all([page.context().waitForEvent('page'), link.click()]);
  try {
    await expect(copy).toHaveURL(bookmark);
    const other = copy.getByRole('dialog', { name: 'Online reader' });
    await expect(other.getByLabel('Manual language')).toHaveValue('fr');
    await expect(other.getByLabel('Choose a page')).toHaveValue('4');
    await expect(other.getByRole('button', { name: 'Reset zoom' })).toHaveText('125%');
    await expect(other.getByRole('article').getByRole('heading')).toHaveText('Installer l’application');
    expect(await copy.evaluate(() => window.opener === null)).toBe(true);
  } finally {
    await copy.close();
  }
  await expect(page).toHaveURL(bookmark);
  await expect(dialog).toBeVisible();
});

test('native fullscreen is optional and does not reset the chapter or zoom', async ({ page }) => {
  const { dialog, reader, expectSamePane } = await openReader(page);
  await reader.getByLabel('Choose a page').selectOption('3');
  await reader.getByRole('button', { name: 'Zoom in', exact: true }).click();
  await expect(page).toHaveURL(/#guide=en-3-z125$/);
  const enter = dialog.getByRole('button', { name: 'Enter fullscreen', exact: true });
  const supported = await page.evaluate(() =>
    document.fullscreenEnabled && typeof Element.prototype.requestFullscreen === 'function',
  );
  if (supported) {
    await enter.click();
    await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true);
    await dialog.getByRole('button', { name: 'Exit fullscreen', exact: true }).click();
    await expect.poll(() => page.evaluate(() => document.fullscreenElement === null)).toBe(true);
    await expect(enter).toBeVisible();
  } else {
    await expect(enter).toBeHidden();
  }
  await expectSamePane();
  await expect(reader.getByLabel('Choose a page')).toHaveValue('3');
  await expect(reader.getByRole('button', { name: 'Reset zoom' })).toHaveText('125%');
  await expect(page).toHaveURL(/#guide=en-3-z125$/);
});

// Allow the real WebP bytes to decode but hold the completion signal. This
// separates "the server replied" from "the next image is ready to display".
async function holdSecondDecode(page: Page) {
  await page.addInitScript(() => {
    const decode = HTMLImageElement.prototype.decode;
    const gate = new Promise<void>((resolve) => {
      window.addEventListener('manual-test:release', () => resolve(), { once: true });
    });
    HTMLImageElement.prototype.decode = async function () {
      const path = new URL(this.src, document.baseURI).pathname;
      await decode.call(this);
      if (path === '/manual/en/2.webp') {
        document.documentElement.dataset.secondDecoded = 'true';
        await gate;
      }
    };
  });
  return {
    waiting: () => expect(page.locator('html')).toHaveAttribute('data-second-decoded', 'true'),
    release: () => page.evaluate(async () => {
      window.dispatchEvent(new Event('manual-test:release'));
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
    }),
  };
}

test('the current page stays visible until download and decode finish, then keyboard paging resets scroll', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 800 });
  const decode = await holdSecondDecode(page);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  let requested = false;
  await page.route(secondPage, async (route) => {
    requested = true;
    await gate;
    await route.continue();
  });
  try {
    const { pane, expectSamePane } = await openReader(page);
    await pane.focus();
    const scroll = () => pane.evaluate((node) => node.scrollTop);
    await pane.evaluate((node) => { node.scrollTop = 120; });
    await expect.poll(scroll).toBeGreaterThan(0);
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => requested).toBe(true);
    await expectSamePane();
    await expectPage(pane, 1);

    release();
    await decode.waiting();
    await expectSamePane();
    await expectPage(pane, 1);
    await decode.release();
    await expectPage(pane, 2);
    await expectSamePane();
    await expect.poll(scroll).toBe(0);
    await expect(pane).toBeFocused();

    await page.keyboard.press('ArrowLeft');
    await expectPage(pane, 1);
    await expectSamePane();
  } finally {
    release();
  }
});

test('a late page cannot replace the latest selection on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const decode = await holdSecondDecode(page);
  const { reader, pane, expectSamePane } = await openReader(page);
  const choose = reader.getByLabel('Choose a page');
  await reader.getByRole('button', { name: 'Next page', exact: true }).click();
  await decode.waiting();
  await choose.selectOption('4');
  await expectPage(pane, 4);
  await decode.release();
  await expectPage(pane, 4);
  await expect(choose).toHaveValue('4');
  await expectSamePane();
  expect(await reader.evaluate((node) =>
    node.scrollWidth <= node.clientWidth && document.documentElement.scrollWidth <= window.innerWidth,
  )).toBe(true);
  await expect(reader.getByRole('button', { name: 'Next page', exact: true })).toBeInViewport();
});

test('an unavailable illustration opens the requested page as text and later images recover', async ({
  page,
}) => {
  await page.route(secondPage, (route) => route.fulfill({ status: 503, body: '' }));
  const index = page.waitForResponse((response) =>
    new URL(response.url()).pathname === '/manual/index.json',
  );
  const { reader, pane, expectSamePane } = await openReader(page);
  const expected = (await (await index).json()).en.pages[1] as { title: string; text: string };
  const next = reader.getByRole('button', { name: 'Next page', exact: true });
  await next.click();
  const article = pane.getByRole('article');
  await expect(article.getByRole('heading')).toHaveText(expected.title);
  await expect(article).toContainText(expected.text.split('\n\n')[0]);
  await expect(pane.locator('img')).toHaveCount(0);
  await expectSamePane();
  await next.click();
  await expectPage(pane, 3);
  await expectSamePane();
});
