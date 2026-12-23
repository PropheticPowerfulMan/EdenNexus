import { test, expect, type Locator, type Page } from '@playwright/test';
import { createHmac, randomBytes } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';

// The page temporarily shows a pairing secret and eight recovery codes.
test.use({ trace: 'off', screenshot: 'off', video: 'off' });

test.beforeEach(async ({ baseURL, page }) => {
  const target = new URL(baseURL!);
  if (target.protocol !== 'http:' || !['localhost', '127.0.0.1', '[::1]'].includes(target.hostname)) {
    throw new Error('Account tests require a disposable loopback Django instance.');
  }
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true }).first()).toBeVisible();
});

// Avoid including passwords and codes in Playwright fill-step titles.
async function enterPrivate(field: Locator, value: string) {
  await expect(field).toBeEditable();
  await field.evaluate((element, text) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    if (!(element instanceof HTMLInputElement) || !setter) throw new Error('Missing input field');
    setter.call(element, text);
    element.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
}

function authenticatorCode(secret: string) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  if (!/^[A-Z2-7]{32}$/.test(secret)) throw new Error('Invalid pairing key format');
  const bits = Array.from(secret, letter => alphabet.indexOf(letter).toString(2).padStart(5, '0')).join('');
  const key = Buffer.from(bits.match(/.{8}/g)!.map(byte => parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const mac = createHmac('sha1', key).update(counter).digest();
  const number = mac.readUInt32BE(mac[mac.length - 1] & 15) & 0x7fffffff;
  return String(number % 1000000).padStart(6, '0');
}

async function submit(page: Page, button: Locator, path: string, expectedStatus: number) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const [reply] = await Promise.all([
      page.waitForResponse(response =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === '/api/v1/auth/' + path + '/',
      ),
      button.click(),
    ]);
    expect(Boolean(await reply.request().headerValue('x-csrftoken'))).toBe(true);
    // Earlier tests share the loopback IP. Respect the server's short throttle
    // interval if the suite has already used its registration/login allowance.
    if (attempt === 0 && reply.status() === 429 && ['login', 'register'].includes(path)) {
      const seconds = Number(reply.headers()['retry-after']);
      if (seconds > 0 && seconds <= 60) {
        await sleep((seconds + 1) * 1000);
        continue;
      }
    }
    expect(reply.status(), 'Unexpected response for ' + path).toBe(expectedStatus);
    return;
  }
}

