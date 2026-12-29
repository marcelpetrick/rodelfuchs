// SPDX-License-Identifier: GPL-3.0-or-later
// The answers to the walk through the page with the keyboard only (REQ-055).
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Place } from '../../../src/contract/types';
import { createTranslator, loadLanguage } from '../../../src/i18n';
import { LANGS } from '../../../src/i18n/languages';
import { installTooltips } from '../../../src/ui/effects';
import { destination, FixtureClient, station, trip } from '../../fixtures/ui/fixture';
import { all, byId, click, media, polyfill, small, start, type Harness } from './setup';

const WIDE = '(min-width: 56.25em)';
const REDUCED = '(prefers-reduced-motion: reduce)';
const css = readFileSync('src/styles/main.css', 'utf8').replace(/\s+/g, ' ');
let page: Harness | null = null;
const run = (...args: Parameters<typeof start>): Harness => (page = start(...args));
const active = (): HTMLElement => document.activeElement as HTMLElement;
const sheet = (): string | undefined => byId('panel').dataset['sheet'];
const key = (name = 'Tab', target: EventTarget = document.body): void =>
  void target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }));
const finger = (): void =>
  void document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
/** The Tab key moves the focus to this element. */
const tabTo = (element: HTMLElement): void => {
  key();
  element.focus();
};
const rect = (left: number, top: number, width: number, height: number): DOMRect =>
  ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect;
/** jsdom has no layout: every element gets the first box whose selector fits. */
const layout = (boxes: Record<string, DOMRect>): void => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const found = Object.entries(boxes).find(([selector]) => this.matches(selector));
    return found?.[1] ?? rect(0, 0, 0, 0);
  });
};
const scrolled = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  polyfill();
  media.clear();
  localStorage.clear();
  history.replaceState(null, '', '/');
  scrolled.mockClear();
  Element.prototype.scrollIntoView = function (how) {
    scrolled(this, how);
  };
});
afterEach(() => {
  page?.app.dispose();
  page = null;
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.replaceChildren();
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
});

describe('a tooltip while a menu closes', () => {
  const errors = vi.fn();
  let stop = (): void => undefined;
  let button: HTMLElement;
  let showPopover: ReturnType<typeof vi.fn>;
  const isOpen = (): boolean => document.querySelector('.tooltip.is-open') !== null;
  const busy = (): never => {
    throw new DOMException('Invalid during another operation', 'InvalidStateError');
  };

  beforeEach(() => {
    errors.mockClear();
    window.addEventListener('error', errors);
    showPopover = vi.fn();
    Object.assign(HTMLElement.prototype, { showPopover, hidePopover: vi.fn() });
    document.body.innerHTML = '<button data-tip="Erklärung">Menü</button>';
    button = document.querySelector('button') as HTMLElement;
    const { matches } = Element.prototype;
    vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, selector) {
      return selector === ':focus-visible' || matches.call(this, selector);
    });
    stop = installTooltips();
  });
  afterEach(() => {
    stop();
    window.removeEventListener('error', errors);
    Reflect.deleteProperty(HTMLElement.prototype, 'showPopover');
    Reflect.deleteProperty(HTMLElement.prototype, 'hidePopover');
  });

  it('comes a moment later, once, and without an error', () => {
    showPopover.mockImplementationOnce(busy);
    button.focus();
    expect(isOpen()).toBe(false);
    vi.runAllTimers();
    expect(isOpen()).toBe(true);
    expect(showPopover).toHaveBeenCalledTimes(2);
    expect(errors).not.toHaveBeenCalled();
  });

  it('does not come when the focus has moved on or the button is gone', () => {
    showPopover.mockImplementation(busy);
    button.focus();
    button.blur();
    vi.runAllTimers();
    expect(showPopover).toHaveBeenCalledTimes(1);
    button.focus();
    button.remove();
    vi.runAllTimers();
    expect(showPopover).toHaveBeenCalledTimes(2);
    expect(button.hasAttribute('aria-describedby')).toBe(false);
    expect(errors).not.toHaveBeenCalled();
  });

  it('stays away when the browser refuses twice', () => {
    showPopover.mockImplementation(busy);
    button.focus();
    vi.runAllTimers();
    expect(showPopover).toHaveBeenCalledTimes(2);
    expect(isOpen()).toBe(false);
    expect(button.hasAttribute('aria-describedby')).toBe(false);
    expect(errors).not.toHaveBeenCalled();
  });
});

