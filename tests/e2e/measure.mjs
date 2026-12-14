// Run independently after browser acceptance against the same local app.
import { chromium } from '@playwright/test';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import { performance } from 'node:perf_hooks';
import path from 'node:path';

const url = new URL(process.env.E2E_BASE_URL || 'http://127.0.0.1:3000');
if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) {
  throw new Error('This smoke measurement targets the local development app only.');
}
const browserPath =
  process.env.EDEN_CHROMIUM_PATH ||
  (!process.env.CI &&
    [
      'C:/Program Files/Google/Chrome/Application/chrome.exe',
      'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    ].find(existsSync));
const browser = await chromium.launch(browserPath ? { executablePath: browserPath } : {});
const results = [];
const round = (ms) => Math.round(ms * 10) / 10;
const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
try {
  for (const viewport of [
    { width: 1440, height: 1000 },
    { width: 390, height: 844 },
  ]) {
    for (let i = 1; i <= 3; ++i) {
      const context = await browser.newContext({ viewport, serviceWorkers: 'block', locale: 'en-US' });
      try {
        const page = await context.newPage();
        await page.addInitScript(() => {
          window.__measurement = { shifts: [], largestPaint: null };
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) window.__measurement.largestPaint = entry.startTime;
          }).observe({ type: 'largest-contentful-paint', buffered: true });
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              if (!entry.hadRecentInput)
                window.__measurement.shifts.push({ ms: entry.startTime, value: entry.value });
            }
          }).observe({ type: 'layout-shift', buffered: true });
        });
        const begin = performance.now();
        const response = await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 60_000 });
        if (!response?.ok()) throw new Error('Discovery navigation failed.');
        await page
          .getByRole('link', { name: 'Learning how to learn', exact: true })
          .waitFor({ state: 'visible', timeout: 30_000 });
        const courseVisible = round(performance.now() - begin);
        await page.evaluate(async () => {
          await document.fonts.ready;
          await Promise.all(
            [...document.images]
              .filter((image) => image.loading !== 'lazy')
              .map((image) => image.decode()),
          );
          await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        });
        // Bound the observation window after course rendering, including the hero transition.
        await page.waitForTimeout(1_000);
        const sample = await page.evaluate(() => {
          const nav = performance.getEntriesByType('navigation')[0];
          const fcp = performance.getEntriesByName('first-contentful-paint')[0];
          const resources = performance.getEntriesByType('resource');
          const catalog = resources.find((r) => new URL(r.name).pathname === '/api/v1/courses/');
          let first = 0,
            previous = 0,
            block = 0,
            max = 0;
          for (const item of window.__measurement.shifts) {
            if (item.ms - previous >= 1000 || item.ms - first >= 5000) {
              block = 0;
              first = item.ms;
            } else if (!block) first = item.ms;
            block += item.value;
            max = Math.max(max, block);
            previous = item.ms;
          }
          if (!fcp || window.__measurement.largestPaint === null || !catalog)
            throw new Error('Missing paint or catalog timings.');
          return {
            responseStartMs: nav.responseStart,
            firstContentfulPaintMs: fcp.startTime,
            largestContentfulPaintMs: window.__measurement.largestPaint,
            layoutShiftScore: Number(max.toFixed(4)),
            catalogRequestMs: catalog.duration,
            transferredBytes: resources.reduce((total, r) => total + r.transferSize, nav.transferSize),
          };
        });
        const run = { viewport, run: i, courseVisibleMs: courseVisible, ...sample };
        console.log(JSON.stringify(run));
        results.push(run);
      } finally {
        await context.close();
      }
    }
  }
  const metrics = [
    'responseStartMs',
    'firstContentfulPaintMs',
    'largestContentfulPaintMs',
    'courseVisibleMs',
    'catalogRequestMs',
    'layoutShiftScore',
    'transferredBytes',
  ];
  const groups = [1440, 390].map((width) => ({
    width,
    ...Object.fromEntries(
      metrics.map((metric) => [
        metric,
        median(results.filter((r) => r.viewport.width === width).map((r) => r[metric])),
      ]),
    ),
  }));
  const summary = {
    measuredAt: new Date().toISOString(),
    baseURL: url.href,
    build: process.env.EDEN_MEASURE_BUILD || 'local',
    platform: os.platform(),
    arch: os.arch(),
    chrome: browser.version(),
    node: process.version,
    method:
      'Three sequential fresh isolated Chromium contexts per viewport. Local HTTP, no network or CPU throttling, service worker blocked. Local process caches may warm. Narrow viewport uses desktop Chromium.',
    limits:
      'Synthetic development measurements. Observation ends one second after fonts, images and the first course link are ready. No user interaction or field metrics. Course visibility includes Playwright overhead. Transfer size includes browser-reported navigation and resource transfer sizes only.',
    medians: groups,
    samples: results,
  };
  const out = path.resolve('docs/testing');
  await mkdir(out, { recursive: true });
  await writeFile(path.join(out, 'local-performance.json'), JSON.stringify(summary, null, 2) + '\n');
} finally {
  await browser.close();
}
