// SPDX-License-Identifier: GPL-3.0-or-later
// One suite for both browsers.
// E2E_BROWSER  chrome (default) or firefox
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { after, afterEach, before, beforeEach, test } from 'node:test';
import { type Actions, By, Key, type WebElement } from 'selenium-webdriver';
import { type Browser, startBrowser, wantedBrowser } from '#e2e/browser';
import { css, LEAFLET, TEST_IDS, type TestId } from '#e2e/selectors';
import {
  type Barrier,
  type Site,
  startBarrier,
  startSite,
  startUpstream,
  type Upstream,
} from '#e2e/servers';

const name = wantedBrowser();
const reports = `artifacts/e2e-${name}`;
const WAIT = 15_000;

let barrier: Barrier;
let browser: Browser;
let upstream: Upstream;
let site: Site;

before(async () => {
  mkdirSync(reports, { recursive: true });
  barrier = await startBarrier();
  browser = await startBrowser(name, barrier.address);
});
after(async () => {
  await browser?.close();
  await barrier?.close();
});
beforeEach(async () => {
  upstream = await startUpstream();
  site = await startSite('dist', upstream);
  browser.errors.length = 0;
  barrier.refused.length = 0;
  await browser.resize(1440, 900);
});
afterEach(async (context) => {
  const file = context.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
  const picture = await browser.driver.takeScreenshot().catch(() => null);
  if (picture !== null) writeFileSync(`${reports}/${file}.png`, picture, 'base64');
  // Stops timers and requests of the page before its servers go away.
  await browser.driver.get('about:blank');
  await site.close();
  await upstream.close();
  assert.deepEqual(barrier.refused, [], 'The page asked a host without a planned answer');
});

const all = (selector: string): Promise<WebElement[]> =>
  browser.driver.findElements(By.css(selector));