describe('the map under a full list on a phone', () => {
  const fullList = (): void => {
    run();
    byId('search').focus();
    expect(sheet()).toBe('full');
  };

  it.each(['map', 'snow-map', 'layer-stations'])('comes into view when Tab goes to %s', (id) => {
    fullList();
    tabTo(byId(id));
    expect(sheet()).toBe('half');
  });

  it('stays covered for a finger, and in the list', () => {
    fullList();
    tabTo(byId('sort'));
    expect(sheet()).toBe('full');
    finger();
    byId('map').focus();
    expect(sheet()).toBe('full');
  });

  it('comes into view for the link to the map, also without a key', () => {
    fullList();
    finger();
    document.querySelector<HTMLElement>('.skip[href="#map"]')?.click();
    expect(sheet()).toBe('half');
    expect(active()).toBe(byId('map'));
  });

  it('leaves a small list small', () => {
    run();
    click('sheet-handle');
    click('sheet-handle');
    expect(sheet()).toBe('peek');
    tabTo(byId('map'));
    expect(sheet()).toBe('peek');
  });

  it('changes nothing on a wide screen', () => {
    media.set(WIDE, true);
    run();
    click('sheet-handle');
    tabTo(byId('map'));
    expect(sheet()).toBe('full');
  });
});

describe('the distance tool', () => {
  it('measures to the middle of the map with the Enter key', () => {
    run();
    click('distance-tool');
    key('Enter', byId('map'));
    expect(byId('distance-result').textContent).toContain('Punkt auf der Karte');
    expect(document.querySelector('.measure-label')?.textContent).toContain('km Luftlinie');
  });

  it('says so in five languages', async () => {
    await Promise.all(LANGS.map(loadLanguage));
    const enter = { de: 'Eingabe', en: 'Enter', fr: 'Entrée', es: 'Intro', it: 'Invio' };
    for (const lang of LANGS) {
      const tr = createTranslator(lang);
      expect(tr.t('distance.hint'), lang).toContain(enter[lang]);
      const help = tr.t('help.keyboardText').split(enter[lang]);
      expect(help.length - 1, lang).toBe(3);
    }
  });
});

it('a second skip link goes to the map itself', () => {
  run();
  const links = [...document.querySelectorAll<HTMLElement>('.skip')];
  expect(links.map((link) => link.textContent)).toEqual([
    'Zur Liste springen',
    'Zur Karte springen',
  ]);
  links[1]?.click();
  expect(active()).toBe(byId('map'));
});

describe('a focus that comes back after a redraw', () => {
  const list = rect(0, 400, 390, 440);
  const seen = rect(16, 500, 100, 44);

  it('is in view after a key has changed the list', () => {
    layout({ '.panel-body': list, '*': seen });
    run();
    tabTo(byId('only-favourites'));
    scrolled.mockClear();
    click('only-favourites');
    expect(scrolled).toHaveBeenCalledExactlyOnceWith(byId('only-favourites'), { block: 'nearest' });
  });

  it('is in view on the title when the control has gone', () => {
    layout({ '.panel-body': list, '[hidden] *': rect(0, 0, 0, 0), '*': seen });
    run();
    document.querySelector<HTMLElement>('.card-open')?.click();
    click('compare-toggle');
    tabTo(byId('compare-clear'));
    scrolled.mockClear();
    click('compare-clear');
    expect(active().tagName).toBe('H2');
    expect(scrolled).toHaveBeenCalledExactlyOnceWith(active(), { block: 'nearest' });
  });

  it.each([
    ['above', rect(16, 300, 100, 44)],
    ['below', rect(16, 900, 100, 44)],
  ])('does not pull back who has scrolled away from a control %s', (_where, box) => {
    layout({ '.panel-body': list, '*': box });
    run();
    tabTo(byId('only-favourites'));
    scrolled.mockClear();
    page?.emit({ loading: true });
    expect(active()).toBe(byId('only-favourites'));
    expect(scrolled).not.toHaveBeenCalled();
  });

  it('does not move the list of a finger', () => {
    layout({ '.panel-body': list, '*': seen });
    run();
    finger();
    byId('only-favourites').focus();
    click('only-favourites');
    expect(scrolled).not.toHaveBeenCalled();
  });
});

