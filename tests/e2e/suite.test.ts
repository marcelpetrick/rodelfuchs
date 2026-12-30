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

test('the handle and the links to a source have room for a finger (REQ-058)', async () => {
  await browser.resize(390, 844);
  await open();
  const small = (selector: string): Promise<string[] | null> =>
    browser.driver.executeScript(
      `const all = [...document.querySelectorAll(arguments[0])]
         .map((e) => e.getBoundingClientRect()).filter((box) => box.width > 0);
       return all.length === 0 ? null
         : all.filter((box) => box.height < 44).map((box) => box.width + ' x ' + box.height);`,
      selector,
    );
  assert.deepEqual(await small('.sheet-handle'), []);
  await press('card');
  await visible('detail');
  // The first card needs a link to a source. Without one the test would prove nothing.
  assert.deepEqual(await until('a link to a source', () => small('.source')), []);
});

test('on a phone the price and the route come first, and two places fit side by side (REQ-092)', async () => {
  await browser.resize(360, 780);
  await open();
  // Without the bar of the comparison, which takes a part of the list later. After a new window
  // size the list slides to its height, so two looks must see the same.
  let height = 0;
  await until('the list has its height', async () => {
    const before = height;
    height = await browser.driver.executeScript<number>(
      `return document.querySelector('.panel').getAnimations().length > 0
         ? 0 : document.querySelector('.panel-body').clientHeight`,
    );
    return height > 0 && height === before;
  });
  let first = '';
  for (const index of [0, 1]) {
    // The order can change while data arrives, so the second place is named by its id.
    const id = await until('a card opens', () =>
      browser.driver.executeScript<string | null>(
        `const card = [...document.querySelectorAll(arguments[0])]
           .find(({ dataset }) => dataset.id !== arguments[1]);
         card?.querySelector('.card-open').click();
         return card?.dataset.id ?? null;`,
        css('card'),
        first,
      ),
    );
    first ||= id;
    await visible('detail');
    const [price, route] = await browser.driver.executeScript<number[]>(
      `const list = document.querySelector('.panel-body');
       const start = list.getBoundingClientRect().top - list.scrollTop;
       const end = (name) => document.querySelector(name).getBoundingClientRect().bottom - start;
       return [end(arguments[0] + ' strong'), end(arguments[1])];`,
      css('detailPrice'),
      css('directions'),
    );
    const where = `place ${index}: price ${price}, route ${route}, list ${height} px`;
    assert.ok((price ?? 0) < (route ?? 0), where);
    // At most one swipe over the height of the list.
    assert.ok((route ?? Infinity) <= 2 * height, where);
    await browser.driver.executeScript(
      'document.querySelector(arguments[0]).click()',
      css('compareToggle'),
    );
    if (index === 0) {
      assert.match(await textOf('compareOpen'), /Noch ein Ziel wählen/);
      await press('compareOpen');
      assert.equal((await all(css('compareDialog'))).length, 0);
      await press('detail');
      await visible('card');
    }
  }
  await press('compareOpen');
  await visible('compareDialog');
  const [hidden, scrolls] = await browser.driver.executeScript<number[]>(
    `const { scrollWidth, clientWidth } = document.querySelector('.table-scroll');
     return [scrollWidth - clientWidth, document.documentElement.scrollWidth - innerWidth];`,
  );
  assert.equal(hidden, 0, `${hidden} px of the two places are not in view`);
  assert.ok((scrolls ?? 1) <= 0, 'The page scrolls sideways');
  assert.deepEqual(browser.errors, []);
  await browser.resize(390, 844);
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

/** Ten times "i" in DejaVu Sans at 100 px. Hinting moves it by 2 px. Noto Sans has 258. */
const DEJAVU_WIDTH = 278;

test('the toolbar fits also with a wide font', async () => {
  // The style of an element names the wanted font also when it is not installed. The width does not lie.
  const width = await browser.driver.executeScript<number>(
    `const pen = document.createElement('canvas').getContext('2d');
     pen.font = '100px "DejaVu Sans", monospace';
     return pen.measureText('iiiiiiiiii').width`,
  );
  assert.ok(
    Math.abs(width - DEJAVU_WIDTH) < 3,
    `The font "DejaVu Sans" is not installed (width ${width}, wanted ${DEJAVU_WIDTH}), ` +
      'so this test cannot check a wide font. Install it: docs/workflow.md#browser-tests',
  );
  for (const lang of ['de', 'en', 'fr', 'es', 'it']) {
    await browser.driver.get('about:blank');
    await browser.driver.get(`${site.url}#map=8/47.6000/11.6000&lang=${lang}`);
    await until(`the page is ${lang}`, async () => (await language()) === lang);
    await until('all sources have answered', async () => /6\/6/.test(await textOf('progress')));
    // Each system brings its own font. This one is about a tenth wider than the usual ones.
    // The security policy of the page blocks a style element, but not a sheet made by a script.
    const font = await browser.driver.executeScript<string>(
      `const sheet = new CSSStyleSheet();
       sheet.replaceSync('* { font-family: "DejaVu Sans" !important }');
       document.adoptedStyleSheets = [sheet];
       return getComputedStyle(document.querySelector('header button')).fontFamily`,
    );
    assert.match(font, /DejaVu Sans/);
    for (const width of [900, 1001, 1024, 1261, 1280, 1301, 1366, 1440, 1480, 1481]) {
      await browser.resize(width, 900);
      assert.deepEqual(await cutWords(), [], `${lang} at ${width} px`);
    }
  }
});

test(
  'the pipeline gives the page the wide font',
  { skip: !process.env['FONTCONFIG_FILE'] },
  async () => {
    // A wrong path in FONTCONFIG_FILE is no error for the browser: it only takes a narrower font.
    const width = await browser.driver.executeScript<number>(
      `const pen = document.createElement('canvas').getContext('2d');
     pen.font = '100px system-ui';
     return pen.measureText('iiiiiiiiii').width`,
    );
    assert.ok(
      Math.abs(width - DEJAVU_WIDTH) < 3,
      `The font of the system is not "DejaVu Sans" (width ${width}, wanted ${DEJAVU_WIDTH}). ` +
        'Check config/fonts.conf and docs/workflow.md#browser-tests',
    );
  },
);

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

test('the page says which source does not load, on a small phone too', async () => {
  upstream.faults.set('wiski.tirol.gv.at', 'http-500');
  await browser.resize(320, 568);
  await open();
  await until('the notice names the data', async () => /Tirol/.test(await textOf('sourceNotice')));
  await until('the bar says so', async () => /1 Quelle/.test(await textOf('sources')));
  for (const id of ['sourceNoticeRetry', 'sourceNoticeDetails'] as const) {
    const isInView = await browser.driver.executeScript<boolean>(
      `const box = arguments[0].getBoundingClientRect();
       return document.elementFromPoint(box.x + box.width / 2, box.bottom - 4) === arguments[0];`,
      await visible(id),
    );
    assert.ok(isInView, `${id} is not in view`);
  }
  const [width, content] = await browser.driver.executeScript<number[]>(
    'return [innerWidth, document.documentElement.scrollWidth]',
  );
  assert.ok((content ?? 0) <= (width ?? 0), `${content} px in ${width} px`);
  upstream.faults.clear();
  await press('sourceNoticeRetry');
  await until('the notice is gone', async () => {
    const [notice] = await all(css('sourceNotice'));
    return (await notice?.isDisplayed()) === false;
  });
});

test('the page says that the pictures of the map do not load', async () => {
  upstream.faults.set('tile.openstreetmap.org', 'http-500');
  await open();
  await until('the map says so', async () => /Karte/.test(await textOf('mapNote')));
  upstream.faults.clear();
  await openSources();
  await press('refresh');
  await until('the pictures are back', async () => {
    const [note] = await all(css('mapNote'));
    return (await note?.isDisplayed()) === false;
  });
});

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
  // The menu has closed, and the control that opened the window is in it.
  await until('the focus is on the menu', async () => (await focused()) === TEST_IDS.menu);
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

/** Serious and critical findings of axe-core on the page as it is now. */
async function axeFindings(): Promise<string[]> {
  await browser.driver.executeScript(readFileSync('node_modules/axe-core/axe.min.js', 'utf8'));
  const violations = await browser.driver.executeAsyncScript<
    { id: string; impact: string; nodes: { target: string[] }[] }[]
  >(
    `const done = arguments[arguments.length - 1];
     axe.run(document, { resultTypes: ['violations'] }).then((r) => done(r.violations));`,
  );
  return violations
    .filter(({ impact }) => impact === 'serious' || impact === 'critical')
    .map(({ id, nodes }) => `${id}: ${nodes.map((node) => node.target.join(' ')).join(', ')}`);
}

test('axe-core finds no serious or critical issue', async () => {
  await open();
  assert.deepEqual(await axeFindings(), []);
});

// The snow map (REQ-088)

const HEIGHT_HOST = 's3.amazonaws.com';
const heightRequests = (): number =>
  upstream.requests.filter((url) => url.includes(HEIGHT_HOST)).length;

/** Opens a view between four stations with a depth. The markers are off, so none is in the way. */
async function showBetweenStations(layers: string, lang = 'de'): Promise<void> {
  await browser.driver.get('about:blank');
  await browser.driver.get(`${site.url}#map=10/47.3000/11.5500&lang=${lang}&layers=${layers}`);
}
async function openBetweenStations(layers: string, lang = 'de'): Promise<void> {
  await showBetweenStations(layers, lang);
  await until('all sources have answered', async () => /6\/6/.test(await textOf('progress')));
}

/** Tiles with a strong colour. The hatching of "no data" is much weaker. */
const colouredTiles = (): Promise<number> =>
  browser.driver.executeScript(
    `return [...document.querySelectorAll('.leaflet-snow-pane canvas')].filter((e) =>
       e.getContext('2d').getImageData(0, 0, e.width, e.height).data
         .some((value, i) => i % 4 === 3 && value > 150)).length`,
  );
const coloursAppear = (): Promise<boolean> =>
  until('colours appear', async () => (await colouredTiles()) > 0);
const snowIsOn = async (): Promise<boolean> =>
  (await (await visible('snowMap')).getAttribute('aria-pressed')) === 'true';
const credits = (): Promise<string> =>
  browser.driver.executeScript(
    'return document.querySelector(arguments[0]).textContent',
    LEAFLET.credits,
  );
const openLegend = (): Promise<void> =>
  browser.driver.executeScript('document.querySelector(arguments[0]).open = true', css('legend'));
const popupText = (): Promise<string> =>
  until('the popup has its answer', async () => {
    const text = await textOf('snowPopup');
    // It opens at once and fills when the height of the point is there.
    return text !== '' && !/Höhen laden noch|heights are still loading/.test(text) && text;
  });

test('the snow map shows colours, explains itself and survives a reload', async () => {
  await openBetweenStations('-');
  assert.equal(await snowIsOn(), false);
  assert.equal(heightRequests(), 0, 'The page asked for heights without the snow map');
  assert.doesNotMatch(await credits(), /EU-DEM/);

  await press('snowMap');
  assert.equal(await snowIsOn(), true);
  await coloursAppear();
  assert.match(await credits(), /Copernicus.*EU-DEM.*Digitales Geländemodell/);
  assert.match(await (await visible('snowKey')).getText(), /200\+/);
  await openLegend();
  assert.match(await textOf('snowLegend'), /Berechnet aus \d+ Stationen/);

  await (await visible('map')).click();
  assert.match(await popupText(), /≈ \d+ cm \(berechnet\)/);
  assert.match(await popupText(), /Test(wiese|bruck|kirch|horn)/i);

  await until('the link names the layer', async () =>
    /layers=[a-z-]*n/.test(await browser.driver.getCurrentUrl()),
  );
  // Without a link, so the stored setting alone counts.
  await browser.driver.get('about:blank');
  await browser.driver.get(site.url);
  await until('the snow map is still on', snowIsOn);

  await press('snowMap');
  await browser.driver.get('about:blank');
  await browser.driver.get(site.url);
  assert.equal(await snowIsOn(), false);
  const before = heightRequests();
  await browser.driver.findElement(By.css(LEAFLET.zoomIn)).click();
  await new Promise((resolve) => setTimeout(resolve, 1000));
  assert.equal(heightRequests(), before, 'The page asked for heights without the snow map');
  assert.deepEqual(browser.errors, []);
});

test('a link carries the snow map, and the keyboard reads its value', async () => {
  await openBetweenStations('n', 'en');
  assert.equal(await snowIsOn(), true);
  await coloursAppear();
  await browser.driver.executeScript('arguments[0].focus()', await visible('map'));
  await pressKey(Key.ENTER);
  assert.match(await popupText(), /≈ \d+ cm/);
  assert.equal(await focused(), TEST_IDS.snowPopup);
  await pressKey(Key.ESCAPE);
  await until('the focus is on the map again', async () => (await focused()) === TEST_IDS.map);
  assert.deepEqual(browser.errors, []);
});

test('the snow map has no value far out, and switching it on zooms in', async () => {
  const farOut = async (layers: string, lang = 'de'): Promise<void> => {
    await browser.driver.get('about:blank');
    await browser.driver.get(`${site.url}#map=6/47.3000/11.5500&lang=${lang}&layers=${layers}`);
    await until('all sources have answered', async () => /6\/6/.test(await textOf('progress')));
  };
  await browser.resize(320, 640);
  for (const lang of ['de', 'en', 'fr', 'es', 'it']) {
    await farOut('n', lang);
    await until(`the page is ${lang}`, async () => (await language()) === lang);
    assert.deepEqual(await overlaps(), [], lang);
    assert.deepEqual(await cutWords(), [], lang);
  }
  await browser.resize(1440, 900);
  await farOut('n');
  assert.match(await textOf('snowKey'), /Zoome näher heran/);
  await (await visible('map')).click();
  assert.match(await popupText(), /Keine Angabe hier.*Zoome näher heran/is);
  // Hatched everywhere: no colour, and no gap that looks like bare ground.
  const alphas = await browser.driver.executeScript<number[]>(
    `return [...document.querySelectorAll('.leaflet-snow-pane canvas')].flatMap((e) => {
       const data = e.getContext('2d').getImageData(0, 0, e.width, e.height).data;
       const alphas = data.filter((_, i) => i % 4 === 3);
       return [alphas.reduce((a, b) => Math.min(a, b)), alphas.reduce((a, b) => Math.max(a, b))];
     })`,
  );
  assert.ok(alphas.length > 0 && Math.min(...alphas) > 20 && Math.max(...alphas) < 120);
  assert.match(await browser.driver.getCurrentUrl(), /map=6\//);
  assert.equal(heightRequests(), 0, 'The page asked for heights that it cannot use');

  await press('snowMap');
  await farOut('-');
  await press('snowMap');
  await until('the map zooms in', async () =>
    /map=8\/47\.[23]/.test(await browser.driver.getCurrentUrl()),
  );
  await coloursAppear();
  assert.match(await textOf('snowKey'), /200\+/);
  assert.deepEqual(browser.errors, []);
});

test('the page says that the heights do not load, and the next try works', async () => {
  upstream.faults.set(HEIGHT_HOST, 'http-500');
  await openBetweenStations('-');
  await press('snowMap');
  await until('the page says so', async () => /Höhen/.test(await textOf('toast')));
  await (await visible('map')).click();
  assert.match(await popupText(), /Keine Angabe hier/i);
  assert.equal(await colouredTiles(), 0);
  upstream.faults.clear();
  await press('snowMap');
  await press('snowMap');
  await coloursAppear();
});

/** Pairs of controls on the map that lie on each other. */
const overlaps = (): Promise<string[]> =>
  browser.driver.executeScript(
    `const boxes = [...document.querySelectorAll(arguments[0])]
       .filter((e) => e.checkVisibility())
       .map((e) => [e.dataset.testid ?? e.className, e.getBoundingClientRect()]);
     return boxes.flatMap(([a, p], i) => boxes.slice(i + 1)
       .filter(([, q]) => p.left < q.right && q.left < p.right && p.top < q.bottom && q.top < p.bottom)
       .map(([b]) => a + ' / ' + b));`,
    [
      css('snowMap'),
      css('legend'),
      css('snowKey'),
      css('weatherMap'),
      css('weatherKey'),
      '.leaflet-control-zoom',
      '.leaflet-control-scale',
      LEAFLET.credits,
    ].join(),
  );

for (const width of [320, 390, 900, 1440]) {
  test(`the snow map fits at ${width} px and passes axe-core`, async () => {
    await browser.resize(width, width < 700 ? 640 : 900);
    for (const lang of ['de', 'en', 'fr', 'es', 'it']) {
      await openBetweenStations('n', lang);
      await until(`the page is ${lang}`, async () => (await language()) === lang);
      const button = await (await visible('snowMap')).getRect();
      assert.ok(button.height >= 44 && button.width >= 44, `${button.width} x ${button.height} px`);
      assert.deepEqual(await overlaps(), [], lang);
      const scroll = await browser.driver.executeScript<number>(
        'return Math.max(document.documentElement.scrollWidth, document.body.scrollWidth)',
      );
      assert.ok(scroll <= width, `${lang}: the page is ${scroll} px wide`);
      assert.deepEqual(await cutWords(), [], lang);
    }
    await coloursAppear();
    await browser.driver.executeScript('arguments[0].focus()', await visible('map'));
    await pressKey(Key.ENTER);
    await popupText();
    await openLegend();
    assert.deepEqual(await axeFindings(), []);
  });
}

// The weather on the map (REQ-089)

const FORECAST_HOST = 'api.open-meteo.com';
/** Only the requests of the weather on the map ask for the snow line. */
const forecasts = (): URL[] =>
  upstream.requests
    .filter((url) => url.includes(FORECAST_HOST) && url.includes('snowfall_height'))
    .map((url) => new URL(url));
const weatherIsOn = async (): Promise<boolean> =>
  (await (await visible('weatherMap')).getAttribute('aria-pressed')) === 'true';
/** The looks of all fields, for example ["weather-none", "weather-rain-2", "none"]. */
const fields = (): Promise<string[]> =>
  browser.driver.executeScript(
    `return [...new Set([...document.querySelectorAll('.leaflet-weather-pane svg.leaflet-zoom-animated path')]
       .map((e) => (e.getAttribute('fill') ?? '').replace(/^url\\("?#|"?\\)$/g, '')))].sort()`,
  );
const WET = ['none', 'weather-both-2', 'weather-none', 'weather-rain-2', 'weather-snow-2'];
const fieldsAppear = (): Promise<boolean> =>
  until('the fields have their values', async () => (await fields()).join() === WET.join());
const weatherPopup = (): Promise<string> =>
  until('the forecast of the point is there', async () => {
    const text = await textOf('weatherPopup');
    return /mm/.test(text) && text;
  });

/** The list has moved and the window has faded in. */
const atRest = (): Promise<boolean> =>
  until('all is at rest', () =>
    browser.driver.executeScript<boolean>(
      `return document.getAnimations().every((a) =>
         a.playState !== 'running' || a.effect.getTiming().iterations === Infinity
         // Firefox never ends an animation inside a closed legend.
         || !a.effect.target.checkVisibility())`,
    ),
  );

test('the weather shows rain and snow, answers a tap and survives a reload', async () => {
  await openBetweenStations('-');
  assert.equal(await weatherIsOn(), false);
  assert.equal(forecasts().length, 0, 'The page asked for the forecast without the weather');

  await press('weatherMap');
  await fieldsAppear();
  assert.equal(forecasts().length, 1);
  const points = forecasts()[0]?.searchParams.get('latitude')?.split(',').length ?? 0;
  assert.ok(points > 0 && points <= 120, `${points} points in one download`);
  assert.match(await textOf('weatherKey'), /Schnee ab etwa 1\.200–1\.700 m/);

  // The height stands in the middle of its own field and above the signs.
  const misplaced = await browser.driver.executeScript<number>(
    `return [...document.querySelectorAll('.weather-line')].filter((line) => {
       const box = line.firstElementChild.getBoundingClientRect();
       const at = line.getBoundingClientRect();
       return Math.abs(box.left + box.width / 2 - at.left) > 1
         || Math.abs(box.top + box.height / 2 - at.top) > 1
         || Number(getComputedStyle(line).zIndex) <= 200;
     }).length`,
  );
  assert.equal(misplaced, 0);

  await press('weatherAfternoon');
  assert.match(await textOf('weatherHour'), /^(Mo|Di|Mi|Do|Fr|Sa|So) 14 Uhr$/);
  await (await visible('map')).click();
  const text = await weatherPopup();
  assert.match(text, /Vorhersage, Modell.*13–14 Uhr.*Regen 1,2 mm.*9–16 Uhr.*Regen 8,4 mm/s);
  assert.match(text, /Schneefallgrenze: etwa 1\.200 m/);
  assert.equal(forecasts().length, 2);
  assert.equal(heightRequests(), 0, 'The weather needs no heights');

  await until('the link names the layer', async () =>
    /layers=[a-z-]*w/.test(await browser.driver.getCurrentUrl()),
  );
  // Without a link, so the stored setting alone counts.
  await browser.driver.get('about:blank');
  await browser.driver.get(site.url);
  await until('the weather is still on', weatherIsOn);
  await press('weatherMap');
  assert.equal(await weatherIsOn(), false);
  assert.deepEqual(browser.errors, []);
});

for (const [width, tall] of [
  [320, 640],
  [390, 844],
] as const) {
  test(`nothing covers the forecast of a point at ${width} x ${tall} px`, async () => {
    await browser.resize(width, tall);
    for (const lang of ['de', 'en', 'fr', 'es', 'it']) {
      await openBetweenStations('w', lang);
      await until(`the page is ${lang}`, async () => (await language()) === lang);
      await fieldsAppear();
      // Near the zoom buttons, near the list and on the left edge.
      for (const [x, y] of [
        [0.6, 0.62],
        [0.95, 0.8],
        [0.04, 0.72],
      ] as const) {
        await browser.driver.executeScript(
          `const map = document.querySelector(arguments[0]);
           const box = map.getBoundingClientRect();
           const at = { bubbles: true, clientX: box.left + box.width * arguments[1],
             clientY: box.top + box.height * arguments[2] };
           const target = map.querySelector('.leaflet-container') ?? map;
           for (const type of ['mousedown', 'mouseup', 'click']) target.dispatchEvent(new MouseEvent(type, at));`,
          css('map'),
          x,
          y,
        );
        await weatherPopup();
        // The list slides down and the window fades in.
        await atRest();
        writeFileSync(
          `${reports}/weather-window-${width}-${lang}.png`,
          await browser.driver.takeScreenshot(),
          'base64',
        );
        // Each line of the window and its four corners are on top, and nothing scrolls.
        const covered = await browser.driver.executeScript<string[]>(
          `const box = document.querySelector('.point-popup .leaflet-popup-content-wrapper');
           const { left, right, top, bottom } = box.getBoundingClientRect();
           const spots = [[left + 9, top + 9], [right - 9, top + 9], [left + 9, bottom - 9], [right - 9, bottom - 9]];
           for (const line of box.querySelectorAll('strong, p, a')) {
             const at = line.getBoundingClientRect();
             spots.push([at.left + 1, at.top + at.height / 2], [at.right - 1, at.top + at.height / 2]);
           }
           const popup = box.closest('.leaflet-popup');
           return spots.map(([x, y]) => document.elementFromPoint(x, y))
             .filter((top) => !popup.contains(top)).map((top) => top?.className ?? 'outside');`,
        );
        assert.deepEqual(covered, [], `${lang} at ${x}/${y}`);
        assert.ok(await (await visible('weatherTime')).isDisplayed());
        await browser.driver.executeScript(
          "document.querySelector('.leaflet-popup-close-button').click()",
        );
        await until('the list is back', async () =>
          browser.driver.executeScript<boolean>('return document.body.dataset.sheet === "half"'),
        );
      }
    }
    assert.deepEqual(browser.errors, []);
  });
}

test('a second tap on a phone asks for the point under the finger', async () => {
  await browser.resize(390, 844);
  await browser.driver.get('about:blank');
  await browser.driver.get(`${site.url}#map=8/47.3000/11.5500&lang=de&layers=w-`);
  await fieldsAppear();
  /** The place on the map at these pixels, from the middle of the map in the address. */
  const under = (x: number, y: number): Promise<{ lat: number; lon: number }> =>
    browser.driver.executeScript(
      `const [zoom, lat, lon] = /map=([^&]+)/.exec(location.hash)[1].split('/').map(Number);
       const size = 256 * 2 ** zoom;
       const box = document.querySelector('.leaflet-container').getBoundingClientRect();
       const middle = Math.asinh(Math.tan(lat * Math.PI / 180));
       const dx = arguments[0] - (box.left + box.width / 2);
       const dy = arguments[1] - (box.top + box.height / 2);
       return { lon: lon + dx / size * 360,
         lat: Math.atan(Math.sinh(middle - dy / size * 2 * Math.PI)) * 180 / Math.PI };`,
      x,
      y,
    );
  const tapAt = async (x: number, y: number): Promise<void> => {
    await atRest();
    const place = await under(x, y);
    const before = forecasts().length;
    await browser.driver.actions().move({ x, y }).click().perform();
    await until('the page asks for the point', () =>
      Promise.resolve(forecasts().length === before + 1),
    );
    const asked = forecasts().at(-1)?.searchParams;
    const [lat, lon] = [Number(asked?.get('latitude')), Number(asked?.get('longitude'))];
    const off = Math.hypot(lat - place.lat, lon - place.lon);
    assert.ok(off < 0.02, `asked for ${lat}/${lon} and not for ${place.lat}/${place.lon}`);
    await weatherPopup();
  };
  const sheet = (): Promise<string> =>
    browser.driver.executeScript('return document.body.dataset.sheet');
  await tapAt(60, 400);
  assert.equal(await sheet(), 'peek');
  // No close between them: Leaflet closes the first window itself.
  await tapAt(200, 640);
  await tapAt(60, 690);
  assert.equal(await sheet(), 'peek');

  // A tap on a station also closes the window. It opens this station, and the map keeps its middle.
  await browser.driver.get('about:blank');
  await browser.driver.get(`${site.url}#map=10/47.2000/11.4500&lang=de&layers=sw`);
  await fieldsAppear();
  // The toolbar and the credits depend on the font, so a fixed spot could hit them or a station.
  const [freeX, freeY] = await until('a spot without a station is free', () =>
    browser.driver.executeScript<[number, number]>(
      `for (let y = 340; y < 440; y += 10)
         for (let x = 310; x < 370; x += 10)
           if ([-12, 0, 12].every((d) => !document.elementFromPoint(x + d, y + d)
             ?.closest('.leaflet-marker-icon, .map-overlay, .leaflet-control'))) return [x, y];`,
    ),
  );
  await tapAt(freeX, freeY);
  await atRest();
  const [name, x, y] = await until('a station is free', () =>
    browser.driver.executeScript<[string, number, number]>(
      `return [...document.querySelectorAll('.leaflet-marker-icon.station')].map((e) => {
         const box = e.getBoundingClientRect();
         return [e, Math.round(box.left + box.width / 2), Math.round(box.top + box.height / 2)];
       }).filter(([e, x, y]) => e.contains(document.elementFromPoint(x, y)))
         .map(([e, x, y]) => [e.getAttribute('aria-label') ?? e.title, x, y])[0]`,
    ),
  );
  const middle = await browser.driver.executeScript<string>('return location.hash');
  await browser.driver.actions().move({ x, y }).click().perform();
  await until(
    `the station ${name} is open`,
    async () => (await all('[data-testid="station-detail"]')).length > 0,
  );
  await atRest();
  assert.equal(await sheet(), 'half');
  const view = (hash: string): number[] =>
    (/map=([^&]+)/.exec(hash)?.[1] ?? '').split('/').map(Number);
  const now = view(await browser.driver.executeScript<string>('return location.hash'));
  view(middle).forEach((value, i) => assert.ok(Math.abs(value - (now[i] ?? 0)) < 0.02, middle));
  assert.deepEqual(browser.errors, []);
});

/** Chooses what the fields show, as the control does it. */
const showView = async (view: string): Promise<void> => {
  await browser.driver.executeScript(
    `arguments[0].value = arguments[1];
     arguments[0].dispatchEvent(new Event('change', { bubbles: true }))`,
    await visible('weatherView'),
    view,
  );
};

test('the weather also shows new snow, temperature and gusts, and keeps the choice (REQ-090)', async () => {
  await openBetweenStations('w');
  await fieldsAppear();
  const before = forecasts().length;
  const words = (): Promise<string[]> =>
    browser.driver.executeScript(
      "return [...new Set([...document.querySelectorAll('.weather-line')].map((e) => e.textContent))].sort()",
    );
  // With the keys: the control is a normal one of the browser.
  await focusOn('weatherView');
  await browser.driver.actions().sendKeys('N').perform();
  await until('the new snow shows', async () => /Neuschnee von/.test(await textOf('weatherKey')));
  await press('weatherAfternoon');
  // 0.84 cm an hour: how much it is until 14 h tomorrow depends on the time of day.
  assert.match((await fields()).join(), /weather-fresh-[23]/);
  assert.match(await textOf('weatherKey'), /Neuschnee von jetzt bis dahin: 0 cm bis \d+ cm\./);
  await showView('temperature');
  assert.deepEqual(await words(), ['2 °C']);
  assert.deepEqual(await fields(), ['weather-none', 'weather-warm-1']);
  await showView('gusts');
  assert.deepEqual(await words(), ['21 km/h', '57 km/h', '92 km/h']);
  assert.deepEqual(await fields(), ['none', 'weather-gusts-1', 'weather-gusts-3', 'weather-none']);
  assert.equal(forecasts().length, before, 'Another view needs no download');
  await (await visible('map')).click();
  assert.match(await weatherPopup(), /Windböen: \d+ km\/h/);
  await until('the link names the view', async () =>
    (await browser.driver.getCurrentUrl()).includes('weather=gusts'),
  );
  await browser.driver.navigate().refresh();
  await until('the gusts are back', async () => /Windböen: 21/.test(await textOf('weatherKey')));
  assert.deepEqual(browser.errors, []);
});

test('only one of the snow map and the weather is on', async () => {
  await openBetweenStations('n');
  await coloursAppear();
  await press('weatherMap');
  await fieldsAppear();
  assert.equal(await snowIsOn(), false);
  assert.equal(await colouredTiles(), 0);
  await press('snowMap');
  assert.equal(await weatherIsOn(), false);
  assert.deepEqual(await fields(), []);
  await coloursAppear();
});

test('the keyboard moves the hour of the weather and reads the forecast', async () => {
  await openBetweenStations('w', 'en');
  await fieldsAppear();
  const before = await textOf('weatherHour');
  await browser.driver.executeScript('arguments[0].focus()', await visible('weatherTime'));
  await pressKey(Key.ARROW_RIGHT);
  await until('another hour shows', async () => (await textOf('weatherHour')) !== before);
  const spoken = await (await visible('weatherTime')).getAttribute('aria-valuetext');
  assert.match(spoken ?? '', /^\w{3} \d+:00\. Snow from about 1,200–1,700 m/);
  await browser.driver.executeScript('arguments[0].focus()', await visible('map'));
  await pressKey(Key.ENTER);
  assert.match(await weatherPopup(), /rain 1\.2 mm/);
  assert.equal(await focused(), TEST_IDS.weatherPopup);
  await pressKey(Key.ESCAPE);
  await until('the focus is on the map again', async () => (await focused()) === TEST_IDS.map);
  assert.deepEqual(browser.errors, []);
});

test('a snow station loads its forecast when somebody opens it', async () => {
  await openBetweenStations('s');
  assert.equal(forecasts().length, 0);
  await until('a station opens', async () => {
    const [marker] = await all('.leaflet-marker-icon.station');
    if (!marker) return null;
    await browser.driver.executeScript('arguments[0].click()', marker);
    return (await all(css('stationWeather'))).length > 0;
  });
  await until('its forecast is there', async () => /mm/.test(await textOf('stationWeather')));
  assert.equal(forecasts().length, 1);
  assert.deepEqual(await axeFindings(), []);
});

test('a snow station shows its measured history, apart from the forecast', async () => {
  const asked = (): string[] =>
    upstream.requests.filter((url) => url.includes('/station/historical/'));
  const bars = async (kind: string): Promise<number> =>
    (await all(`[data-testid="snow-history-chart"] .history-${kind}`)).length;
  await openBetweenStations('s', 'en');
  await browser.driver.get('about:blank');
  await browser.driver.get(`${site.url}#map=12/47.4994/11.7067&lang=en&layers=s`);
  await until('the station opens', async () => {
    const [marker] = await all('.leaflet-marker-icon.station');
    if (!marker) return null;
    await browser.driver.executeScript('arguments[0].click()', marker);
    return (await all(css('stationHistory'))).length > 0;
  });
  await until('the bars are there', async () => (await bars('bar')) > 0);
  assert.deepEqual([await bars('bar'), await bars('gap')], [7, 1]);
  assert.match(await textOf('stationHistory'), /Measured: 24 cm/);
  assert.match(await textOf('stationWeather'), /model/i);
  assert.equal(asked().length, 1);
  assert.deepEqual(await axeFindings(), []);
  await browser.resize(320, 640);
  // Found and pressed in one step: the page can draw the button again in between.
  await until('the button for 30 days takes a click', () =>
    browser.driver.executeScript<boolean>(
      `const button = document.querySelector(arguments[0]);
       button?.click();
       return Boolean(button);`,
      css('stationHistoryMonth'),
    ),
  );
  await until('30 days are there', async () => (await bars('bar')) > 20);
  assert.equal(asked().length, 2);
  const [width, content] = await browser.driver.executeScript<number[]>(
    'return [innerWidth, document.documentElement.scrollWidth]',
  );
  assert.ok((content ?? 0) <= (width ?? 0), `${content} px in ${width} px`);
  assert.deepEqual(browser.errors, []);
});

test('without a forecast every field says "no data"', async () => {
  await openBetweenStations('-');
  upstream.faults.set(FORECAST_HOST, 'http-500');
  await press('weatherMap');
  await until('the page says so', async () => /lädt gerade nicht/.test(await textOf('weatherKey')));
  assert.deepEqual(await fields(), ['weather-none']);
  await browser.resize(320, 640);
  for (const lang of ['de', 'en', 'fr', 'es', 'it']) {
    // Not "all sources have answered": when the first visit has not stored its forecasts yet, the
    // places ask the broken server too, and one source is missing.
    await showBetweenStations('w', lang);
    await until(`the page is ${lang}`, async () => (await language()) === lang);
    await until('the next try is offered', async () => {
      const [retry] = await all('[data-testid="weather-retry"]');
      return (await retry?.isDisplayed()) === true;
    });
    assert.deepEqual(await overlaps(), [], lang);
  }
});

test('the hour of the weather stays in view on a phone held sideways', async () => {
  for (const [width, tall, lang] of [
    [844, 390, 'de'],
    [667, 375, 'fr'],
    [568, 320, 'es'],
  ] as const) {
    const where = `${width} x ${tall} px in ${lang}`;
    await browser.resize(width, tall);
    await openBetweenStations('w', lang);
    await until(`the page is ${lang}`, async () => (await language()) === lang);
    await fieldsAppear();
    assert.deepEqual(await overlaps(), [], where);
    writeFileSync(
      `${reports}/weather-sideways-${width}.png`,
      await browser.driver.takeScreenshot(),
      'base64',
    );
    // The list is half open. The hour and the slider need no scrolling.
    const cut = await browser.driver.executeScript<number>(
      `const box = document.querySelector(arguments[0]).getBoundingClientRect();
     return Math.max(...arguments[1].map((name) => {
       const part = document.querySelector(name).getBoundingClientRect();
       return Math.max(box.top - part.top, part.bottom - box.bottom);
     }))`,
      css('weatherKey'),
      [css('weatherHour'), css('weatherView'), css('weatherTime')],
    );
    assert.ok(cut <= 0, `${where}: ${cut} px of the hour, the view or the slider are hidden`);
  }
});

test('the colours of the snow and its sources fit on a phone held sideways', async () => {
  for (const [width, tall] of [
    [667, 375],
    [568, 320],
  ] as const) {
    await browser.resize(width, tall);
    await openBetweenStations('n');
    await coloursAppear();
    assert.deepEqual(await overlaps(), [], `${width} x ${tall} px`);
  }
});

test('a very low window scrolls, and nothing covers the map or the list (REQ-055)', async () => {
  for (const [width, tall, layers] of [
    [360, 225, 'w'],
    [360, 225, 'n'],
    [320, 256, 'w'],
    [320, 256, 'n'],
    [640, 300, 'n'],
  ] as const) {
    const where = `${width} x ${tall} px, ${layers}`;
    await browser.resize(width, tall);
    await openBetweenStations(layers);
    if (layers === 'n') await coloursAppear();
    else await fieldsAppear();
    assert.deepEqual(await overlaps(), [], where);
    const [mapEnd, listStart, sideways, strip] = await browser.driver.executeScript<number[]>(
      `const box = (s) => document.querySelector(s).getBoundingClientRect();
       const page = document.documentElement;
       return [box(arguments[0]).bottom, box(arguments[1]).top,
         page.scrollWidth - page.clientWidth, page.clientWidth - box(arguments[0]).right];`,
      css('map'),
      '.panel',
    );
    assert.ok((mapEnd ?? 0) <= (listStart ?? 0) + 1, `${where}: the list covers the map`);
    assert.equal(sideways, 0, where);
    // Here the wheel and the finger move the page and not the map.
    assert.ok((strip ?? 0) >= 40, where);
  }
  await press('card');
  await visible('detail');
  await until('the place is in view', () =>
    browser.driver.executeScript<boolean>(
      `const { top } = document.querySelector('.panel h2').getBoundingClientRect();
       return top >= 0 && top < innerHeight;`,
    ),
  );
  // The bar of the comparison stays in the window and covers no control with the focus.
  await browser.driver.executeScript(
    `document.querySelector('[data-testid="compare-toggle"]').click();
     document.querySelector(arguments[0]).click();`,
    css('detail'),
  );
  await visible('card');
  assert.ok(
    await browser.driver.executeScript<boolean>(
      `const { top, bottom } = document.querySelector('.compare-bar').getBoundingClientRect();
       return top >= 0 && bottom <= innerHeight + 1;`,
    ),
  );
  await focusOn('onlyFavourites');
  for (let i = 0; i < 12; i += 1) {
    await pressKey(Key.TAB);
    assert.ok(await focusIsFree(), `${await focused()} is covered`);
  }
  assert.deepEqual(browser.errors, []);
});

for (const [width, tall] of [
  [320, 640],
  [360, 640],
  [390, 640],
  [390, 844],
  [900, 900],
  [1440, 900],
] as const) {
  test(`the weather fits at ${width} x ${tall} px and passes axe-core`, async () => {
    await browser.resize(width, tall);
    for (const lang of ['de', 'en', 'fr', 'es', 'it']) {
      await openBetweenStations('w', lang);
      await until(`the page is ${lang}`, async () => (await language()) === lang);
      await fieldsAppear();
      for (const id of ['weatherMap', 'snowMap', 'legend'] as const) {
        const { width: wide, height } = await (await visible(id)).getRect();
        assert.ok(height >= 44 && wide >= 44, `${lang} ${id}: ${wide} x ${height} px`);
      }
      const shortcuts = await browser.driver.findElement(By.css('.weather-quick'));
      assert.ok(await shortcuts.isDisplayed(), `${lang}: the shortcuts are hidden`);
      assert.deepEqual(await overlaps(), [], lang);
      const scroll = await browser.driver.executeScript<number>(
        'return Math.max(document.documentElement.scrollWidth, document.body.scrollWidth)',
      );
      assert.ok(scroll <= width, `${lang}: the page is ${scroll} px wide`);
      assert.deepEqual(await cutWords(), [], lang);
      // All of the key is in view: nothing of it is behind the panel, cut off or needs scrolling.
      for (const view of ['weather', 'fresh', 'temperature', 'gusts']) {
        await showView(view);
        const hidden = await browser.driver.executeScript<number>(
          `const box = document.querySelector(arguments[0]).getBoundingClientRect();
         const map = document.querySelector(arguments[1]).getBoundingClientRect();
         const { scrollHeight, clientHeight } = document.querySelector(arguments[0]);
         return Math.max(0, box.bottom - map.bottom, scrollHeight - clientHeight)`,
          css('weatherKey'),
          css('map'),
        );
        assert.equal(hidden, 0, `${lang} ${view}: ${hidden} px of the key are hidden`);
        assert.deepEqual(await overlaps(), [], `${lang} ${view}`);
        if (lang === 'de')
          writeFileSync(
            `${reports}/weather-${view}-${width}-${tall}.png`,
            await browser.driver.takeScreenshot(),
            'base64',
          );
      }
    }
    writeFileSync(
      `${reports}/weather-closed-${width}-${tall}.png`,
      await browser.driver.takeScreenshot(),
      'base64',
    );
    await browser.driver.executeScript('arguments[0].focus()', await visible('map'));
    await pressKey(Key.ENTER);
    await weatherPopup();
    await openLegend();
    assert.deepEqual(await axeFindings(), []);
    await browser.driver.executeScript(
      'document.querySelector(arguments[0]).open = false; document.documentElement.dataset.theme = "dark"',
      css('legend'),
    );
    assert.deepEqual(await axeFindings(), [], 'dark');
  });
}

// Proofs of single requirements

/** All sources have answered, and nothing moves. */
async function settled(): Promise<void> {
  await until('all sources have answered', async () => {
    const look = (await (await visible('sources')).getAttribute('class')) ?? '';
    return /6\/6/.test(await textOf('progress')) && !look.includes('is-loading');
  });
  await atRest();
}

/** The places on the visible part of the map. A cluster counts with its number and has no name. */
const placesOnMap = (): Promise<{ count: number; names: string[] }> =>
  browser.driver.executeScript(
    `const map = document.querySelector(arguments[0]).getBoundingClientRect();
     const shown = [...document.querySelectorAll('.place, .cluster-destination')].filter((e) => {
       const box = e.getBoundingClientRect();
       const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
       return x > map.left && x < map.right && y > map.top && y < map.bottom;
     });
     const places = shown.filter((e) => e.matches('.place'));
     // For example "×12". The hidden text beside it repeats the number.
     const inClusters = shown.filter((e) => !e.matches('.place'))
       .map((e) => Number(e.querySelector('span[aria-hidden]').textContent.slice(1)));
     return { count: inClusters.reduce((a, b) => a + b, places.length),
       names: places.map((e) => e.querySelector('.sr-only').textContent) };`,
    css('map'),
  );

test('the map shows at least ten different places (REQ-004)', async () => {
  await open();
  await settled();
  const { count } = await placesOnMap();
  assert.ok(count >= 10, `The first view shows ${count} places`);
  // Here no place is in a cluster, so each one has its name.
  await browser.driver.get('about:blank');
  await browser.driver.get(`${site.url}#map=11/48.1300/11.6000&lang=de`);
  await until(
    'ten places with different names are around Munich',
    async () => new Set((await placesOnMap()).names).size >= 10,
  );
  assert.deepEqual(browser.errors, []);
});

/** True when the middle of this element is in view and nothing covers it. */
const isFree = (element: WebElement): Promise<boolean> =>
  browser.driver.executeScript(
    `const { left, top, width, height } = arguments[0].getBoundingClientRect();
     return arguments[0].contains(document.elementFromPoint(left + width / 2, top + height / 2));`,
    element,
  );

/** One way to use a control. Only the keyboard needs the key. */
type Hand = (target: WebElement, key: string) => Promise<void>;

const withMouse: Hand = (target) => target.click();

const withKeyboard: Hand = async (target, key) => {
  const hasFocus = await browser.driver.executeScript<boolean>(
    'const e = arguments[0]; e.focus(); return e.tabIndex >= 0 && document.activeElement === e',
    target,
  );
  assert.ok(hasFocus, 'The keyboard does not reach this control');
  await pressKey(key);
};

const withFinger: Hand = async (target) => {
  const finger = {
    toJSON: () => ({ type: 'pointer', id: 'finger', parameters: { pointerType: 'touch' } }),
  };
  // The published types do not know insert().
  const actions = browser.driver.actions() as unknown as {
    insert(device: object, ...steps: object[]): { perform(): Promise<void> };
  };
  await actions
    .insert(
      finger,
      { type: 'pointerMove', origin: target, x: 0, y: 0, duration: 0 },
      { type: 'pointerDown', button: 0 },
      { type: 'pointerUp', button: 0 },
    )
    .perform();
};

/** A driver may send touches that never become a click. An empty page shows that, not our page. */
async function fingerClicks(): Promise<boolean> {
  await browser.driver.get('about:blank');
  const button = await browser.driver.executeScript<WebElement>(
    `const button = document.body.appendChild(document.createElement('button'));
     button.textContent = 'A button for one finger';
     button.addEventListener('click', () => { button.dataset.clicked = 'yes'; });
     return button;`,
  );
  await withFinger(button, '');
  for (let i = 0; i < 20; i += 1) {
    if ((await button.getAttribute('data-clicked')) === 'yes') return true;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return false;
}

const mapView = async (): Promise<{ zoom: number; lat: number; lon: number }> => {
  const [zoom = NaN, lat = NaN, lon = NaN] = await browser.driver.executeScript<number[]>(
    "return (/map=([^&]+)/.exec(location.hash)?.[1] ?? '').split('/').map(Number)",
  );
  return { zoom, lat, lon };
};

/** The words of the scale, and how far its line is from the length that place and zoom give. */
const scale = (): Promise<{ text: string; error: number }> =>
  browser.driver.executeScript(
    `const line = document.querySelector(arguments[0]);
     const [zoom, lat] = /map=([^&]+)/.exec(location.hash)[1].split('/').map(Number);
     const [, number, unit] = /([\\d.]+)\\s*(k?m)/.exec(line.textContent);
     const metres = number * (unit === 'km' ? 1000 : 1);
     const perPixel = Math.cos(lat * Math.PI / 180) * 2 * Math.PI * 6371000 / (256 * 2 ** zoom);
     return { text: line.textContent, error: Math.abs(line.offsetWidth * perPixel / metres - 1) };`,
    LEAFLET.scale,
  );

/** The free cluster next to the middle of the map. */
const middleCluster = (): Promise<WebElement | null> =>
  browser.driver.executeScript(
    `const map = document.querySelector(arguments[0]).getBoundingClientRect();
     return [...document.querySelectorAll('.cluster-destination')].map((e) => {
       const box = e.getBoundingClientRect();
       const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
       return { e, isFree: e.contains(document.elementFromPoint(x, y)),
         far: Math.hypot(x - map.left - map.width / 2, y - map.top - map.height / 2) };
     }).filter(({ isFree }) => isFree).sort((a, b) => a.far - b.far)[0]?.e ?? null;`,
    css('map'),
  );

/** Uses the legend, a cluster, the scale, "fit" and "home", and ends in the view of the start. */
async function useControls(hand: Hand): Promise<void> {
  const use = (
    what: string,
    find: string | (() => Promise<WebElement | null>),
    key: string = Key.ENTER,
  ): Promise<boolean> =>
    until(`${what} can be used`, async () => {
      const target = typeof find === 'string' ? (await all(find))[0] : await find();
      if (!target || !(await isFree(target))) return false;
      await hand(target, key);
      return true;
    });
  /** On a phone these tools are in the menu. */
  const useTool = async (id: TestId): Promise<void> => {
    const isShown = await browser.driver.executeScript<boolean>(
      'return document.querySelector(arguments[0]).checkVisibility()',
      css(id),
    );
    if (!isShown) await use('the menu', css('menu'));
    await use(id, css(id));
  };

  await settled();
  const start = await mapView();
  const listed = [
    ...(await textOf('listCount')).matchAll(/([\d.]+) (?:passt|passen|(?:Orte? )?zu prüfen)/g),
  ]
    .map(([, number = '']) => Number(number.replace('.', '')))
    .reduce((a, b) => a + b, 0);
  assert.ok(listed >= 10, `The list has ${listed} places`);

  const legendIsOpen = (): Promise<boolean> =>
    browser.driver.executeScript('return document.querySelector(arguments[0]).open', css('legend'));
  const title = `${css('legend')} summary`;
  const layer = css('layerDestinations');
  await use('the legend', title);
  await until('the legend opens', legendIsOpen);
  // The signs come first. The switches are below them, and the title stays in view.
  await browser.driver.executeScript(
    "document.querySelector(arguments[0]).scrollIntoView({ block: 'nearest' })",
    layer,
  );
  await use('the switch of the places', layer, Key.SPACE);
  await until('the places are gone', async () => (await placesOnMap()).count === 0);
  await use('the switch of the places', layer, Key.SPACE);
  await until('the places are back', async () => (await placesOnMap()).count > 0);
  await use('the legend', title);
  await until('the legend closes', async () => !(await legendIsOpen()));

  await atRest();
  await use('a cluster', middleCluster);
  const closer = await until('the cluster zooms in', async () => {
    const { zoom } = await mapView();
    return zoom > start.zoom && zoom;
  });
  // Leaflet takes no second zoom while the first one runs.
  await atRest();
  const before = await scale();
  assert.ok(before.error < 0.03, `${before.text}: ${before.error}`);
  await use('the zoom button', LEAFLET.zoomIn);
  await until('the zoom button zooms in', async () => (await mapView()).zoom === closer + 1);
  await atRest();
  const after = await scale();
  assert.notEqual(after.text, before.text);
  assert.ok(after.error < 0.03, `${after.text}: ${after.error}`);
  const line = await browser.driver.findElement(By.css(LEAFLET.scale));
  assert.ok(await isFree(line), 'Something covers the scale');

  assert.notEqual((await placesOnMap()).count, listed);
  await useTool('fit');
  await until(
    `the map shows all ${listed} places of the list`,
    async () => (await placesOnMap()).count === listed,
  );
  await atRest();
  await useTool('home');
  await until('the map is back at the start', async () => {
    const { zoom, lat, lon } = await mapView();
    return zoom === start.zoom && Math.hypot(lat - start.lat, lon - start.lon) < 0.02;
  });
}

test('the controls of the map work with the mouse and the keyboard (REQ-009)', async () => {
  await open();
  await useControls(withMouse);
  await useControls(withKeyboard);
  assert.deepEqual(browser.errors, []);
});

test('the controls of the map work by touch on a phone (REQ-009)', async () => {
  await browser.resize(390, 844);
  assert.ok(await fingerClicks(), `The driver of ${name} makes no click of a touch`);
  await open();
  await useControls(withFinger);
  assert.deepEqual(browser.errors, []);
});

/** Texts of the credits that are out of the window or under something else. */
const coveredCredits = (): Promise<string[]> =>
  browser.driver.executeScript(
    `const box = document.querySelector(arguments[0]);
     const texts = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
     const covered = [];
     while (texts.nextNode()) {
       const range = document.createRange();
       range.selectNodeContents(texts.currentNode);
       // One box for each line. A space at the end of a line has no width.
       for (const { left, right, top, bottom } of range.getClientRects()) {
         if (right - left < 3) continue;
         const isSeen = [left + 1, (left + right) / 2, right - 1]
           .every((x) => box.contains(document.elementFromPoint(x, (top + bottom) / 2)));
         if (!isSeen) covered.push(texts.currentNode.textContent);
       }
     }
     return covered;`,
    LEAFLET.credits,
  );

test('the sources of the map are in view in light, dark and on a phone (REQ-012)', async () => {
  await open();
  await settled();
  for (const [width, tall] of [
    [1440, 900],
    [390, 844],
  ] as const) {
    await browser.resize(width, tall);
    for (const theme of ['light', 'dark']) {
      await browser.driver.executeScript(
        'document.documentElement.dataset.theme = arguments[0]',
        theme,
      );
      await atRest();
      const box = await browser.driver.findElement(By.css(LEAFLET.credits));
      assert.ok(await box.isDisplayed(), `${theme} at ${width} px`);
      assert.match(await box.getText(), /Leaflet.*OpenStreetMap.*Open-Meteo/s);
      assert.deepEqual(await coveredCredits(), [], `${theme} at ${width} px`);
    }
  }
});

test('every fox picture of the built page loads (REQ-054)', async () => {
  await open();
  /** The address of a picture on the page, as soon as it has a size. */
  const shown = (file: string): Promise<string> =>
    until(`${file} has a size`, () =>
      browser.driver.executeScript<string | null>(
        `const picture = document.querySelector('img[src$="' + arguments[0] + '"]');
         // The scene loads only when somebody scrolls to it.
         picture?.scrollIntoView({ block: 'nearest' });
         return picture?.complete && picture.naturalWidth > 0 && picture.naturalHeight > 0
           ? picture.src : null;`,
        file,
      ),
    );
  const pictures = [await shown('favicon.svg')];
  // The mascot stands in the empty list.
  await press('onlyFavourites');
  pictures.push(await shown('mascot.svg'));
  await press('about');
  pictures.push(await shown('hero.svg'), await shown('scene.svg'));
  // The preview names its public address. Here the same path belongs to the page of the test.
  const [icon, preview, size] = await browser.driver.executeScript<[string, string, string]>(
    `const meta = (name) => document.querySelector('meta[property="og:' + name + '"]').content;
     return [document.querySelector('link[rel="icon"]').href,
       meta('image').replace(meta('url'), arguments[0]),
       meta('image:width') + ' x ' + meta('image:height')];`,
    site.url,
  );
  pictures.push(icon, preview);
  const sizes = new Map<string, string>();
  for (const url of new Set(pictures)) {
    assert.ok(url.startsWith(site.url), `${url} is not a file of the page`);
    const answer = await fetch(url);
    await answer.arrayBuffer();
    assert.equal(answer.status, 200, url);
    assert.match(answer.headers.get('content-type') ?? '', /^image\//, url);
    const [width, height] = await browser.driver.executeAsyncScript<[number, number]>(
      `const done = arguments[arguments.length - 1];
       const picture = new Image();
       picture.onload = () => done([picture.naturalWidth, picture.naturalHeight]);
       picture.onerror = () => done([0, 0]);
       picture.src = arguments[0];`,
      url,
    );
    assert.ok(width > 0 && height > 0, `${url} is ${width} x ${height}`);
    sizes.set(url, `${width} x ${height}`);
  }
  assert.equal(sizes.size, 5);
  assert.equal(sizes.get(preview), size);
  assert.deepEqual(site.missing, []);
  assert.deepEqual(browser.errors, []);
});

test('a visit with every layer leaves no cookie, also when the sources offer one (REQ-057)', async () => {
  upstream.offersCookies = true;
  await openBetweenStations('dsen');
  await coloursAppear();
  // The snow map and the weather exclude each other.
  await press('weatherMap');
  await fieldsAppear();
  await openSources();
  await press('refresh');
  const offered = (): string[] => [...new Set(upstream.offered)];
  // The browser would send a cookie that it has kept with the second request.
  await until('every source has a second request', () =>
    Promise.resolve(
      offered().every(
        (host) => upstream.requests.filter((url) => new URL(url).host === host).length > 1,
      ),
    ),
  );
  assert.ok(offered().length >= 6, `Only these offered a cookie: ${offered().join()}`);
  assert.deepEqual(upstream.cookies, [], 'A cookie came back');
  assert.equal(await browser.driver.executeScript<string>('return document.cookie'), '');
  // This list also has the cookies that a script cannot see.
  assert.deepEqual(await browser.driver.manage().getCookies(), []);

  await press('dialogClose');
  await press('about');
  await visible('aboutDialog');
  assert.match(await textOf('aboutDialog'), /Datenschutz.*Wir sammeln keine Daten/s);
  assert.deepEqual(browser.errors, []);
});

// The search (REQ-013)

/** The cards of the list, as soon as all of them have these words. */
const onlyCardsWith = (words: RegExp): Promise<string[]> =>
  until(`every card has ${words}`, async () => {
    const cards = await browser.driver.executeScript<string[]>(
      'return [...document.querySelectorAll(arguments[0])].map((e) => e.textContent)',
      css('card'),
    );
    return cards.length > 0 && cards.every((card) => words.test(card)) && cards;
  });
const searched = (): Promise<string> =>
  browser.driver.executeScript('return document.querySelector(arguments[0]).value', css('search'));

test('the search fits on a small phone in five languages and finds a place (REQ-013)', async () => {
  await browser.resize(320, 640);
  for (const lang of ['de', 'en', 'fr', 'es', 'it']) {
    await browser.driver.get('about:blank');
    await browser.driver.get(`${site.url}#map=8/47.6000/11.6000&lang=${lang}`);
    await until(`the page is ${lang}`, async () => (await language()) === lang);
    await settled();
    await until('the field takes the focus', async () => {
      await press('search');
      return (await focused()) === TEST_IDS.search;
    });
    await until('the list has the whole phone', async () =>
      browser.driver.executeScript<boolean>('return document.body.dataset.sheet === "full"'),
    );
    await pressKey('t', 'o', 'l', 'z');
    await onlyCardsWith(/Tölz/);
    await atRest();
    const field = await visible('search');
    const { height } = await field.getRect();
    assert.ok(height >= 44, `${lang}: the field is ${height} px high`);
    assert.ok(parseFloat(await field.getCssValue('font-size')) >= 16, lang);
    const clear = await (await visible('searchClear')).getRect();
    assert.ok(clear.height >= 44 && clear.width >= 44, `${clear.width} x ${clear.height} px`);
    const covered = await browser.driver.executeScript<string[]>(
      `const field = document.querySelector(arguments[0]);
       const row = field.parentElement;
       const boxes = [...row.parentElement.children].filter((e) => e !== row)
         .concat(...row.querySelectorAll('input, button'))
         .map((e) => [e.dataset.testid ?? e.className, e.getBoundingClientRect()]);
       return boxes.flatMap(([a, p], i) => boxes.slice(i + 1)
         .filter(([, q]) => p.left < q.right - 1 && q.left < p.right - 1 &&
           p.top < q.bottom - 1 && q.top < p.bottom - 1)
         .map(([b]) => a + ' / ' + b));`,
      css('search'),
    );
    assert.deepEqual(covered, [], lang);
    const scroll = await browser.driver.executeScript<number>(
      'return Math.max(document.documentElement.scrollWidth, document.body.scrollWidth)',
    );
    assert.ok(scroll <= 320, `${lang}: the page is ${scroll} px wide`);
    assert.deepEqual(await cutWords(), [], lang);
    await press('searchClear');
    assert.equal(await searched(), '');
    assert.equal(await focused(), TEST_IDS.search);
  }
  assert.deepEqual(browser.errors, []);
});

test('the buttons of the filter window share one row on a small phone (REQ-058)', async () => {
  await browser.resize(320, 640);
  for (const lang of ['de', 'en', 'fr', 'es', 'it']) {
    await browser.driver.get('about:blank');
    await browser.driver.get(`${site.url}#map=8/47.6000/11.6000&lang=${lang}`);
    await until(`the page is ${lang}`, async () => (await language()) === lang);
    await settled();
    await press('filtersOpen');
    await atRest();
    const done = await visible('filterDone');
    assert.match(await done.getText(), /\d/, `${lang}: the button names the number of places`);
    const [reset, show] = [await (await visible('filterReset')).getRect(), await done.getRect()];
    assert.ok(Math.abs(reset.y - show.y) <= 1, `${lang}: ${reset.y} and ${show.y}`);
    assert.ok(reset.x + reset.width <= show.x, `${lang}: they cover each other`);
    assert.ok(show.height >= 44 && show.x + show.width <= 320, lang);
    assert.deepEqual(await cutWords(), [], lang);
  }
});

test('the search works with the keyboard alone (REQ-013)', async () => {
  await open();
  await settled();
  const count = await textOf('listCount');
  await browser.driver.executeScript('arguments[0].focus()', await visible('search'));
  await pressKey('w', 'a', 'l', 'l', 'b');
  await onlyCardsWith(/Wallb/i);
  // The list is new, the field and its letters are not.
  assert.deepEqual([await focused(), await searched()], [TEST_IDS.search, 'wallb']);
  assert.doesNotMatch(await browser.driver.getCurrentUrl(), /wallb/i);
  assert.deepEqual(await axeFindings(), []);
  await pressKey(Key.ESCAPE);
  await until('the whole list is back', async () => (await textOf('listCount')) === count);
  assert.deepEqual([await focused(), await searched()], [TEST_IDS.search, '']);

  await pressKey('w', 'a', 'l', 'l', 'b');
  await onlyCardsWith(/Wallb/i);
  let isOnCard = false;
  for (let i = 0; i < 25 && !isOnCard; i += 1) {
    await pressKey(Key.TAB);
    isOnCard = await browser.driver.executeScript<boolean>(
      'return document.activeElement.classList.contains("card-open")',
    );
  }
  assert.ok(isOnCard, 'The Tab key does not reach the first card');
  await pressKey(Key.ENTER);
  await visible('detail');
  await until('the way back takes the focus', async () => {
    await browser.driver.executeScript('arguments[0].focus()', await visible('detail'));
    return (await focused()) === TEST_IDS.detail;
  });
  await pressKey(Key.ENTER);
  await visible('search');
  assert.equal(await searched(), 'wallb');
  await onlyCardsWith(/Wallb/i);
  assert.deepEqual(browser.errors, []);
});

test('the search finds a place by its Italian name, and offers a form when it finds none (REQ-092)', async () => {
  await browser.resize(360, 780);
  await open();
  await settled();
  await press('search');
  await pressKey(...'vipiteno');
  await onlyCardsWith(/Sterzing heißt auch Vipiteno/);
  await press('searchClear');
  await pressKey(...'xyzdorf');
  const link = await visible('searchMissing');
  assert.doesNotMatch((await link.getAttribute('href')) ?? '', /xyz/i);
  assert.ok((await link.getRect()).height >= 44);
  assert.deepEqual(await cutWords(), []);
  assert.deepEqual(browser.errors, []);
});

for (const [lang, width] of [
  ['it', 360],
  ['fr', 360],
  ['es', 320],
  ['en', 1440],
] as const) {
  test(`a browser in ${lang} gets one line that offers it at ${width} px (REQ-092)`, async () => {
    const stop = await browser.beforePage(`() => {
      Object.defineProperty(Navigator.prototype, 'languages', {
        get: () => ['${lang}'], configurable: true });
    }`);
    /** The first suggestion or card, from the upper edge of the window. */
    const first = (): Promise<number> =>
      browser.driver.executeScript(
        'return document.querySelector(".answer, .card").getBoundingClientRect().top',
      );
    try {
      await browser.resize(width, width < 700 ? 780 : 900);
      await open();
      await settled();
      const line = await visible('languageOffer');
      assert.equal(await language(), 'de');
      assert.equal(await line.getAttribute('lang'), lang);
      assert.equal(await focused(), 'BODY');
      for (const id of ['languageOfferSwitch', 'languageOfferClose'] as const) {
        const box = await (await visible(id)).getRect();
        assert.ok(box.height >= 44 && box.width >= 44, `${id}: ${box.width} x ${box.height}`);
        assert.ok(box.x >= 0 && box.x + box.width <= width, id);
      }
      const { height } = await line.getRect();
      assert.ok(height <= 72, `The line is ${height} px high`);
      assert.deepEqual(await cutWords(), []);
      assert.deepEqual(await axeFindings(), []);
      const before = await first();
      assert.ok(before < (width < 700 ? 780 : 900), `The first place starts at ${before} px`);
      await press('languageOfferClose');
      await until('the line is gone', async () => (await all(css('languageOffer'))).length === 0);
      // On a phone the map gives the room, not the list.
      if (width < 700) assert.ok(Math.abs((await first()) - before) <= 1);
      await browser.driver.get('about:blank');
      await open();
      assert.equal((await all(css('languageOffer'))).length, 0, 'It came back');
      await browser.driver.executeScript('localStorage.clear()');
      await browser.driver.get('about:blank');
      await open();
      await press('languageOfferSwitch');
      await until(`the page is ${lang}`, async () => (await language()) === lang);
      assert.equal((await all(css('languageOffer'))).length, 0);
      assert.deepEqual(browser.errors, []);
    } finally {
      await stop();
    }
  });
}

// The page with the keyboard only (REQ-055)

const LANGUAGES_OF_PAGE = ['de', 'en', 'fr', 'es', 'it'];
const focusOn = async (id: TestId): Promise<void> => {
  await until(`${id} takes the focus`, async () => {
    await browser.driver.executeScript('arguments[0].focus()', await visible(id));
    return (await focused()) === TEST_IDS[id];
  });
};
const pressShiftTab = (): Promise<void> =>
  browser.driver.actions().keyDown(Key.SHIFT).sendKeys(Key.TAB).keyUp(Key.SHIFT).perform();
/** True when the middle of the element with the focus is in view and nothing covers it. */
const focusIsFree = (): Promise<boolean> =>
  browser.driver.executeScript(
    `const e = document.activeElement;
     const { left, top, width, height } = e.getBoundingClientRect();
     return e.contains(document.elementFromPoint(left + width / 2, top + height / 2));`,
  );
const sheetState = (): Promise<string> =>
  browser.driver.executeScript('return document.body.dataset.sheet');

test('a phone makes room for the weather, and a command for the map closes the menu (REQ-092)', async () => {
  await browser.resize(390, 844);
  await openBetweenStations('-');
  await press('weatherMap');
  await until('the list is small', async () => (await sheetState()) === 'peek');
  await press('weatherMap');
  await until('the list is back', async () => (await sheetState()) === 'half');
  for (const id of ['fit', 'home'] as const) {
    await press('menu');
    await press(id);
    await until(`the menu closes after ${id}`, async () => {
      const [menu] = await all(css('more'));
      return (await menu?.isDisplayed()) === false;
    });
  }
  assert.deepEqual(browser.errors, []);
});

test('a small phone has room for the language, a failed source and the comparison together (REQ-092)', async () => {
  const stop = await browser.beforePage(`() => {
    Object.defineProperty(Navigator.prototype, 'languages', {
      get: () => ['it-IT', 'it'], configurable: true });
  }`);
  const click = (selector: string): Promise<boolean> =>
    until(`${selector} takes a click`, () =>
      browser.driver.executeScript<boolean>(
        `const e = document.querySelector(arguments[0]);
         e?.click();
         return Boolean(e);`,
        selector,
      ),
    );
  /** The height of the map between the upper bars and the list. */
  const freeMap = (): Promise<number> =>
    browser.driver.executeScript(
      `const top = (name) => document.querySelector(name).getBoundingClientRect().top;
       return top('.panel') - top(arguments[0]);`,
      css('map'),
    );
  try {
    upstream.faults.set('wiski.tirol.gv.at', 'http-500');
    await browser.resize(320, 568);
    await open();
    await until('the notice names the data', async () =>
      /Tirol/.test(await textOf('sourceNotice')),
    );
    await click(`${css('card')} .card-open`);
    await visible('detail');
    await click(css('compareToggle'));
    await press('detail');
    await visible('card');
    await visible('languageOffer');
    await visible('compareOpen');
    assert.match(await textOf('compareOpen'), /Noch ein Ziel wählen/);

    // The way back leads to the card. The notice and the title stand at the start of the list.
    const heads = await browser.driver.executeScript<
      { name: string; seen: boolean; box: string }[]
    >(
      `const list = document.querySelector('.panel-body');
       list.scrollTop = 0;
       const frame = list.getBoundingClientRect();
       return ['#list-title', arguments[0]].map((name) => {
         const e = document.querySelector(name);
         const box = e.getBoundingClientRect();
         // The touch area of the handle reaches a little into the list.
         const hit = document.elementFromPoint(box.left + box.width / 2, box.top + 24);
         return { name, seen: box.height > 0 && e.contains(hit),
           box: box.top + ' to ' + box.bottom + ', list ' + frame.top + ' to ' + frame.bottom };
       });`,
      css('sourceNotice'),
    );
    assert.ok(
      heads.some(({ seen }) => seen),
      `Neither the title nor the notice is in view: ${JSON.stringify(heads)}`,
    );

    const wide = await browser.driver.executeScript<string[]>(
      `const pageWidth = Math.max(
         document.documentElement.scrollWidth, document.body.scrollWidth);
       return [
         ...(pageWidth > innerWidth ? ['page: ' + pageWidth] : []),
         ...arguments[0].flatMap((name) => {
           const { left, right } = document.querySelector(name).getBoundingClientRect();
           return left < -1 || right > innerWidth + 1 ? [name + ': ' + left + ' to ' + right] : [];
         }),
       ];`,
      ['.toolbar', '.panel', '.compare-bar', css('languageOffer'), css('sourceNotice')],
    );
    assert.deepEqual(wide, [], 'Wider than the window');
    assert.deepEqual(await cutWords(), []);

    const room = await freeMap();
    if (room < 60) {
      // Half, full, small.
      for (let taps = 0; taps < 2; taps += 1) await click('.sheet-handle');
      assert.equal(await sheetState(), 'peek');
      await until(
        `the small list frees the map, which had ${room} px`,
        async () => (await freeMap()) >= 60,
      );
    }
  } finally {
    await stop();
  }
});

test('all of the weather is in view on a screen of 1366 x 768 with 200 % zoom (REQ-092)', async () => {
  // The browser gives the page half of the pixels then.
  await browser.resize(683, 384);
  for (const lang of LANGUAGES_OF_PAGE) {
    await openBetweenStations('-', lang);
    await until(`the page is ${lang}`, async () => (await language()) === lang);
    await press('weatherMap');
    await fieldsAppear();
    await atRest();
    const hidden = await browser.driver.executeScript<number>(
      `const key = document.querySelector(arguments[0]);
       return Math.max(key.scrollHeight - key.clientHeight, key.getBoundingClientRect().bottom
         - document.querySelector('.panel').getBoundingClientRect().top);`,
      css('weatherKey'),
    );
    assert.ok(hidden <= 0, `${lang}: ${hidden} px of the weather are hidden`);
    assert.deepEqual(await overlaps(), [], lang);
    assert.deepEqual(await cutWords(), [], lang);
    // The visitor keeps this choice, and the next language starts without it.
    await press('weatherMap');
  }
});

test('Escape in the phone menu leads back to its button without an error (REQ-055)', async () => {
  await browser.resize(390, 844);
  await open();
  await settled();
  await focusOn('menu');
  await pressKey(Key.ENTER);
  await pressKey(Key.TAB);
  assert.equal(await focused(), 'help');
  await pressKey(Key.ESCAPE);
  await until('the tooltip of the button shows', () =>
    browser.driver.executeScript<boolean>(
      `const tips = [...document.querySelectorAll('.tooltip')].filter((e) => e.checkVisibility());
       return tips.length === 1 && tips[0].textContent === document.activeElement.dataset.tip;`,
    ),
  );
  assert.equal(await focused(), TEST_IDS.menu);
  // The theme draws the toolbar again while the menu is open. The old button is gone then.
  await pressKey(Key.ENTER);
  await focusOn('themeSwitch');
  await pressKey(Key.ENTER);
  await pressKey(Key.ESCAPE);
  await until('the button has the focus', async () => (await focused()) === TEST_IDS.menu);
  assert.equal(await textOf('banner'), '');
  assert.deepEqual(browser.errors, []);
});

for (const [width, tall] of [
  [320, 640],
  [390, 844],
  [720, 450],
  [1440, 900],
] as const) {
  test(`all of the open legend can be read at ${width} x ${tall} px (REQ-055)`, async () => {
    await browser.resize(width, tall);
    // The legend is longest with the weather, so this layer is there in every language.
    for (const layers of ['d', 'dn', 'dw'])
      for (const lang of layers === 'dw' ? LANGUAGES_OF_PAGE : ['de']) {
        const where = `${lang}, layers ${layers}`;
        await openBetweenStations(layers, lang);
        await until(`the page is ${lang}`, async () => (await language()) === lang);
        const summary = await browser.driver.findElement(By.css(`${css('legend')} summary`));
        await browser.driver.executeScript('arguments[0].focus()', summary);
        await pressKey(Key.ENTER);
        // Five switches, one Tab each.
        for (let i = 0; i < 5; i += 1) {
          await pressKey(Key.TAB);
          assert.match(await focused(), /^layer-/, where);
          assert.ok(await focusIsFree(), `${where}: ${await focused()} is covered`);
        }
        const covered = await browser.driver.executeScript<string[]>(
          `const legend = document.querySelector(arguments[0]);
           const rows = [...legend.querySelectorAll('.legend-body > *')];
           return rows.filter((row) => row.offsetHeight > 0).filter((row) => {
             row.scrollIntoView({ block: 'end' });
             const { left, bottom, width } = row.getBoundingClientRect();
             return !legend.contains(document.elementFromPoint(left + width / 2, bottom - 2));
           }).map((row) => row.textContent);`,
          css('legend'),
        );
        assert.deepEqual(covered, [], where);
        // The page itself has not moved, and what stands beside the legend is complete.
        const [moved, cut] = await browser.driver.executeScript<[number, string[]]>(
          `const map = document.querySelector(arguments[0]).getBoundingClientRect();
           const parts = [...document.querySelectorAll('.map-overlay > *')]
             .filter((e) => e.checkVisibility() && !e.matches('.legend'));
           return [document.querySelector('#app').scrollTop, parts.filter((e) =>
             e.scrollHeight > e.clientHeight + 1 || e.getBoundingClientRect().bottom > map.bottom)
             .map((e) => e.className)];`,
          css('map'),
        );
        assert.equal(moved, 0, where);
        assert.deepEqual(cut, [], where);
        // On a phone the open legend lies on the sources until somebody closes it.
        if (width > 900) assert.deepEqual(await overlaps(), [], where);
      }
    assert.deepEqual(browser.errors, []);
  });
}

test('the open legend does not scroll where all of it fits (REQ-055)', async () => {
  await browser.resize(1440, 1700);
  await openBetweenStations('ds');
  await openLegend();
  const hidden = await browser.driver.executeScript<number>(
    'const e = document.querySelector(arguments[0]); return e.scrollHeight - e.clientHeight',
    css('legend'),
  );
  assert.equal(hidden, 0);
});

test('Tab from the search to the map brings the map into view on a phone (REQ-055)', async () => {
  await browser.resize(390, 844);
  await open();
  await settled();
  await focusOn('search');
  assert.equal(await sheetState(), 'full');
  // Backwards from the first control after the map is one step instead of hundreds.
  await browser.driver.executeScript(
    'arguments[0].focus()',
    await browser.driver.findElement(By.css(LEAFLET.zoomIn)),
  );
  await pressShiftTab();
  await until('the list makes room', async () => (await sheetState()) === 'half');
  await atRest();
  assert.ok(await focusIsFree());
});

test('the keyboard measures to the middle of the map, and the words fit (REQ-055)', async () => {
  for (const [width, tall] of [
    [320, 640],
    [720, 450],
    [1440, 900],
  ] as const) {
    await browser.resize(width, tall);
    for (const lang of LANGUAGES_OF_PAGE) {
      await openBetweenStations('d', lang);
      await until(`the page is ${lang}`, async () => (await language()) === lang);
      await focusOn('distanceTool');
      await pressKey(Key.ENTER);
      await atRest();
      const hidden = await browser.driver.executeScript<number>(
        `const box = document.querySelector(arguments[0]);
         const list = document.querySelector('.panel').getBoundingClientRect();
         return Math.max(box.scrollHeight - box.clientHeight,
           list.left === 0 && list.right === innerWidth
             ? box.getBoundingClientRect().bottom - list.top : 0);`,
        css('distancePanel'),
      );
      assert.ok(hidden <= 0, `${lang} at ${width} px: ${hidden} px of the box are hidden`);
      assert.deepEqual(await cutWords(), [], `${lang} at ${width} px`);
      await focusOn('map');
      await pressKey(Key.ENTER);
      await until('the distance shows', async () => /\d km/.test(await textOf('distanceResult')));
      assert.equal(await focused(), TEST_IDS.map);
    }
  }
  assert.deepEqual(browser.errors, []);
});

test('the map shows the focus of the keyboard, and none after a click (REQ-055)', async () => {
  /** The look of the ring. "" = there is none. */
  const ring = (): Promise<string> =>
    browser.driver.executeScript(
      `const look = getComputedStyle(document.querySelector(arguments[0]), '::after');
       return look.content === 'none' ? '' : look.outlineStyle + ' ' + look.outlineOffset;`,
      css('map'),
    );
  for (const [width, tall] of [
    [1440, 900],
    [390, 844],
  ] as const) {
    await browser.resize(width, tall);
    // Without markers, so that none lies under the click.
    await openBetweenStations('-');
    assert.equal(await ring(), '');
    await focusOn('search');
    await pressKey(Key.TAB);
    await focusOn('map');
    assert.equal(await ring(), 'solid -3px');
    // On a phone the list still slides down from the search.
    await atRest();
    await (await visible('map')).click();
    assert.equal(await ring(), '');
  }
});

test('Tab leaves the map behind, also between single markers (REQ-055)', async () => {
  await browser.driver.get('about:blank');
  await browser.driver.get(`${site.url}#map=11/47.6000/11.7000`);
  await settled();
  await focusOn('map');
  /** The markers in the order of the focus. */
  await browser.driver.executeScript(
    `window.__walk = [];
     document.addEventListener('focusin', ({ target }) => {
       if (target.matches('.leaflet-marker-icon')) window.__walk.push(target);
     });`,
  );
  const inMap = (): Promise<boolean> =>
    browser.driver.executeScript(
      'return document.querySelector(arguments[0]).contains(document.activeElement)',
      css('map'),
    );
  const markers = await markerCount();
  for (let tabs = 0; (await inMap()) && tabs < markers + 100; tabs += 25) {
    await pressKey(...Array<string>(25).fill(Key.TAB));
  }
  assert.equal(await inMap(), false, `the focus is still on the map with ${markers} markers`);
  const [walked, different] = await browser.driver.executeScript<[number, number]>(
    'return [window.__walk.length, new Set(window.__walk).size]',
  );
  assert.ok(walked > 10, `${walked} markers`);
  assert.equal(different, walked, 'no marker gets the focus twice');
});

test('two links at the start of the page skip to the list and to the map (REQ-055)', async () => {
  await browser.resize(320, 640);
  const names = new Set<string>();
  for (const lang of LANGUAGES_OF_PAGE) {
    await openBetweenStations('d', lang);
    await until(`the page is ${lang}`, async () => (await language()) === lang);
    await pressKey(Key.TAB);
    await pressKey(Key.TAB);
    await atRest();
    const [text, left, right] = await browser.driver.executeScript<[string, number, number]>(
      `const e = document.activeElement;
       const box = e.getBoundingClientRect();
       return [e.matches('.skip') ? e.textContent : '', box.left, box.right];`,
    );
    names.add(text);
    assert.ok(left >= 0 && right <= 320 && (await focusIsFree()), `${lang}: ${text}`);
    await pressKey(Key.ENTER);
    assert.equal(await focused(), TEST_IDS.map, lang);
    assert.ok(await focusIsFree(), lang);
  }
  assert.ok(!names.has('') && names.size === LANGUAGES_OF_PAGE.length, [...names].join());
});

test('"show more places" keeps the focus in view, and still adds places (REQ-055)', async () => {
  const cards = async (): Promise<number> => (await all(css('card'))).length;
  for (const [width, tall] of [
    [1440, 900],
    [390, 844],
  ] as const) {
    await browser.resize(width, tall);
    await open();
    await settled();
    const first = await cards();
    await focusOn('map');
    await pressShiftTab();
    // On a phone and on a computer the button is the last control before the map.
    assert.equal(await focused(), TEST_IDS.listMore);
    await new Promise((resolve) => setTimeout(resolve, 500));
    assert.ok(await focusIsFree(), `The button is out of view at ${width} px`);
    assert.equal(await cards(), first);
    await pressKey(Key.ENTER);
    await until('the next places are there', async () => (await cards()) > first);
    const isNew = await browser.driver.executeScript<boolean>(
      'const e = document.activeElement; return [...document.querySelectorAll(arguments[0])].indexOf(e.closest(arguments[0])) === arguments[1]',
      css('card'),
      first,
    );
    assert.ok(isNew, 'The focus is not on the first new place');
    assert.ok(await focusIsFree());
    // Who scrolls needs no button.
    const second = await cards();
    await browser.driver.executeScript(
      'document.querySelector(arguments[0]).scrollIntoView()',
      css('listMore'),
    );
    await until('scrolling adds places', async () => (await cards()) > second);
  }
});