test('the management entry only offers sign-in and never self-registration', async ({ page }) => {
  await page.goto('/#administration');
  const dialog = page.getByRole('dialog', { name: 'Site management' });
  await expect(dialog.getByLabel('Email', { exact: true })).toBeEditable();
  await expect(dialog.getByLabel('Password', { exact: true })).toBeEditable();
  await expect(dialog.getByRole('button', { name: 'Create account' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: 'Administration', exact: true }).click();
  await expect(dialog).toBeVisible();
  await expect(page.locator('a[href="/admin/"]')).toHaveCount(0);
});

test('enroll an authenticator, reject code reuse, replace codes and change password before deactivation', async ({ page }) => {
  test.setTimeout(240_000);
  const email = 'auth-' + randomBytes(12).toString('hex') + '@example.test';
  const password = randomBytes(24).toString('hex') + 'Aa!';
  const open = page.getByRole('button', { name: 'Sign in', exact: true }).first();
  const dialog = page.getByRole('dialog');
  const card = page.getByRole('region', { name: 'Two-step verification', exact: true });
  const button = (name: string) => card.getByRole('button', { name, exact: true });
  await open.click();
  await dialog.getByRole('button', { name: 'Create account', exact: true }).click();
  await dialog.getByLabel('Full name', { exact: true }).fill('Account test learner');
  await dialog.getByLabel('Email', { exact: true }).fill(email);
  await enterPrivate(dialog.getByLabel('Password', { exact: true }), password);
  await submit(page, dialog.locator('form button[type=submit]'), 'register', 201);
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: 'Administration', exact: true }).click();
  await expect(dialog).toContainText('This account does not have site management rights');
  await expect(dialog.locator('input')).toHaveCount(0);
  await expect(page.locator('a[href="/admin/"]')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.goto('/sessions');
  await button('Set up verification').click();
  await enterPrivate(card.getByLabel('Current password'), password);
  await submit(page, button('Continue'), 'mfa/setup', 200);
  const secret = await card.locator('form code').innerText();
  await enterPrivate(card.getByLabel('Six-digit code'), authenticatorCode(secret.trim()));
  await submit(page, button('Activate verification'), 'mfa/confirm', 200);
  const list = card.locator('li code');
  await expect(list).toHaveCount(8);
  const recovery = await list.allTextContents();
  expect(new Set(recovery).size).toBe(8);
  await button('I saved my codes').click();
  await expect(list).toHaveCount(0);
  await expect(button('Disable verification')).toBeVisible();

  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await open.click();
  await dialog.getByLabel('Email', { exact: true }).fill(email);
  await enterPrivate(dialog.getByLabel('Password', { exact: true }), password);
  const signIn = dialog.locator('form button[type=submit]');
  await submit(page, signIn, 'login', 400);
  await enterPrivate(dialog.getByLabel('Authenticator or recovery code'), recovery[0]);
  await submit(page, signIn, 'login', 200);
  await expect(dialog).toBeHidden();
  await page.goto('/sessions');
  await button('Disable verification').click();
  const code = card.getByLabel('Authenticator or recovery code');
  await enterPrivate(card.getByLabel('Current password'), password);
  await enterPrivate(code, recovery[0]);
  await submit(page, button('Confirm deactivation'), 'mfa/disable', 400);
  await expect(card.getByRole('alert')).toBeVisible();
  await button('Cancel').click();
  await button('Replace recovery codes').click();
  await enterPrivate(card.getByLabel('Current password'), password);
  await enterPrivate(code, recovery[1]);
  await submit(page, button('Confirm replacement'), 'mfa/recovery', 200);
  await expect(list).toHaveCount(8);
  const fresh = await list.allTextContents();
  expect(fresh.some(value => recovery.includes(value))).toBe(false);
  await button('I saved my codes').click();

  const changed = randomBytes(24).toString('hex') + 'Bb!';
  await button('Change password').click();
  await enterPrivate(card.getByLabel('Current password'), password);
  await enterPrivate(card.getByLabel('New password', { exact: true }), changed);
  const confirmation = card.getByLabel('Confirm new password', { exact: true });
  await enterPrivate(confirmation, password);
  await enterPrivate(code, fresh[0]);
  await button('Save new password').click();
  await expect(card.getByRole('alert')).toContainText('do not match');
  await enterPrivate(confirmation, changed);
  await submit(page, button('Save new password'), 'password/change', 204);
  await expect(card.getByRole('status')).toContainText('Password updated');
  await button('Disable verification').click();
  await enterPrivate(card.getByLabel('Current password'), changed);
  await enterPrivate(code, recovery[2]);
  await submit(page, button('Confirm deactivation'), 'mfa/disable', 400);
  await enterPrivate(code, fresh[1]);
  await submit(page, button('Confirm deactivation'), 'mfa/disable', 204);
  await expect(button('Set up verification')).toBeVisible();
  await page.reload();
  await expect(button('Set up verification')).toBeVisible();
});

test('CSRF-protected forgotten password form gives a generic response for an unknown account', async ({ page }) => {
  await page.getByRole('button', { name: 'Sign in', exact: true }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Forgot password?', exact: true }).click();
  await dialog.getByLabel('Email', { exact: true }).fill('absent-' + randomBytes(10).toString('hex') + '@example.test');
  await submit(page, dialog.getByRole('button', { name: 'Send recovery link' }), 'password/reset', 202);
  await expect(dialog.getByRole('status')).toContainText('If there is an eligible account');
  await dialog.getByRole('button', { name: 'Return to sign in' }).click();
  await expect(dialog.getByLabel('Password', { exact: true })).toBeVisible();
});

test('registration UI waits for email proof and keeps leading zeros in the verification code', async ({ page }) => {
  // Test the production response contract without a real SMTP account.
  // The Django tests exercise delivery and acceptance with the test outbox.
  const attempts: (string | undefined)[] = [];
  await page.route('**/api/v1/auth/register/', async route => {
    const code = route.request().postDataJSON().email_code;
    attempts.push(code);
    await route.fulfill({
      status: code ? 400 : 202,
      json: { email_verification_required: true },
    });
  });
  await page.getByRole('button', { name: 'Sign in', exact: true }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Create account', exact: true }).click();
  await dialog.getByLabel('Full name', { exact: true }).fill('Registration learner');
  const address = dialog.getByLabel('Email', { exact: true });
  await address.fill('registration@example.test');
  await enterPrivate(dialog.getByLabel('Password', { exact: true }), randomBytes(24).toString('hex'));
  const send = dialog.locator('form button[type=submit]');
  await submit(page, send, 'register', 202);
  const field = dialog.getByLabel('Email verification code', { exact: true });
  await expect(field).toBeVisible();
  await expect(address).not.toBeEditable();
  await field.fill('01234567');
  await submit(page, send, 'register', 400);
  await expect(dialog.getByRole('alert')).toContainText('Check your code');
  await expect(field).toHaveValue('');
  expect(attempts).toEqual([undefined, '01234567']);
  await dialog.getByRole('button', { name: 'Change email or request a new code' }).click();
  await expect(address).toBeEditable();
  await expect(field).toBeHidden();
});