describe('a marker under other things', () => {
  const at = { lat: 47.6, lon: 11.7, elevationM: 1 };
  const boxes = {
    '.map': rect(0, 60, 390, 400),
    '.leaflet-control-attribution': rect(0, 420, 390, 20),
    '.map-overlay > *': rect(12, 72, 100, 46),
  };
  const hidden = { ...boxes, '.leaflet-marker-icon': rect(100, 410, 34, 34) };
  const marker = (): HTMLElement =>
    document.querySelector('.leaflet-marker-icon.station') as HTMLElement;
  const show = (...args: Parameters<typeof start>): Harness => {
    media.set(REDUCED, true);
    media.set(WIDE, true);
    run(...args).app.map.map.setView([at.lat, at.lon], 12, { animate: false });
    page?.emit({ stations: [station({ id: 'near', location: at })] });
    return page as Harness;
  };

  it('moves out when Tab goes to it', () => {
    const { app } = show();
    layout(hidden);
    const before = app.map.map.latLngToContainerPoint([at.lat, at.lon]);
    tabTo(marker());
    const after = app.map.map.latLngToContainerPoint([at.lat, at.lon]);
    expect(after.subtract(before)).toMatchObject({ x: 0, y: -32 });
  });

  it.each([
    ['for a finger', hidden, finger],
    ['when it is free', { ...boxes, '.leaflet-marker-icon': rect(200, 200, 34, 34) }, key],
    ['when nothing is free', { ...hidden, '.map-overlay > *': rect(0, 60, 390, 400) }, key],
  ])('keeps the map %s', (_when, places, input) => {
    const { app } = show();
    layout(places);
    const before = app.map.view();
    input();
    marker().focus();
    expect(app.map.view()).toEqual(before);
  });

  it('keeps the way back to the view before the place was opened', () => {
    const { app } = show();
    // So far away that the map jumps back and does not glide.
    app.map.map.setView([47.2, 11.2], 12, { animate: false });
    const before = app.map.view();
    document.querySelector<HTMLElement>('.card-open')?.click();
    layout(hidden);
    const opened = app.map.view();
    tabTo(document.querySelector('.leaflet-marker-icon.is-selected') as HTMLElement);
    expect(app.map.view()).not.toEqual(opened);
    click('detail-back');
    vi.advanceTimersByTime(20);
    expect(app.map.view().lat).toBeCloseTo(before.lat, 3);
    expect(app.map.view().lon).toBeCloseTo(before.lon, 3);
  });

  it('gets the focus back from its details', () => {
    show();
    tabTo(marker());
    key('Enter', marker());
    expect(byId('station-detail')).toBeTruthy();
    click('detail-back');
    vi.advanceTimersByTime(20);
    expect(all('station-detail')).toHaveLength(0);
    expect(active()).toBe(marker());
  });

  it('gets the focus back from a place without a card', () => {
    // The list draws 30 cards at first, so the last place has none yet.
    const trips = Array.from({ length: 31 }, (_, index) =>
      trip({
        reasons: [],
        destination: destination({
          id: `p${index}`,
          name: `Ort ${index}`,
          location: { lat: index === 30 ? 47.71 : 46.9, lon: 11.72, elevationM: 1 },
        }),
      }),
    );
    const { app } = show({
      loadRegistry: () => trips.map((entry) => entry.destination),
      buildTrips: () => [...trips],
      sortTrips: (list) => [...list],
    });
    app.map.map.setView([47.71, 11.72], 12, { animate: false });
    const place = (): Element | undefined =>
      [...document.querySelectorAll('.leaflet-marker-icon.is-match')].find((element) =>
        element.textContent.includes('Ort 30'),
      );
    expect(document.querySelector('[data-focus="card-p30"]')).toBeNull();
    key('Enter', place() as Element);
    expect(byId('detail').textContent).toContain('Ort 30');
    click('detail-back');
    vi.advanceTimersByTime(20);
    expect(all('detail')).toHaveLength(0);
    expect(active()).toBe(place());
  });

  it('leaves the focus on the title after a click, and when it has gone', () => {
    show();
    finger();
    marker().click();
    click('detail-back');
    vi.advanceTimersByTime(20);
    expect(active().id).toBe('list-title');
    key('Enter', marker());
    click('layer-stations');
    click('detail-back');
    vi.advanceTimersByTime(20);
    expect(active().id).toBe('list-title');
  });
});

