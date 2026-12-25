// SPDX-License-Identifier: GPL-3.0-or-later
// Measures the speed of the built page in Chrome with invented data. It never asks a live source.
//
//   npm run build:site && npm run profile
//   npm run profile -- --dist /path/of/another/build --runs 7
//
// The numbers depend on the computer. Compare two builds on one computer, one after the other.
import { parseArgs } from 'node:util';
import type { WebDriver } from 'selenium-webdriver';
import type { Driver as ChromeDriver } from 'selenium-webdriver/chrome.js';
import { startBrowser } from '#e2e/browser';
import { startBarrier, startSite, startUpstream } from '#e2e/servers';
import { SOURCES } from '#e2e/upstream';

const { values: options } = parseArgs({
  options: {
    dist: { type: 'string', default: 'dist' },
    runs: { type: 'string', default: '5' },
  },
});
const RUNS = Number(options.runs);

const SCREENS = [
  { name: 'phone, processor 4x slower', width: 390, height: 844, slower: 4 },
  { name: 'desktop', width: 1440, height: 900, slower: 1 },
];

/** Like the live data of 2026-12-24: 450 stations, 266 of them with a depth. */
function manyStations(): string {
  const date = new Date(Date.now() - 20 * 60_000).toISOString();
  const features = Array.from({ length: 450 }, (_, index) => ({
    id: `profile-${index}`,
    type: 'Feature',
    geometry: {
      type: 'Point',
      coordinates: [10.2 + (index % 30) * 0.09, 46.6 + Math.floor(index / 30) * 0.08, 1500],
    },
    properties: {
      name: `Messpunkt ${index}`,
      operator: 'LWD Tirol',
      date,
      LT: -3,
      ...(index < 266 && { HS: (index * 7) % 160, HSD24: 2 }),
    },
  }));
  return JSON.stringify({ type: 'FeatureCollection', features });
}

const DELAYS: [string, number][] = [
  ['wiski.tirol.gv.at', 150],
  ['dataset.api.hub.geosphere.at', 250],
  ['api-weather.services.siag.it', 300],
  ['api.open-meteo.com', 500],
  ['tourism.opendatahub.com', 700],
];

/** Runs before the code of the page. */
const PROBE = `
  window.__long = [];
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) window.__long.push(entry.duration);
  }).observe({ type: 'longtask', buffered: true });
`;

/** Clicks and waits until the browser has drawn the result. */
const CLICK_TIME = `
  const done = arguments[arguments.length - 1];
  const target = document.querySelector(arguments[0]);
  if (!target) return done(null);
  const start = performance.now();
  target.click();
  requestAnimationFrame(() => setTimeout(() => done(performance.now() - start)));
`;

const STEPS: [string, string][] = [
  ['Quick filter on', '[data-testid=quick-free]'],
  ['Quick filter off', '[data-testid=quick-free]'],
  ['Star', '[data-testid=card] .star'],
  ['Open a place', '[data-testid=card] .card-open'],
];

type Numbers = Record<string, number>;

async function metrics(driver: WebDriver): Promise<Numbers> {
  const answer = (await (driver as ChromeDriver).sendAndGetDevToolsCommand(
    'Performance.getMetrics',
    {},
  )) as unknown as { metrics: { name: string; value: number }[] };
  return Object.fromEntries(answer.metrics.map(({ name, value }) => [name, value]));
}

async function measure(
  driver: WebDriver,
  url: string,
  screen: (typeof SCREENS)[number],
): Promise<Numbers> {
  const send = (command: string, params: object): Promise<void> =>
    (driver as ChromeDriver).sendDevToolsCommand(command, params);
  await driver.get('about:blank');
  await send('Emulation.setDeviceMetricsOverride', {
    width: screen.width,
    height: screen.height,
    deviceScaleFactor: 1,
    mobile: screen.width < 600,
  });
  await send('Emulation.setCPUThrottlingRate', { rate: screen.slower });
  await send('Performance.enable', {});
  const before = await metrics(driver);
  await driver.get(url);
  await driver.sleep(6000);
  const after = await metrics(driver);
  const spent = (name: string): number => ((after[name] ?? 0) - (before[name] ?? 0)) * 1000;
  const long = await driver.executeScript<number[]>('return window.__long');
  const result: Numbers = {
    'Main thread, page load': spent('TaskDuration'),
    'Script, page load': spent('ScriptDuration'),
    'Layout, page load': spent('LayoutDuration'),
    'Styles, page load': spent('RecalcStyleDuration'),
    'Blocked beyond 50 ms, sum': long.reduce((sum, ms) => sum + ms - 50, 0),
    'Longest block': Math.max(0, ...long),
    'First picture': await driver.executeScript<number>(
      "return performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0",
    ),
    'Elements in the page': await driver.executeScript<number>(
      "return document.querySelectorAll('*').length",
    ),
    'Memory, MB': (after['JSHeapUsedSize'] ?? 0) / 1e6,
  };
  for (const [name, selector] of STEPS) {
    const time = await driver.executeAsyncScript<number | null>(CLICK_TIME, selector);
    if (time === null) throw new Error(`${selector} is missing`);
    result[name] = time;
    await driver.sleep(400);
  }
  return result;
}

const sorted = (values: number[]): number[] => [...values].sort((a, b) => a - b);
const median = (values: number[]): number => sorted(values)[Math.floor(values.length / 2)] ?? 0;

SOURCES['wiski.tirol.gv.at'] = () => ({ type: 'application/json', body: manyStations() });
const upstream = await startUpstream();
for (const [host, ms] of DELAYS) upstream.delays.set(host, ms);
const barrier = await startBarrier();
const browser = await startBrowser('chrome', barrier.address);
try {
  await (browser.driver as ChromeDriver).sendDevToolsCommand(
    'Page.addScriptToEvaluateOnNewDocument',
    { source: PROBE },
  );
  for (const screen of SCREENS) {
    const results: Numbers[] = [];
    for (let run = 0; run < RUNS; run += 1) {
      // A new port gives an empty storage: every run is a first visit.
      const site = await startSite(options.dist, upstream);
      try {
        results.push(await measure(browser.driver, site.url, screen));
      } finally {
        await site.close();
      }
    }
    console.log(`\n${options.dist}: ${screen.name}, median of ${RUNS} runs (lowest to highest)`);
    for (const name of Object.keys(results[0] ?? {})) {
      const values = results.map((result) => result[name] ?? 0);
      const [low, high] = [Math.min(...values), Math.max(...values)].map(Math.round);
      console.log(
        `${name.padEnd(28)}${String(Math.round(median(values))).padStart(8)}  (${low} to ${high})`,
      );
    }
  }
} finally {
  await browser.close();
  await Promise.all([upstream.close(), barrier.close()]);
}
