// SPDX-License-Identifier: GPL-3.0-or-later
// The answers to the design review for the toolbar, the map and the theme (REQ-058).
import * as L from 'leaflet';
import { MarkerClusterGroup, type MarkerClusterGroupOptions } from 'leaflet.markercluster';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTranslator } from '../../../src/i18n';
import { clusterIcon, destinationIcon } from '../../../src/map/markers';
import { ICONS } from '../../../src/ui/icons';
import { NOW, source, trip } from '../../fixtures/ui/fixture';
import { byId, click, media, polyfill, start, type Harness } from './setup';

const LOADED = [source(), source({ id: 'b' })];
const css = readFileSync('src/styles/main.css', 'utf8').replace(/\s+/g, ' ');
let page: Harness | null = null;

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  polyfill();
  media.clear();
  localStorage.clear();
  history.replaceState(null, '', '/');
});
afterEach(() => {
  page?.app.dispose();
  page = null;
  document.documentElement.style.fontSize = '';
  vi.useRealTimers();
});

describe('the groups on the map', () => {
  it.each([
    ['12px', 44, 56],
    ['16px', 44, 56],
    ['18px', 49.5, 63],
    ['20px', 55, 70],
    ['32px', 55, 70],
  ])('at a text size of %s are as wide as their signs need', (size, station, destination) => {
    document.documentElement.style.fontSize = size;
    page = start();
    // A phone starts without the stations.
    click('layer-stations');
    const found: unknown[] = [];
    page.app.map.map.eachLayer((layer: L.Layer) => {
      if (layer instanceof MarkerClusterGroup) {
        const { clusterPane, maxClusterRadius } = layer.options as MarkerClusterGroupOptions;
        found.push([clusterPane, maxClusterRadius]);
      }
    });
    expect(found).toHaveLength(2);
    expect(Object.fromEntries(found as [string, number][])).toEqual({ station, destination });
    // The same limits as the signs in the style sheet.
    expect(css).toContain('--mark: clamp(1px, 0.0625rem, 1.25px);');
  });
});

describe('the chip of the sources', () => {
  const words = (): (string | null | undefined)[] =>
    ['b', 'small'].map((tag) => byId('sources').querySelector(tag)?.textContent);

  it('shows the time as soon as every source is loaded, and keeps the count', () => {
    page = start();
    expect(words()).toEqual(['1 Quelle gestört', '2/5 Quellen geladen']);
    page.emit({ sources: [source(), source({ id: 'b', status: 'stale' })] });
    expect(words()).toEqual(['1/2 Quellen geladen', 'Zuletzt geladen: 25.12., 07:20']);
    page.emit({ sources: LOADED });
    expect(words()).toEqual(['Geladen: 25.12., 07:20', '2/2 Quellen geladen']);
    expect(byId('progress').textContent).toBe('2/2 Quellen geladen');
  });

  it('shows the count while it loads, after a failure and without a time', () => {
    page = start();
    page.emit({ sources: LOADED, loading: true });
    expect(words()[0]).toBe('2/2 Quellen geladen');
    page.emit({ sources: [source(), source({ id: 'b', status: 'error', error: 'timeout' })] });
    expect(words()).toEqual(['1 Quelle gestört', '1/2 Quellen geladen']);
    page.emit({ sources: LOADED, lastSuccessAt: null });
    expect(words()).toEqual(['2/2 Quellen geladen', 'Noch keine Live-Daten']);
    page.emit({ sources: [] });
    expect(words()[0]).toBe('Lade Daten …');
  });
});

describe('the legend and the menu', () => {
  it('has a sign of its own for the legend, and help comes first in the menu', () => {
    page = start();
    const path = byId('legend').querySelector('summary path')?.getAttribute('d');
    expect(path).toBe(ICONS.legend);
    expect(path).not.toBe(ICONS.pin);
    expect(byId('more').querySelector('button')?.dataset['testid']).toBe('help');
  });

  it('explains the signs first and has the switches of the layers below', () => {
    page = start();
    expect(byId('legend').querySelector('summary')?.textContent).toBe('Zeichen und Ebenen');
    const parts = [...byId('legend').querySelectorAll('h3, .scale, .legend-body > .toggle input')];
    expect(
      parts.map((part) => (part as HTMLElement).dataset['testid'] ?? part.textContent),
    ).toEqual([
      'Zeichen auf der Karte',
      '012050100200+',
      'Ebenen der Karte',
      'layer-destinations',
      'layer-stations',
      'layer-empty',
      'layer-snow',
      'layer-weather',
    ]);
  });

  it('has the snowflakes as the last tool of the menu, with words that call them decoration', () => {
    page = start();
    expect(byId('more').lastElementChild).toBe(byId('snowfall-switch'));
    expect(byId('snowfall-switch').textContent).toBe('Flocken zeigen (Schmuck)');
    expect(byId('snowfall-switch').getAttribute('role')).toBe('switch');
    expect(document.querySelectorAll('.tools > .tool')).toHaveLength(3);
  });

  it('explains the sign of a match and the dashed edge', () => {
    page = start();
    const lines = [...byId('legend').querySelectorAll('.legend-body > p')];
    const line = (text: string): Element | undefined =>
      lines.find(({ textContent }) => textContent.includes(text));
    expect(line('Passt zu allen Filtern')?.querySelector('.match-sign')).toBeInstanceOf(Element);
    expect(line('Gestrichelt')?.querySelector('.sample-mapped')).toBeInstanceOf(Element);
  });
});