async function until<T>(what: string, check: () => Promise<T | false | null>): Promise<T> {
  let last = '';
  const end = Date.now() + WAIT;
  while (Date.now() < end) {
    try {
      const value = await check();
      if (value !== false && value !== null) return value;
    } catch (error) {
      // The page may replace an element while we look at it.
      last = error instanceof Error ? ` (${error.message})` : '';
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Waited ${WAIT / 1000} s in vain: ${what}${last}`);
}

/** The first visible element of this kind. */
const visible = (id: TestId): Promise<WebElement> =>
  until(`${id} is visible`, async () => {
    for (const element of await all(css(id))) if (await element.isDisplayed()) return element;
    return null;
  });

const markerCount = async (): Promise<number> => (await all(LEAFLET.marker)).length;

/** Snow stations only: the map also has places, groups and the start point without any source. */
const stationMarkers = (): Promise<string[]> =>
  browser.driver.executeScript(
    'return [...document.querySelectorAll(".leaflet-marker-icon.station")].map((e) => e.textContent).sort()',
  );

const textOf = (id: TestId): Promise<string> =>
  browser.driver.executeScript(
    'return document.querySelector(arguments[0])?.textContent ?? ""',
    css(id),
  );

/** The states of all sources in the open panel, for example ["ok", "error"]. */
const sourceStates = (): Promise<string[]> =>
  browser.driver.executeScript(
    'return [...document.querySelectorAll(arguments[0])].map((e) => /state-([a-z]+)/.exec(e.className)?.[1] ?? "")',
    css('sourceRow'),
  );

/** The page can redraw a button while data arrives. Then the click needs a second try. */
const press = (id: TestId): Promise<boolean> =>
  until(`${id} takes a click`, async () => {
    await (await visible(id)).click();
    return true;
  });

async function openSources(): Promise<void> {
  await press('sources');
  await visible('sourcePanel');
}

async function open(): Promise<void> {
  await browser.driver.get(site.url);
  await until('the map shows markers', async () => (await markerCount()) > 0);
  await until('a source is loaded', async () => /[1-9]\d*\/\d+/.test(await textOf('progress')));
}

/** Leaflet writes the zoom as "scale(...)" into this element. */
const zoomScale = (): Promise<number> =>
  browser.driver.executeScript(
    'return Number(/scale\\(([\\d.]+)\\)/.exec(document.querySelector(arguments[0]).style.transform)?.[1])',
    LEAFLET.zoomProxy,
  );
const panePosition = (): Promise<string> =>
  browser.driver.executeScript(
    'return document.querySelector(arguments[0]).style.transform',
    LEAFLET.pane,
  );

test('the page loads without errors', async () => {
  await open();
  await visible('list');
  assert.deepEqual(browser.errors, []);
  assert.deepEqual(site.missing, [], 'Missing files');
  assert.ok(upstream.requests.length > 0, 'The page asked no source');
});

for (const width of [320, 390, 768, 1440]) {
  test(`no horizontal overflow at ${width} px`, async () => {
    await browser.resize(width, width < 700 ? 720 : 900);
    await open();
    const [inner, scroll] = await browser.driver.executeScript<[number, number]>(
      'return [innerWidth, Math.max(document.documentElement.scrollWidth, document.body.scrollWidth)]',
    );
    assert.equal(inner, width);
    assert.ok(scroll <= width, `The page is ${scroll} px wide in a window of ${width} px`);
  });
}

test('the map zooms with the button and the wheel and pans with a drag', async () => {
  await open();
  const map = await visible('map');
  const start = await zoomScale();
  await browser.driver.findElement(By.css(LEAFLET.zoomIn)).click();
  const closer = await until('the button zooms in', async () => {
    const scale = await zoomScale();
    return scale > start && scale;
  });
  // Leaflet ignores the wheel while a zoom animation runs.
  await new Promise((resolve) => setTimeout(resolve, 500));
  // The published types do not know scroll() yet.
  const actions = browser.driver.actions() as Actions & {
    scroll(x: number, y: number, deltaX: number, deltaY: number, origin: WebElement): Actions;
  };
  await actions.scroll(0, 0, 0, 240, map).perform();
  await until('the wheel zooms out', async () => (await zoomScale()) < closer);
  await new Promise((resolve) => setTimeout(resolve, 500));

  const before = await panePosition();
  await browser.driver
    .actions()
    .move({ origin: map, x: 60, y: 60 })
    .press()
    .move({ origin: map, x: 0, y: 20, duration: 200 })
    .move({ origin: map, x: -40, y: -20, duration: 200 })
    .release()
    .perform();
  await until('the drag moves the map', async () => (await panePosition()) !== before);
});

test('a card opens the detail with the official link', async () => {
  await open();
  await press('card');
  await visible('detail');
  // New data redraws the detail, so look for the link again until it answers.
  const href = await until('the official link', async () =>
    (await visible('officialLink')).getAttribute('href'),
  );
  assert.match(href, /^https?:\/\//);
});

const look = (): Promise<string> =>
  browser.driver.executeScript('return document.documentElement.dataset.theme');
const language = (): Promise<string> =>
  browser.driver.executeScript('return document.documentElement.lang');
const snowfall = (): Promise<string> =>
  browser.driver.executeScript(
    `const e = document.querySelector(arguments[0]);
     return String(e.getAttribute('aria-pressed') ?? e.getAttribute('aria-checked') ?? e.checked)`,
    css('snowfallSwitch'),
  );

for (const [id, state] of [
  ['themeSwitch', look],
  ['snowfallSwitch', snowfall],
] as const) {
  test(`${id} works and survives a reload`, async () => {
    await open();
    const first = await state();
    // The theme switch has three steps; one of them can look like the start.
    await press(id);
    await new Promise((resolve) => setTimeout(resolve, 400));
    if ((await state()) === first) await press(id);
    const second = await until(`${id} changes the page`, async () => {
      const value = await state();
      return value !== first && value;
    });
    await browser.driver.navigate().refresh();
    await visible('map');
    await until(`${id} is still changed`, async () => (await state()) === second);
  });
}

/** The language files that the browser has loaded, for example ["fr"]. */
const loadedLanguages = (): Promise<string[]> =>
  browser.driver.executeScript(
    `return performance.getEntriesByType('resource')
       .map((e) => /assets\\/(fr|es|it)-[^/]*\\.js$/.exec(e.name)?.[1]).filter(Boolean)`,
  );
/** The data-testid of the element with the focus, else its tag name. */
const focused = (): Promise<string> =>
  browser.driver.executeScript(
    'const e = document.activeElement; return e.dataset.testid ?? e.tagName',
  );
const pressKey = (...keys: string[]): Promise<void> =>
  browser.driver
    .actions()
    .sendKeys(...keys)
    .perform();
const langMenuIsOpen = (): Promise<boolean> =>
  browser.driver.executeScript(
    'return document.querySelector(arguments[0]).hidden === false',
    css('langMenu'),
  );

test('a language loads when somebody chooses it, and survives a reload', async () => {
  await open();
  assert.equal(await language(), 'de');
  assert.deepEqual(await loadedLanguages(), [], 'The first load grew');
  await press('langSwitch');
  await press('langFr');
  await until('the page is French', async () => (await language()) === 'fr');
  assert.deepEqual(await loadedLanguages(), ['fr']);
  assert.equal(await focused(), 'lang-switch');
  assert.match(await browser.driver.getCurrentUrl(), /lang=fr/);
  // The address names the language too, so the reload uses the stored choice alone.
  await browser.driver.get('about:blank');
  await browser.driver.get(site.url);
  await until('the page is French again', async () => (await language()) === 'fr');
  await press('card');
  await visible('detail');
  // The language is in the memory of the page, so it also works without a network.
  site.online = false;
  await press('langSwitch');
  await pressKey(Key.HOME, Key.ENTER);
  await until('the page is German', async () => (await language()) === 'de');
  await press('langSwitch');
  await press('langFr');
  await until('the page is French offline', async () => (await language()) === 'fr');
  assert.deepEqual(browser.errors, [], 'For example a file that the security policy blocks');
  assert.deepEqual(site.missing, []);
});

test('a language that does not load leaves the page as it is', async () => {
  await open();
  site.online = false;
  await press('langSwitch');
  await press('langEs');
  await until('the page says so', async () => /Español/.test(await textOf('toast')));
  assert.equal(await language(), 'de');
  // The same page, not a new one: a browser could remember that the file failed.
  site.online = true;
  await press('langSwitch');
  await press('langEs');
  await until('the next try works', async () => (await language()) === 'es');
});

test('the language list works with the keyboard', async () => {
  await open();
  await press('langSwitch');
  await pressKey(Key.END);
  assert.equal(await focused(), 'lang-it');
  await pressKey(Key.ARROW_DOWN);
  assert.equal(await focused(), 'lang-en');
  await pressKey(Key.ESCAPE);
  assert.equal(await langMenuIsOpen(), false);
  assert.equal(await focused(), 'lang-switch');
  await pressKey(Key.ARROW_DOWN);
  assert.equal(await langMenuIsOpen(), true);
  await pressKey(Key.TAB);
  assert.equal(await langMenuIsOpen(), false);
  assert.equal(await focused(), 'refresh');
  await press('langSwitch');
  await (await visible('map')).click();
  assert.equal(await langMenuIsOpen(), false);
});

/** Entries that are smaller than a finger or reach out of the window. */
const badEntries = (): Promise<string[]> =>
  browser.driver.executeScript(
    `return [...document.querySelectorAll(arguments[0] + ' button')].filter((e) => {
       const box = e.getBoundingClientRect();
       return box.height < 44 || box.width < 44 || box.left < 0 || box.right > innerWidth ||
         box.top < 0 || box.bottom > innerHeight;
     }).map((e) => e.dataset.testid)`,
    css('langMenu'),
  );

for (const width of [320, 390, 1440]) {
  test(`the language list fits at ${width} px`, async () => {
    await browser.resize(width, width < 700 ? 640 : 900);
    await open();
    const phone = width < 900;
    if (phone) await press('menu');
    await press('langSwitch');
    assert.equal(await langMenuIsOpen(), true);
    assert.deepEqual(await badEntries(), []);
    if (phone) {
      await pressKey(Key.ESCAPE);
      assert.equal(await langMenuIsOpen(), false);
      await visible('themeSwitch');
      await press('langSwitch');
    }
    await press('langIt');
    await until('the page is Italian', async () => (await language()) === 'it');
    assert.equal(await (await visible('langSwitch')).isDisplayed(), true);
    assert.equal(await focused(), 'lang-switch');
  });
}

/** Buttons and labels whose words do not fit into their box, or whose box is cut at the side. */
const cutWords = (): Promise<string[]> =>
  browser.driver.executeScript(
    `return [...document.querySelectorAll('button, .button, .chip, .segments span, .tips li, .reasons li, .toggle')]
       .filter((e) => {
         // Firefox also measures what a closed legend hides.
         if (!e.checkVisibility()) return false;
         const box = e.getBoundingClientRect();
         // The quick filters scroll sideways on purpose. Hidden names are one pixel wide.
         if (box.width <= 1 || e.closest('.sr-only, .quick, .leaflet-container')) return false;
         const frame = (e.closest('dialog') ?? document.documentElement).getBoundingClientRect();
         return e.scrollWidth > e.clientWidth + 1 || box.left < frame.left - 1 || box.right > frame.right + 1;
       })
       .map((e) => e.textContent)`,
  );

test('the toolbar fits also with a wide font', async () => {
  for (const lang of ['de', 'en', 'fr', 'es', 'it']) {
    await browser.driver.get('about:blank');
    await browser.driver.get(`${site.url}#map=8/47.6000/11.6000&lang=${lang}`);
    await until(`the page is ${lang}`, async () => (await language()) === lang);
    await until('all sources have answered', async () => /6\/6/.test(await textOf('progress')));
    // Each system brings its own font. This one is about a tenth wider than the usual ones.
    // The security policy of the page blocks a style element, but not a sheet made by a script.
    const font = await browser.driver.executeScript<string>(
      `const sheet = new CSSStyleSheet();
       sheet.replaceSync('* { font-family: "DejaVu Sans", Verdana, sans-serif !important }');
       document.adoptedStyleSheets = [sheet];
       return getComputedStyle(document.querySelector('header button')).fontFamily`,
    );
    assert.match(font, /DejaVu Sans/);
    for (const width of [900, 1001, 1024, 1261, 1280, 1301, 1366, 1431, 1440]) {
      await browser.resize(width, 900);
      assert.deepEqual(await cutWords(), [], `${lang} at ${width} px`);
    }
  }
});

