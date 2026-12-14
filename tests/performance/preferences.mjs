// Run with "before" or "after" to save a report, or omit it to print JSON only.
import { chromium } from '@playwright/test';
import { existsSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const label = process.argv[2];
if (process.argv.length > 3 || (label && !['before', 'after'].includes(label))) {
  throw new Error('Usage: node tests/performance/preferences.mjs [before|after]');
}

const origin = 'http://127.0.0.1:3000';
const viewport = { width: 1440, height: 1000 };
const executablePath = process.env.EDEN_CHROMIUM_PATH || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find(existsSync);
const browser = await chromium.launch({ executablePath, args: ['--no-proxy-server'] });
const samples = [];
const controls = {
  theme: { name: /Use (light|dark) mode/i, attribute: 'data-theme', values: ['light', 'dark'] },
  lowData: { name: /Low data/i, attribute: 'aria-pressed', values: ['false', 'true'] },
};

try {
  const page = await browser.newPage({ viewport, locale: 'en-US', serviceWorkers: 'block' });
  await page.route('**/*', (route) => {
    const request = route.request();
    if (new URL(request.url()).origin !== origin || request.method() !== 'GET') return route.abort();
    return route.continue();
  });
  const response = await page.goto(origin + '/', { timeout: 60000 });
  assert(response?.ok(), 'The local web app must be running on port 3000');
  await page.getByRole('link', { name: 'Learning how to learn', exact: true }).waitFor();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));

  for (let round = 0; round < 12; ++round) {
    for (const [control, { name, attribute, values }] of Object.entries(controls)) {
      const button = page.getByRole('button', { name });
      const from = values[round % 2];
      const to = values[(round + 1) % 2];
      // Set up a listener before Playwright dispatches the trusted pointer click.
      await button.evaluate((element, { attribute, from, to }) => {
        const target = attribute === 'data-theme' ? document.documentElement : element;
        if (target.getAttribute(attribute) !== from) throw Error('Unexpected initial state for ' + attribute);
        window.preferenceSample = new Promise((resolve) => {
          window.addEventListener('click', (event) => {
            const start = performance.now();
            if (!event.isTrusted || !element.contains(event.target)) return resolve(null);
            const observer = new MutationObserver(() => {
              if (target.getAttribute(attribute) !== to) return;
              const changed = performance.now();
              observer.disconnect();
              requestAnimationFrame(() => {
                const frame = performance.now();
                clearTimeout(timer);
                if (target.getAttribute(attribute) !== to) return resolve(null);
                resolve({ domMs: changed - start, frameMs: frame - start });
              });
            });
            observer.observe(target, { attributes: true, attributeFilter: [attribute] });
            const timer = setTimeout(() => { observer.disconnect(); resolve(null); }, 5000);
          }, { capture: true, once: true });
        });
      }, { attribute, from, to });
      await button.click();
      const time = await page.evaluate(() => window.preferenceSample);
      assert(time, control + ' failed to switch from ' + from + ' to ' + to);
      samples.push({ control, from, to, domMs: +time.domMs.toFixed(1), frameMs: +time.frameMs.toFixed(1) });
    }
  }
  const summary = {};
  for (const control of Object.keys(controls)) {
    const rows = samples.filter((sample) => sample.control === control);
    const stats = (key) => {
      const sorted = rows.map((row) => row[key]).sort((a, b) => a - b);
      const mid = sorted.length / 2;
      return { median: +((sorted[mid - 1] + sorted[mid]) / 2).toFixed(2), max: sorted.at(-1) };
    };
    summary[control] = { verified: rows.length, domMs: stats('domMs'), frameMs: stats('frameMs') };
  }
  const report = {
    measuredAt: new Date().toISOString(), origin, viewport, chromium: browser.version(),
    method: 'Fresh desktop browser context. Alternating trusted clicks. DOM timing runs from click capture to MutationObserver. Frame timing ends at the first requestAnimationFrame callback after the change.',
    limits: 'Local, unthrottled, service worker blocked. Excludes pointer dispatch delay, actual display presentation, CSS transition completion and data transfer savings.',
    summary, samples,
  };
  const json = JSON.stringify(report, null, 2);
  if (label) {
    await writeFile(new URL('../../docs/testing/preferences-' + label + '.json', import.meta.url), json + '\n');
    console.log(summary);
  } else {
    console.log(json);
  }
} finally {
  await browser.close();
}
