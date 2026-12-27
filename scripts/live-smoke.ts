// SPDX-License-Identifier: GPL-3.0-or-later
// Opens the public page in the installed browsers with the real sources.
// Usage: node scripts/live-smoke.ts [chrome|firefox] [URL]
// Behind a proxy, set LIVE_PROXY=host:port.
// Writes pictures and report.json to artifacts/live-smoke/.
import { mkdirSync, writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { By } from 'selenium-webdriver';
import { type Browser, type BrowserName, startBrowser } from '#e2e/browser';
import { css, LEAFLET } from '#e2e/selectors';
import { SOURCES } from '#e2e/upstream';
import { PAGE } from '#scripts/changelog';

const folder = 'artifacts/live-smoke';
const args = process.argv.slice(2);
const url = args.find((arg) => /^https?:/.test(arg)) ?? PAGE;
const only = args.find((arg) => arg === 'chrome' || arg === 'firefox');
const names: BrowserName[] = only === undefined ? ['chrome', 'firefox'] : [only];

interface PageState {
  version: string | null;
  sources: { text: string; status: string | null; records: string | null }[];
  worker: { text: string; mode: string | null; messages: string | null } | null;
  /** Hosts of data sources that answered this page. */
  answered: { host: string; via: string }[];
}

interface Result {
  browser: string;
  version: string;
  openedAt: string;
  page: PageState | null;
  markers: number;
  stationsLoaded: number;
  cors: Record<string, string>;
  errors: string[];
  problems: string[];
}

/** The button goes from "system" to "light" to "dark". A click by script leaves no tooltip open. */
const switchToDark = (browser: Browser): Promise<void> =>
  browser.driver.executeScript(
    `const find = () => document.querySelector(arguments[0]);
     // Each click draws the button again.
     for (let i = 0; i < 2 && find().dataset.themeChoice !== 'dark'; i += 1) find().click();`,
    css('themeSwitch'),
  );

const readPage = (browser: Browser): Promise<PageState> =>
  browser.driver.executeAsyncScript<PageState>(
    `const [row, worker, done] = arguments;
     const text = (e) => e.textContent.replace(/\\s+/g, ' ').trim();
     const state = document.querySelector(worker);
     const answered = performance.getEntriesByType('resource')
       .filter((e) => new URL(e.name).origin !== location.origin)
       .map((e) => ({ host: new URL(e.name).hostname, via: e.initiatorType }));
     fetch('./version.json', { cache: 'no-store' })
       .then((r) => r.json()).then((v) => v.version + ' ' + v.commit).catch(() => null)
       .then((version) => done({
         version, answered,
         sources: [...document.querySelectorAll(row)].map((e) => ({
           text: text(e),
           status: e.getAttribute('data-status'),
           records: e.getAttribute('data-count'),
         })),
         worker: state && {
           text: text(state),
           mode: state.getAttribute('data-mode'),
           messages: state.getAttribute('data-messages'),
         },
       }));`,
    css('sourceRow'),
    css('workerState'),
  );

/** One small request to each data source from the page itself: may this origin read it? */
const PROBES: Record<string, string> = {
  'wiski.tirol.gv.at': 'https://wiski.tirol.gv.at/lawine/produkte/ogd.geojson',
  'api-weather.services.siag.it':
    'https://api-weather.services.siag.it/api/v2/station?categoryId=3&lang=de&format=json',
  'dataset.api.hub.geosphere.at':
    'https://dataset.api.hub.geosphere.at/v1/station/current/tawes-v1-10min?parameters=SCHNEE&station_ids=11320',
  'tourism.opendatahub.com':
    'https://tourism.opendatahub.com/v1/ODHActivityPoi?pagesize=1&fields=Id',
  'api.open-meteo.com':
    'https://api.open-meteo.com/v1/forecast?latitude=47.6&longitude=11.9&current=snow_depth',
};

const probe = (browser: Browser): Promise<Record<string, string>> =>
  browser.driver.executeAsyncScript<Record<string, string>>(
    `const [probes, done] = arguments;
     Promise.all(Object.entries(probes).map(([host, address]) =>
       fetch(address, { cache: 'no-store', signal: AbortSignal.timeout(15000) })
         .then(async (r) => [host, 'HTTP ' + r.status + ', ' + (await r.text()).length + ' characters readable'])
         .catch((e) => [host, 'blocked or failed: ' + e.message])))
       .then((list) => done(Object.fromEntries(list)));`,
    PROBES,
  );

async function check(name: BrowserName): Promise<Result> {
  const result: Result = {
    browser: name,
    version: '',
    openedAt: new Date().toISOString(),
    page: null,
    markers: 0,
    stationsLoaded: 0,
    cors: {},
    errors: [],
    problems: [],
  };
  let browser: Browser | null = null;
  try {
    browser = await startBrowser(name, process.env['LIVE_PROXY'] ?? null);
    result.version = (await browser.driver.getCapabilities()).getBrowserVersion() ?? 'unknown';
    await browser.resize(1440, 900);
    await browser.driver.get(url);
    await sleep(4000);
    writeFileSync(`${folder}/${name}-1440.png`, await browser.driver.takeScreenshot(), 'base64');
    await browser.driver.findElement(By.css(css('sources'))).click();

    // Wait until no source is loading, at most 45 seconds.
    const end = Date.now() + 45_000;
    do {
      await sleep(1000);
      result.page = await readPage(browser);
    } while (
      Date.now() < end &&
      (result.page.sources.length === 0 ||
        result.page.sources.some(({ status }) => status === 'loading' || status === 'idle'))
    );
    result.markers = (await browser.driver.findElements(By.css(LEAFLET.marker))).length;
    // Errors of the page itself. The probes below can add errors of their own.
    result.errors = [...browser.errors];
    writeFileSync(`${folder}/${name}-sources.png`, await browser.driver.takeScreenshot(), 'base64');
    await browser.driver.findElement(By.css('[data-testid=dialog-close]')).click();
    await browser.resize(390, 844);
    await sleep(1000);
    writeFileSync(`${folder}/${name}-390.png`, await browser.driver.takeScreenshot(), 'base64');
    result.cors = await probe(browser);

    // Last, so that the other pictures stay light and a problem here loses no result.
    await browser.resize(1440, 900);
    await switchToDark(browser);
    await sleep(2000);
    const theme = await browser.driver.executeScript<string>(
      'return document.documentElement.dataset.theme',
    );
    if (theme !== 'dark') result.problems.push(`The page is "${theme}", wanted "dark"`);
    const dark = await browser.driver.takeScreenshot();
    writeFileSync(`${folder}/${name}-1440-dark.png`, dark, 'base64');
  } catch (error) {
    result.problems.push(error instanceof Error ? error.message : String(error));
  } finally {
    await browser?.close();
  }
  judge(result);
  return result;
}

function judge(result: Result): void {
  const { page, problems } = result;
  if (page === null) return;
  if (page.version === null) problems.push('version.json is missing');
  const loaded = page.sources.filter(({ status }) => status === 'ok');
  result.stationsLoaded = loaded.reduce((sum, { records }) => sum + Number(records ?? 0), 0);
  if (page.sources.length === 0) problems.push('The page shows no list of sources');
  else if (loaded.length === 0) problems.push('No source is loaded');
  for (const { status, text } of page.sources) {
    if (status !== 'ok') problems.push(`Source is "${status ?? 'unknown'}": ${text}`);
  }
  if (result.markers === 0) problems.push('The map shows no marker');
  const mode = page.worker?.mode ?? page.worker?.text ?? '';
  if (mode !== 'worker') problems.push(`The web worker is not active: "${mode}"`);
  for (const [host, answer] of Object.entries(result.cors)) {
    if (!answer.startsWith('HTTP 200')) problems.push(`${host}: ${answer}`);
  }
  if (result.errors.length > 0) problems.push(`${result.errors.length} errors in the console`);
}

mkdirSync(folder, { recursive: true });
const missingProbe = Object.keys(PROBES).filter((host) => !(host in SOURCES));
if (missingProbe.length > 0) throw new Error(`Unknown hosts: ${missingProbe.join(', ')}`);

const results = await Promise.all(names.map(check));
writeFileSync(`${folder}/report.json`, `${JSON.stringify({ url, results }, null, 2)}\n`);
for (const { browser, version, page, markers, stationsLoaded, problems } of results) {
  console.log(
    `${browser} ${version}: page ${page?.version ?? 'unknown'}, ${markers} markers, ` +
      `${stationsLoaded} records, ${problems.length === 0 ? 'all good' : 'PROBLEMS'}`,
  );
  for (const problem of problems) console.log(`- ${problem}`);
}
console.log(`Report: ${folder}/report.json`);
if (results.some(({ problems }) => problems.length > 0)) process.exit(1);