for (const lang of ['de', 'en', 'fr', 'es', 'it']) {
  test(`the texts in ${lang} fit on the page`, async () => {
    for (const width of [320, 390, 900, 1024, 1440]) {
      await browser.resize(width, width < 700 ? 720 : 900);
      await browser.driver.get('about:blank');
      await browser.driver.get(`${site.url}#map=8/47.6000/11.6000&lang=${lang}`);
      await until(`the page is ${lang}`, async () => (await language()) === lang);
      await until('a source is loaded', async () => /[1-9]\d*\/\d+/.test(await textOf('progress')));
      const check = async (part: string): Promise<void> => {
        const scroll = await browser.driver.executeScript<number>(
          'return Math.max(document.documentElement.scrollWidth, document.body.scrollWidth)',
        );
        assert.ok(scroll <= width, `${part} is ${scroll} px wide in a window of ${width} px`);
        assert.deepEqual(await cutWords(), [], `${part} at ${width} px`);
      };
      await check('the list');
      const legendBox = await browser.driver.findElement(By.css(css('legend')));
      const legend = (open: boolean): Promise<void> =>
        browser.driver.executeScript('arguments[0].open = arguments[1]', legendBox, open);
      await legend(true);
      await check('the legend');
      await legend(false);
      // Between the phone and the wide layout only the toolbar is tight.
      if (width === 900 || width === 1024) continue;
      await press('card');
      await visible('detail');
      await check('the detail');
      await press('filtersOpen');
      await visible('filterDialog');
      await check('the filter window');
    }
  });
}