describe('"show more places"', () => {
  const HOME: Place = destination().location;
  let near = (): void => undefined;
  const observe = vi.fn();
  const show = (count: number): void => {
    const trips = Array.from({ length: count }, (_, index) =>
      trip({ destination: destination({ id: `p${index}`, location: HOME }) }),
    );
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(told: (entries: { isIntersecting: boolean }[]) => void) {
          near = () => told([{ isIntersecting: true }]);
        }
        observe = observe;
        unobserve = vi.fn();
        disconnect = vi.fn();
      },
    );
    run(
      {
        loadRegistry: () => trips.map((entry) => entry.destination),
        buildTrips: () => [...trips],
        sortTrips: (list) => [...list],
      },
      new FixtureClient(small()),
    );
  };
  afterEach(() => vi.unstubAllGlobals());

  it('stays in place while it has the focus, and works again after that', () => {
    show(70);
    byId('list-more').focus();
    near();
    expect(all('card')).toHaveLength(30);
    expect(active()).toBe(byId('list-more'));
    observe.mockClear();
    byId('map').focus();
    // Only a new watch gives a new answer: the button may be in view all the time.
    expect(observe).toHaveBeenCalledExactlyOnceWith(byId('list-more'));
    near();
    expect(all('card')).toHaveLength(60);
  });

  it('adds places with the Enter key and goes on at the first new one', () => {
    show(50);
    byId('list-more').focus();
    click('list-more');
    expect(all('card')).toHaveLength(50);
    expect(active().dataset['focus']).toBe('card-p30');
  });
});

