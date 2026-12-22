import { expect, test } from '@playwright/test';

test('Contact validates and prepares a draft without opening an email client', async ({ page }) => {
  // Capture the test draft in memory. Never touch the system clipboard.
  let copied = '';
  await page.exposeFunction('captureDraft', (text: string) => {
    copied = text;
  });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: (text: string) => Reflect.get(window, 'captureDraft')(text) },
    });
  });
  await page.goto('/contact');
  const prepare = page.getByRole('button', { name: 'Prepare message' });
  await prepare.click();
  await expect(page.locator('main').getByRole('alert')).toHaveCount(2);
  const subject = 'Faith & creativity + publishing';
  const body = 'How can I contribute to a workshop?\nI can share lesson plans.';
  await page.getByLabel('Subject', { exact: true }).fill(subject);
  const message = page.getByLabel('Message', { exact: true });
  await message.fill(body);
  await prepare.click();
  const review = page.getByRole('dialog', { name: 'Review your message' });
  const link = review.getByRole('link', { name: 'Open email app' });
  await expect(link).toHaveAttribute('href', /^mailto:/);
  const draft = new URL((await link.getAttribute('href'))!);
  expect(draft.searchParams.get('subject')).toBe(subject);
  expect(draft.searchParams.get('body')).toBe(body.replace('\n', '\r\n'));
  await review.getByRole('button', { name: 'Copy', exact: true }).click();
  await expect(review.getByRole('status')).toHaveText('Message copied.');
  expect(copied).toBe(subject + '\n\n' + body);
  await review.getByRole('button', { name: 'Edit message' }).click();
  await expect(review).toBeHidden();
  await expect(message).toHaveValue(body);
});

test('the French forum confirms deletions and discards local text on reload', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('eden-locale', 'fr'));
  await page.goto('/forum');
  const topics = page.locator('main article');
  await expect(topics).toHaveCount(4);
  const question = 'Comment présenter une tradition orale en classe ?';
  const reply = 'En comparant deux récits.';
  const dialog = page.getByRole('dialog');
  const create = async () => {
    await page.getByRole('button', { name: 'Nouvelle discussion' }).click();
    await dialog.getByLabel('Votre question').fill(question);
    await dialog.getByRole('button', { name: 'Créer la discussion' }).click();
    await expect(topics).toHaveCount(5);
  };
  await create();
  const topic = topics.filter({ hasText: question });
  await topic.getByLabel('Votre réponse').fill(reply);
  await topic.getByRole('button', { name: 'Ajouter la réponse' }).click();
  await expect(topic).toContainText(reply);
  const removeReply = topic.getByRole('button', { name: 'Supprimer la réponse 1' });
  await removeReply.click();
  await dialog.getByRole('button', { name: 'Annuler' }).click();
  await expect(topic).toContainText(reply);
  await removeReply.click();
  await dialog.getByRole('button', { name: 'Supprimer', exact: true }).click();
  await expect(topic).not.toContainText(reply);
  await topic.getByRole('button', { name: 'Supprimer la discussion' }).click();
  await dialog.getByRole('button', { name: 'Supprimer', exact: true }).click();
  await expect(topics).toHaveCount(4);
  await expect(topic).toHaveCount(0);
  await create();
  await page.reload();
  await expect(topics).toHaveCount(4);
  await expect(topic).toHaveCount(0);
});