test('the web worker is active', async () => {
  await open();
  await openSources();
  const read = async (): Promise<number> => {
    const box = await visible('workerState');
    assert.match((await box.getAttribute('class')) ?? '', /worker-worker/);
    return Number(/\d+/.exec(await textOf('workerState'))?.[0]);
  };
  const first = await until('the worker answered', async () => (await read()) > 0 && read());
  await press('refresh');
  await until('the message count grows', async () => (await read()) > first);
  assert.ok(site.workerScripts.length > 0, 'The browser loaded no worker script');
});

for (const fault of ['http-500', 'cut', 'malformed'] as const) {
  test(`one source fails (${fault}), the others show`, async () => {
    upstream.faults.set('wiski.tirol.gv.at', fault);
    await open();
    await openSources();
    await until('one source failed and the other five are loaded', async () => {
      const states = (await sourceStates()).sort().join();
      return states === 'error,ok,ok,ok,ok,ok';
    });
    const names = (await stationMarkers()).join();
    assert.match(names, /TESTBRUCK|Testbruck/, 'No station of a source that works');
    assert.doesNotMatch(names, /Testhorn/, 'A station of the failed source');
  });
}

test('the page keeps its data when the network goes away', async () => {
  await open();
  await openSources();
  await until('no source is loading', async () =>
    (await sourceStates()).every((state) => state === 'ok'),
  );
  const before = await stationMarkers();
  assert.ok(before.length > 0, 'No station on the map');
  upstream.online = false;
  site.online = false;
  await press('refresh');
  // The page tries three times. The weather is younger than one hour, so nobody asks for it again.
  await until('every source that was asked again has given up', async () => {
    const states = (await sourceStates()).sort().join();
    return states === 'ok,stale,stale,stale,stale,stale';
  });
  assert.deepEqual(await stationMarkers(), before);
});