describe('the menu of a phone', () => {
  const isOpen = (): boolean => byId('more').classList.contains('is-open');
  /** jsdom hides every popover, and a hidden control takes no focus. */
  const showMenu = (rule = '.more { display: grid; }'): void => {
    const style = document.createElement('style');
    style.textContent = rule;
    byId('panel').append(style);
  };

  it('stays open for a finger when new data gives the focus back to the list', () => {
    run();
    showMenu();
    finger();
    click('menu');
    byId('sort').focus();
    expect(isOpen()).toBe(true);
  });

  it('closes when Tab leaves it, not on the way to its button', () => {
    run();
    showMenu();
    click('menu');
    tabTo(byId('about'));
    tabTo(byId('menu'));
    expect(isOpen()).toBe(true);
    tabTo(byId('sheet-handle'));
    expect(isOpen()).toBe(false);
    expect(active()).toBe(byId('sheet-handle'));
  });

  it('gives the focus back to its button also after new data has drawn it again', () => {
    let open = false;
    const { matches } = Element.prototype;
    vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, selector) {
      return selector === ':popover-open'
        ? open && this.id !== 'tooltip'
        : matches.call(this, selector);
    });
    // The browser gives the focus back to what had it before. After a redraw that is gone.
    Object.assign(HTMLElement.prototype, {
      showPopover: () => undefined,
      hidePopover(this: HTMLElement) {
        // The tooltip is a popover too, and it takes no focus away.
        if (!this.matches('.more')) return;
        open = false;
        active().blur();
      },
    });
    try {
      run();
      showMenu();
      open = true;
      byId('theme-switch').focus();
      page?.emit({ loading: true });
      expect(active()).toBe(byId('theme-switch'));
      key('Escape', active());
      expect(open).toBe(false);
      expect(active()).toBe(byId('menu'));
    } finally {
      Reflect.deleteProperty(HTMLElement.prototype, 'showPopover');
      Reflect.deleteProperty(HTMLElement.prototype, 'hidePopover');
    }
  });

  it.each(['fit', 'home'])('closes after "%s", because the map shows the answer', (id) => {
    run();
    showMenu('.more.is-open { display: grid; }');
    click('menu');
    byId(id).focus();
    click(id);
    expect(isOpen()).toBe(false);
    expect(active()).toBe(byId('menu'));
    // In some browsers a press gives a button no focus. Then none moves.
    click('menu');
    active().blur();
    click(id);
    expect(isOpen()).toBe(false);
    expect(active()).toBe(document.body);
  });

  it.each(['fit', 'home'])('leaves the focus on "%s" in the bar of a wide screen', (id) => {
    media.set(WIDE, true);
    run();
    showMenu();
    byId(id).focus();
    click(id);
    expect(active()).toBe(byId(id));
  });

  it('closes with Escape and leaves a focus elsewhere alone', () => {
    run();
    click('menu');
    active().blur();
    key('Escape');
    expect(isOpen()).toBe(false);
    expect(active()).toBe(document.body);
  });

  it('stays for a click in a browser whose buttons take no focus', () => {
    run();
    showMenu();
    click('menu');
    byId('help').focus();
    // Firefox and Safari on a Mac: the focus goes nowhere, then comes the click.
    byId('help').blur();
    expect(isOpen()).toBe(true);
    click('theme-switch');
    expect(isOpen()).toBe(true);
  });

  it('gets the focus back from a window that one of its tools has opened', () => {
    run();
    showMenu('.more.is-open { display: grid; }');
    const { focus } = HTMLElement.prototype;
    vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(function (this: HTMLElement, how) {
      if (isOpen() || !this.closest('.more')) focus.call(this, how);
    });
    click('menu');
    tabTo(byId('about'));
    click('about');
    byId('dialog-close').focus();
    expect(isOpen()).toBe(false);
    click('dialog-close');
    expect(active()).toBe(byId('menu'));
  });

  it('ends with the page', () => {
    run();
    const { app } = page as Harness;
    click('menu');
    app.dispose();
    tabTo(byId('sheet-handle'));
    expect(isOpen()).toBe(true);
    run();
  });
});

describe('a quick filter', () => {
  const boxes = { '.panel-body': rect(0, 400, 390, 440), '.chip': rect(300, 500, 200, 44) };

  it('comes completely into its row when Tab goes to it', () => {
    layout(boxes);
    run();
    tabTo(byId('quick-paid'));
    expect(scrolled).toHaveBeenCalledExactlyOnceWith(byId('quick-paid'), { block: 'nearest' });
  });

  it('stays under a finger', () => {
    layout(boxes);
    run();
    finger();
    byId('quick-paid').focus();
    expect(scrolled).not.toHaveBeenCalled();
  });
});

/** The browser tests measure most of this. */
describe('style rules', () => {
  it.each([
    [
      'a legend that scrolls',
      /\.map-overlay:has\(\.legend\[open\]\) \{ grid-template-rows: auto minmax/,
    ],
    ['a ring inside the map', /\.map:focus-visible::after \{[^}]*outline-offset: -3px/],
    ['a ring inside the zoom buttons', /\.leaflet-bar a:focus-visible \{ outline-offset: -3px/],
    ['room for the ring of a quick filter', /\.quick \{[^}]*padding: 5px/],
    ['room for the handle above the focus', /\.panel-body \{[^}]*scroll-padding-block: 2\dpx/],
  ])('has %s', (_name, rule) => {
    expect(css).toMatch(rule);
  });
});
