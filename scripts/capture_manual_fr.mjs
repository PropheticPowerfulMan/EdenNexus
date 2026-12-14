// Run against a seeded local development database with the Django service enabled.
import { chromium } from '@playwright/test';
import { existsSync } from 'node:fs';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { createHash, randomBytes } from 'node:crypto';
import path from 'node:path';

const baseURL = 'http://127.0.0.1:3000';
const out = path.resolve('docs/screenshots/manual-fr');
const log = path.join(out, 'capture-log.jsonl');
await mkdir(out, { recursive: true });
const rows = (existsSync(log) ? await readFile(log, 'utf8') : '').split('\n').filter(Boolean).map((row) => JSON.parse(row));
const installed = process.env.EDEN_CHROMIUM_PATH || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find(existsSync);
const browser = await chromium.launch(installed ? { executablePath: installed } : {});
const context = await browser.newContext({
  baseURL, locale: 'fr-FR', reducedMotion: 'reduce', timezoneId: 'Africa/Lagos',
  viewport: { width: 1440, height: 1000 },
});
const page = await context.newPage();
page.setDefaultTimeout(25000);
const role = (type, name) => page.getByRole(type, { name, exact: true });
const btn = (name) => role('button', name);
const signOut = btn('Se déconnecter');
const label = (name) => page.getByLabel(name, { exact: true });
async function capture(name) {
  await page.locator('main [aria-busy=true]').first().waitFor({ state: 'hidden' });
  await page.locator('main [role=alert]').first().waitFor({ state: 'hidden' });
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].filter((i) => i.loading !== 'lazy').map((i) => i.decode()));
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  const file = name + '.png';
  const bytes = await page.screenshot({ path: path.join(out, file), animations: 'disabled' });
  const row = {
    file, url: page.url(), capturedAt: new Date().toISOString(), viewport: page.viewportSize(),
    sha256: createHash('sha256').update(bytes).digest('hex'), kind: 'actual-running-application',
  };
  const previous = rows.findIndex(r => r.file === file);
  if (previous < 0) rows.push(row);
  else rows[previous] = row;
  await writeFile(log, rows.map(r => JSON.stringify(r)).join('\n') + '\n');
  console.log(file);
}
const failures = [];
async function section(route, fn) {
  try {
    await page.goto(route);
    await page.locator('html[lang=fr]').waitFor();
    await signOut.waitFor();
    await fn();
  } catch (error) {
    failures.push(route);
    console.error(route, error.message.split('\n').slice(0, 6).join('\n'));
  }
}
try {
  await page.goto('/');
  await role('link', 'Learning how to learn').waitFor();
  await btn('Switch to French').click();
  await role('link', 'Apprendre à apprendre').waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await capture('home-mobile');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await btn('Se connecter').click();
  await btn('Créer un compte').click();
  await label('Nom complet').waitFor();
  await capture('account-dialog');
  await label('Nom complet').fill('Camille Démonstration');
  await label('E-mail').fill('manuel-' + randomBytes(10).toString('hex') + '@example.test');
  await label('Mot de passe').fill(randomBytes(24).toString('hex') + 'Aa!');
  await btn('Créer un compte').click();
  await signOut.waitFor();
  await section('/courses/learning-how-to-learn', async () => {
    await btn('S’inscrire gratuitement').waitFor();
    await capture('course-overview');
    await btn('S’inscrire gratuitement').click();
    await btn('Terminer la leçon').waitFor();
    await capture('learning-lesson');
    const nav = role('navigation', 'Leçons du cours');
    for (const step of await nav.getByRole('button').all()) {
      await step.click();
      await btn('Terminer la leçon').click();
      await btn('Leçon terminée').waitFor();
    }
    await role('link', 'Voir le certificat').click();
    await page.getByText(/Document vérifié/).first().waitFor();
    await capture('certificate');
  });
  await section('/library', async () => {
    await btn('Lire la ressource').first().waitFor();
    await capture('library');
  });
  await section('/heritage', async () => {
    await btn('1400').click();
    await btn('Lire avec la source').waitFor();
    await capture('heritage');
    await btn('Lire avec la source').click();
    await page.getByRole('dialog').getByRole('link').waitFor();
    await capture('heritage-reading');
  });
  await section('/journal', async () => {
    await label('Titre').fill('Un pas à la fois');
    await label('Votre réflexion').fill('Exemple fictif. Aujourd’hui, j’ai pris le temps de lire attentivement et de poser des questions.');
    await btn('Enregistrer une entrée privée').click();
    await role('heading', 'Un pas à la fois').waitFor();
    await capture('private-journal');
  });
  await section('/sessions', async () => {
    await page.getByText('Cette session', { exact: true }).waitFor();
    await capture('devices');
  });
  await section('/teachers', async () => {
    await btn('Lire la ressource').first().click();
    await page.getByRole('combobox', { name: 'Votre note' }).first().selectOption('5');
    await btn('Enregistrer la note').first().click();
    await page.getByText(/Note enregistrée/).first().waitFor();
    await capture('teachers');
  });
  await section('/campus', async () => {
    await page.getByText(/n’avez pas encore rejoint/).waitFor();
    await capture('campus-invitation');
  });
  await section('/assistants', async () => {
    await page.getByLabel('Mots-clés').fill('Rappel actif');
    await btn('Trouver des passages').click();
    await page.getByRole('article').first().waitFor();
    await capture('source-search');
  });
  await section('/billing', async () => {
    const state = await page.request.get('/api/v1/billing/');
    if (!(await state.json()).sandbox) throw new Error('Sandbox required');
    await page.getByRole('radio', { name: /Mobile Money/ }).check();
    await page.getByRole('checkbox', { name: /Appliquer le code/ }).check();
    await btn('Préparer la simulation').click();
    await btn('Simuler un succès').click();
    await role('heading', 'Succès simulé').waitFor();
    await capture('sandbox');
  });
  await section('/listen', async () => {
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await page.getByLabel('Vitesse').selectOption('1.5');
    await btn('Enregistrer hors ligne').click();
    const saved = role('link', 'Ouvrir les fichiers enregistrés');
    await saved.waitFor();
    await capture('audio-lesson');
    await context.setOffline(true);
    try {
      await saved.click();
      await role('heading', 'Retenir ce que l’on apprend').waitFor();
      await capture('offline-audio');
    } finally {
      await context.setOffline(false);
    }
  });
  await page.goto('/');
  await signOut.click();
  await btn('Se connecter').waitFor();
  if (failures.length) throw new Error('Failed captures: ' + failures.join(', '));
} finally {
  await browser.close();
}