test('the keyboard focus survives the phone menu and the windows', async () => {
  await browser.resize(390, 720);
  await open();
  const enter = async (id: TestId): Promise<void> => {
    await until(`${id} takes the focus`, async () => {
      const element = await visible(id);
      await browser.driver.executeScript('arguments[0].focus()', element);
      return (await focused()) === TEST_IDS[id];
    });
    await browser.driver.actions().sendKeys(Key.ENTER).perform();
  };
  await enter('menu');
  await enter('themeSwitch');
  assert.equal(await focused(), TEST_IDS.themeSwitch);
  await enter('about');
  await visible('dialogClose');
  await browser.driver.actions().sendKeys(Key.ESCAPE).perform();
  await until('the focus is on the title', async () => (await focused()) === 'H2');
  // The list draws this button again while the window is open.
  await enter('filtersOpen');
  await browser.driver.executeScript(
    'const e = arguments[0]; e.value = "80"; e.dispatchEvent(new Event("input", { bubbles: true }))',
    await visible('filterSnow'),
  );
  await browser.driver.actions().sendKeys(Key.ESCAPE).perform();
  await until('the focus is back', async () => (await focused()) === TEST_IDS.filtersOpen);
});

test('a message is visible inside the source window on a phone', async () => {
  await browser.resize(390, 720);
  await open();
  await openSources();
  await press('refresh');
  await press('refresh');
  await until('nothing covers the message', () =>
    browser.driver.executeScript(
      `const e = document.querySelector(arguments[0]);
       const { left, top, width, height } = e.getBoundingClientRect();
       return e.textContent !== '' &&
         document.elementFromPoint(left + width / 2, top + height / 2) === e`,
      css('sourceStatus'),
    ),
  );
});

test('the page works in a browser without popovers', async () => {
  const stop = await browser.beforePage(`() => {
    for (const name of ['popover', 'showPopover', 'hidePopover', 'togglePopover'])
      delete HTMLElement.prototype[name];
    const { matches } = Element.prototype;
    Element.prototype.matches = function (selector) {
      if (selector.includes(':popover-open')) throw new SyntaxError(selector);
      return matches.call(this, selector);
    };
    // The real button still knows popovers.
    document.addEventListener('click', (event) => {
      if (event.target.closest('[popovertarget]')) event.preventDefault();
    }, true);
  }`);
  try {
    await browser.resize(390, 720);
    await open();
    await press('menu');
    await press('themeSwitch');
    await visible('themeSwitch');
    assert.deepEqual(browser.errors, []);
  } finally {
    await stop();
  }
});

test('a direct reload works under the project path', async () => {
  await open();
  await browser.driver.navigate().refresh();
  await until('the map shows markers again', async () => (await markerCount()) > 0);
  assert.equal(new URL(await browser.driver.getCurrentUrl()).pathname, '/rodelfuchs/');
  assert.deepEqual(site.missing, []);
});

test('axe-core finds no serious or critical issue', async () => {
  await open();
  await browser.driver.executeScript(readFileSync('node_modules/axe-core/axe.min.js', 'utf8'));
  const violations = await browser.driver.executeAsyncScript<
    { id: string; impact: string; nodes: { target: string[] }[] }[]
  >(
    `const done = arguments[arguments.length - 1];
     axe.run(document, { resultTypes: ['violations'] }).then((r) => done(r.violations));`,
  );
  const bad = violations
    .filter(({ impact }) => impact === 'serious' || impact === 'critical')
    .map(({ id, nodes }) => `${id}: ${nodes.map((node) => node.target.join(' ')).join(', ')}`);
  assert.deepEqual(bad, []);
});