describe('a place that passes all filters', () => {
  const de = createTranslator('de');
  const htmlOf = (icon: { options: { html?: unknown } }): HTMLElement =>
    icon.options.html as HTMLElement;
  const look = { selected: false, passes: false, favourite: false };

  it('has a sign and says so', () => {
    const match = htmlOf(destinationIcon(de, trip(), { ...look, passes: true }));
    expect(match.querySelector('.match-sign svg')).not.toBeNull();
    expect(match.textContent).toContain('passt zu allen Filtern');
    const other = htmlOf(destinationIcon(de, trip(), look));
    expect(other.querySelector('.match-sign')).toBeNull();
    expect(other.textContent).not.toContain('Filtern');
  });

  it('marks also its group', () => {
    expect(htmlOf(clusterIcon('destination', 3, 'x', true)).querySelector('.match-sign')).not.toBe(
      null,
    );
    expect(htmlOf(clusterIcon('destination', 3, 'x')).querySelector('.match-sign')).toBeNull();
  });

  it('marks the group on the map until no place in it passes', () => {
    media.set('(min-width: 56.25em)', true);
    media.set('(prefers-reduced-motion: reduce)', true);
    page = start();
    // So far out all places are in groups.
    page.app.map.map.setView([47.4, 11.3], 5, { animate: false });
    const groups = (): Element[] => [...document.querySelectorAll('.cluster-destination')];
    const marked = (): Element[] => groups().filter((e) => e.querySelector('.match-sign'));
    expect(groups().length).toBeGreaterThan(0);
    expect(marked()).toHaveLength(1);
    expect(marked()[0]?.textContent).toContain('der zu allen Filtern passt');
    // The number stays the first hidden text: it is what a visitor sees.
    expect(marked()[0]?.querySelector('span[aria-hidden]')?.textContent).toMatch(/^×\d+$/);
    // The invented place has 42 cm.
    click('filters-open');
    const depth = byId<HTMLInputElement>('filter-snow');
    depth.value = '50';
    for (const type of ['input', 'change']) depth.dispatchEvent(new Event(type, { bubbles: true }));
    vi.advanceTimersByTime(500);
    expect(groups().length).toBeGreaterThan(0);
    expect(marked()).toHaveLength(0);
  });
});

describe('the weather on a short phone', () => {
  it('explains the signs also in the legend, because the key hides them there', () => {
    vi.stubGlobal('fetch', () => new Promise(() => undefined));
    page = start();
    click('weather-map');
    const samples = byId('weather-legend').querySelectorAll('.weather-samples li');
    expect([...samples].map(({ textContent }) => textContent)).toEqual([
      'Regen',
      'unten Regen, oben Schnee',
      'Schnee',
      'trocken',
      'keine Angabe',
    ]);
    vi.unstubAllGlobals();
  });
});

describe('the snowflakes', () => {
  it('fall inside the map, below its buttons', () => {
    page = start();
    expect(byId('snowfall-canvas').parentElement).toBe(byId('map'));
    // Leaflet: windows of points have 700, buttons 800.
    const level = Number(/\.snowfall \{[^}]*z-index: (\d+)/.exec(css)?.[1]);
    expect(level).toBeGreaterThan(700);
    expect(level).toBeLessThan(800);
  });
});

/** The browser tests measure the page. These rules have no measure of their own there. */
describe('style rules', () => {
  it.each([
    ['the ring in the list of languages', /\.lang-item \{.*?&:focus-visible \{ outline: 3px solid/],
    ['the faded edge of the quick filters', /\.quick \{[^}]*mask-image: linear-gradient/],
    ['the link of a source', /\.source \{[^}]*min-height: 44px/],
    ['the handle of the list', /\.sheet-handle \{[^}]*height: 44px/],
    ['the slider of the weather', /\.weather-key \{[^@]*?input \{ width: 100%; height: 44px/],
    ['the edge of a message', /\.toast \{[^}]*border: 1px solid light-dark\(/],
    ['the edge of a tooltip', /\.tooltip \{[^}]*border: 1px solid light-dark\(/],
    ['a quiet 0 cm in the dark', /\.depth-0 \{ background: light-dark\(#ffffff, /],
    [
      'a filter button that is solid only with a filter',
      /&\[data-testid='filters-open'\] \{ border-color: var\(--fox\); color: var\(--fox\); &:has\(> \.filter-count\) \{ background: var\(--fox\)/,
    ],
    [
      'the word "Filter" on a phone',
      /\.tools > \.tool:not\(\[data-testid='filters-open'\]\) > span/,
    ],
    ['a title of the legend that stays', /\.legend \{.*?summary \{ position: sticky/],
    ['a weather box that grows with the text', /\.weather-key \{[^}]*width: min\(17\.5rem, /],
    [
      'shortcuts that wrap when the words are large',
      /\.weather-quick \{ display: grid; [^@]*grid-template-columns: repeat\(3, minmax\(min-content, 1fr\)\);[^@]*@media \(max-width: 19\.9em\) \{ display: flex; flex-wrap: wrap; \}/,
    ],
    ['signs that grow with the text', /\.place-sign \{[^}]*font-size: calc\(13 \* var\(--mark\)\)/],
  ])('has %s', (_name, rule) => {
    expect(css).toMatch(rule);
  });
});
