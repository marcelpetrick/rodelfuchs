// SPDX-License-Identifier: GPL-3.0-or-later
// REQ-091: the page says clearly when a download does not work.
import * as L from 'leaflet';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Snapshot, SourceState, Trip } from '../../../src/contract/types';
import { LIMITS } from '../../../src/data/config';
import { initialSources } from '../../../src/data/sources';
import { createTranslator } from '../../../src/i18n';
import { LANGS } from '../../../src/i18n/languages';
import { loadLanguage } from '../../../src/i18n/packs';
import { MAX_READING_AGE_MS, nameOf, REFRESH_MS } from '../../../src/ui/source-notice';
import { destination, FixtureClient, source, trip, weather } from '../../fixtures/ui/fixture';
import { all, byId, click, media, polyfill, small, start, type Harness } from './setup';

const css = readFileSync('src/styles/main.css', 'utf8').replace(/\s+/g, ' ');
let page: Harness | null = null;
const text = (id: string): string => byId(id).textContent ?? '';
const plain = (id: string): string => text(id).replace(/\s+/gu, ' ');
const notice = (): HTMLElement => byId('source-notice');
const words = (): string => plain('source-notice-text');
const spoken = (): string => text('notice-spoken');

const TYROL = source({ id: 'tirol-ogd', name: 'Land Tirol' });
const FAILED: SourceState = {
  ...TYROL,
  status: 'error',
  error: 'network',
  recordCount: 0,
  lastSuccessAt: null,
};
const STALE: SourceState = { ...TYROL, status: 'stale', error: 'timeout' };
const WEATHER = source({ id: 'open-meteo', name: 'Open-Meteo', provides: ['weather'] });
const NO_WEATHER: SourceState = { ...WEATHER, status: 'stale', error: 'limit' };

const place = (id: string, fetchedAt: string | null): Trip =>
  trip({ destination: destination({ id }), weather: fetchedAt ? weather({ fetchedAt }) : null });

/** Starts the page. Without trips it has the six invented places. */
function show(first: Partial<Snapshot>, trips?: Trip[]): Harness {
  const deps = trips && {
    loadRegistry: () => trips.map((entry) => entry.destination),
    buildTrips: () => trips,
  };
  page = start(deps, new FixtureClient(small(first)));
  return page;
}

beforeEach(() => {
  vi.useFakeTimers();
  polyfill();
  media.clear();
  localStorage.clear();
  history.replaceState(null, '', '/');
});
afterEach(() => {
  page?.app.dispose();
  page = null;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('what the notice says', () => {
  it.each([
    ['offline', 'Keine Internetverbindung.'],
    ['timeout', 'Es hat zu lange gedauert.'],
    ['limit', 'Es gab zu viele Anfragen.'],
    ['http', 'Die Quelle meldet einen Fehler.'],
    ['malformed', 'Die Antwort war nicht lesbar.'],
    ['network', 'Die Quelle ist nicht erreichbar.'],
  ] as const)('names the data and the reason after "%s"', (error, reason) => {
    show({ sources: [source(), { ...FAILED, error }] });
    expect(notice().hidden).toBe(false);
    expect(words()).toBe(
      `Lädt gerade nicht: Schneestationen in Tirol. ${reason} Diese Werte fehlen.`,
    );
  });

  it('names the time of the old values that the page still shows', () => {
    const { emit } = show({ sources: [STALE] });
    expect(words()).toContain('Du siehst die letzten Werte, geladen: 07:20.');
    expect(words()).not.toContain('fehlen');
    // The time of another day never stands there without its day.
    emit({ sources: [{ ...STALE, lastSuccessAt: '2026-12-24T17:05:00Z' }] });
    expect(words()).toContain('geladen: 24.12., 18:05.');
  });

  it('does not promise values that are too old to show', () => {
    show({ sources: [{ ...STALE, lastSuccessAt: '2026-12-10T06:00:00Z' }] });
    expect(words()).toContain('Diese Werte fehlen.');
    expect(words()).not.toContain('geladen');
  });

  it('keeps old sled runs, which have no reading that gets too old', () => {
    const runs = source({ id: 'odh-sledding', provides: ['destinations'], error: 'http' });
    show({ sources: [{ ...runs, status: 'stale', lastSuccessAt: '2026-12-10T06:00:00Z' }] });
    expect(words()).toContain('Rodelbahnen in Südtirol. Die Quelle meldet einen Fehler.');
    expect(words()).toContain('geladen: 10.12., 07:00.');
  });

  it('takes the time of the weather from the forecasts, not from the source', () => {
    show({ sources: [NO_WEATHER] }, [
      place('a', '2026-12-25T06:10:00Z'),
      place('b', '2026-12-24T22:00:00Z'),
    ]);
    expect(words()).toBe(
      'Lädt gerade nicht: Wetter. Es gab zu viele Anfragen. ' +
        'Du siehst die letzten Werte, geladen: 24.12., 23:00 – 07:10.',
    );
  });

  it('says when only some places have a forecast, or none', () => {
    show({ sources: [NO_WEATHER] }, [place('a', '2026-12-25T06:10:00Z'), place('b', null)]);
    expect(words()).toContain('Für manche Orte fehlen Werte. Die anderen sind geladen: 07:10.');
    page?.app.dispose();
    show({ sources: [NO_WEATHER] }, [place('a', null)]);
    expect(words()).toContain('Diese Werte fehlen.');
  });

  it('is one notice for several sources, with one sentence for each reason', () => {
    const lake = source({ id: 'siag', status: 'error', error: 'network', lastSuccessAt: null });
    show({ sources: [FAILED, lake, { ...STALE, id: 'geosphere' }] });
    expect(all('source-notice')).toHaveLength(1);
    const lines = [...byId('source-notice-text').querySelectorAll('p')].map((p) => p.textContent);
    expect(lines).toEqual([
      'Lädt gerade nicht: Schneestationen in Tirol, Schneestationen in Südtirol. Die Quelle ist nicht erreichbar. Diese Werte fehlen.',
      'Lädt gerade nicht: Schneestationen in Österreich. Es hat zu lange gedauert. Du siehst die letzten Werte, geladen: 07:20.',
    ]);
  });

  it('says when the page tries again, as long as that lies ahead', () => {
    const { emit } = show({ sources: [FAILED, NO_WEATHER] });
    expect(plain('source-notice-next')).toBe('Die Seite versucht es spätestens um 07:35 wieder.');
    emit({ sources: [{ ...FAILED, lastAttemptAt: '2026-12-25T06:10:00Z' }] });
    expect(all('source-notice-next')).toHaveLength(0);
    // A refresh loads the weather too, but only the other sources tell when the last one began.
    emit({ sources: [TYROL, NO_WEATHER] });
    expect(plain('source-notice-next')).toContain('07:35');
    emit({ sources: [NO_WEATHER] });
    expect(all('source-notice-next')).toHaveLength(0);
  });

  it('names no time that is too far ahead after the clock was set back', () => {
    const { emit } = show({ sources: [{ ...FAILED, lastAttemptAt: '2026-12-25T09:30:00Z' }] });
    expect(notice().hidden).toBe(false);
    expect(all('source-notice-next')).toHaveLength(0);
    // The page tries at least every 15 minutes, so this is the latest time.
    emit({ sources: [{ ...FAILED, lastAttemptAt: '2026-12-25T06:30:00Z' }] });
    expect(plain('source-notice-next')).toContain('07:45');
  });

  it('names only hour and minute of the next try, also shortly before midnight', () => {
    const lastAttemptAt = '2026-12-31T22:54:00Z';
    page = start(
      { now: () => new Date('2026-12-31T22:55:00Z') },
      new FixtureClient(small({ sources: [{ ...FAILED, lastAttemptAt }] })),
    );
    expect(plain('source-notice-next')).toBe('Die Seite versucht es spätestens um 00:09 wieder.');
  });

  it('covers a load that broke as a whole', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const idle = source({ id: 'tirol-ogd', status: 'idle', recordCount: 0, lastSuccessAt: null });
    const worker = { ...small().worker, failure: { message: 'Error: broken' } };
    const { emit } = show({ sources: [idle], loading: true, worker });
    expect(notice().hidden).toBe(true);
    emit({ sources: [idle], worker });
    expect(words()).toContain('Auf dieser Seite gab es einen Fehler. Diese Werte fehlen.');
    expect(text('source-notice')).not.toContain('broken');
    emit({ sources: [idle], loading: true, worker });
    expect(notice().hidden).toBe(false);
  });

  it('knows a name for every source in every language', async () => {
    await Promise.all(LANGS.map(loadLanguage));
    const sources = initialSources();
    for (const lang of LANGS) {
      const tr = createTranslator(lang);
      const names = sources.map((entry) => nameOf(tr, entry));
      expect(new Set(names).size).toBe(sources.length);
      for (const { name } of sources) expect(names.join()).not.toContain(name);
    }
    const tr = createTranslator('de');
    const other = (provides: SourceState['provides']): string =>
      nameOf(tr, source({ id: 'x', name: 'Netz', provides }));
    expect(other(['weather'])).toBe('Wetter');
    expect(other(['stations'])).toBe('Schneestationen (Netz)');
    expect(other(['destinations'])).toBe('Rodelbahnen (Netz)');
  });

  it('uses the same limits as the data layer', () => {
    expect(REFRESH_MS).toBe(LIMITS.refreshMs);
    expect(MAX_READING_AGE_MS).toBe(LIMITS.maxReadingAgeMs);
  });
});

describe('when the notice shows', () => {
  it('stands first in the list and goes away by itself', () => {
    const { emit } = show({ sources: [FAILED] });
    const view = byId('list');
    expect(view.firstElementChild).toBe(notice());
    emit({ sources: [FAILED], stations: [] });
    expect(view.firstElementChild).toBe(notice());
    expect(view.children[1]?.className).toBe('list-head');
    emit({ sources: [TYROL] });
    expect(notice().hidden).toBe(true);
    expect(text('source-notice')).toBe('');
  });

  it('calls nothing failed while the first load still runs', () => {
    const waiting = source({ status: 'loading', lastSuccessAt: null, recordCount: 0 });
    const { emit } = show({ sources: [waiting], loading: true });
    expect(notice().hidden).toBe(true);
    // Values from the storage, before the first answer.
    emit({ sources: [{ ...TYROL, status: 'stale', fromCache: true }], loading: true });
    expect(notice().hidden).toBe(true);
  });

  it('stays the same during a new try and never takes the focus', () => {
    const { emit } = show({ sources: [TYROL] });
    emit({ sources: [FAILED] });
    expect(notice().contains(document.activeElement)).toBe(false);
    const button = byId('source-notice-retry');
    button.focus();
    emit({ sources: [{ ...FAILED, status: 'loading' }], loading: true });
    expect(byId('source-notice-retry')).toBe(button);
    expect(document.activeElement).toBe(button);
    // A new text keeps the focus on the same control.
    emit({ sources: [{ ...FAILED, error: 'http' }] });
    expect(document.activeElement).toBe(byId('source-notice-retry'));
    // Without the notice the title of the list has it, as after every control that goes away.
    emit({ sources: [TYROL] });
    expect(document.activeElement?.id).toBe('list-title');
  });

  it('leaves the offline message alone, also until the first try after it has ended', () => {
    const lost: SourceState = { ...STALE, error: 'offline' };
    const { emit } = show({ sources: [lost], online: false });
    expect(notice().hidden).toBe(true);
    expect(byId('banner').hidden).toBe(false);
    emit({ sources: [lost], loading: true });
    expect(notice().hidden).toBe(true);
    emit({ sources: [lost] });
    expect(notice().hidden).toBe(false);
    // Now it is known, so the next try does not hide it.
    emit({ sources: [lost], loading: true });
    expect(notice().hidden).toBe(false);
  });

  it('keeps the cards where they are when it comes and goes', () => {
    const { emit } = show({ sources: [TYROL] });
    const body = document.querySelector('.panel-body') as HTMLElement;
    vi.spyOn(body, 'scrollHeight', 'get').mockImplementation(() => (notice().hidden ? 1000 : 1130));
    body.scrollTop = 400;
    emit({ sources: [FAILED] });
    expect(body.scrollTop).toBe(530);
    emit({ sources: [TYROL] });
    expect(body.scrollTop).toBe(400);
    body.scrollTop = 0;
    emit({ sources: [FAILED] });
    expect(body.scrollTop).toBe(0);
  });

  it('changes its language with the page', async () => {
    show({ sources: [FAILED] });
    expect(spoken()).not.toBe('');
    click('lang-switch');
    click('lang-en');
    await vi.advanceTimersByTimeAsync(0);
    expect(words()).toContain('Not loading right now: snow stations in Tyrol.');
    // The new language is no news about the data.
    expect(spoken()).toBe('');
  });
});

describe('for a screen reader', () => {
  it('announces the start and the end once', () => {
    const { emit } = show({ sources: [TYROL] });
    expect(byId('notice-spoken').getAttribute('aria-live')).toBe('polite');
    expect(spoken()).toBe('');
    emit({ sources: [FAILED], loading: true });
    expect(spoken()).toBe('');
    emit({ sources: [FAILED] });
    expect(spoken()).toContain('Schneestationen in Tirol. Die Quelle ist nicht erreichbar.');
    const node = byId('notice-spoken').firstChild;
    emit({ sources: [{ ...FAILED, status: 'loading' }], loading: true });
    emit({ sources: [{ ...FAILED, error: 'http', lastAttemptAt: '2026-12-25T06:29:00Z' }] });
    expect(byId('notice-spoken').firstChild).toBe(node);
    emit({ sources: [TYROL] });
    expect(spoken()).toBe('Das Laden klappt wieder.');
  });

  it('announces offline once and nothing about each source', () => {
    const { emit } = show({ sources: [TYROL] });
    const lost: SourceState = { ...STALE, error: 'offline' };
    emit({ sources: [TYROL], online: false });
    expect(spoken()).toBe('Du bist offline. Du siehst die zuletzt gespeicherten Daten.');
    emit({ sources: [lost], online: false });
    emit({ sources: [lost], loading: true });
    expect(spoken()).toContain('offline');
    emit({ sources: [TYROL] });
    expect(spoken()).toBe('Das Laden klappt wieder.');
  });

  it('waits while a window covers the page', () => {
    const { emit } = show({ sources: [TYROL] });
    click('sources');
    emit({ sources: [FAILED] });
    expect(spoken()).toBe('');
    // The words come with the end of the window, not with the next data.
    click('dialog-close');
    expect(spoken()).toContain('Tirol');
    for (const id of ['filters-open', 'help', 'about']) {
      const before = spoken();
      click(id);
      emit({ sources: [before.includes('Tirol') ? TYROL : FAILED] });
      expect(spoken()).toBe(before);
      click('dialog-close');
      expect(spoken()).not.toBe(before);
    }
  });

  it('gets the news of the time with the window for the comparison', () => {
    const { emit } = show({ sources: [TYROL] });
    for (const index of [0, 1]) {
      document.querySelectorAll<HTMLElement>('.card-open')[index]?.click();
      click('compare-toggle');
      click('detail-back');
      vi.advanceTimersByTime(20);
    }
    click('compare-open');
    expect(all('compare-dialog')).toHaveLength(1);
    emit({ sources: [FAILED] });
    expect(spoken()).toBe('');
    click('dialog-close');
    expect(spoken()).toContain('Tirol');
  });
});

describe('the buttons', () => {
  it('tries again and says when it is too early', async () => {
    const { client } = show({ sources: [FAILED] });
    const refresh = vi.spyOn(client, 'refresh');
    click('source-notice-retry');
    await vi.advanceTimersByTimeAsync(0);
    expect(refresh).toHaveBeenCalledOnce();
    expect(text('live-region')).toContain('Fertig');
    client.refreshResult = false;
    click('source-notice-retry');
    await vi.advanceTimersByTimeAsync(0);
    expect(text('live-region')).toBe(
      'Der letzte Versuch war gerade erst. In einer Minute geht es wieder.',
    );
  });

  it('opens the sources, where the technical words are', () => {
    show({ sources: [{ ...FAILED, error: 'http' }] });
    click('source-notice-details');
    expect(text('source-panel')).toContain('Server meldet einen Fehler');
  });
});

describe('the button of the sources', () => {
  const chip = (): (string | null | undefined)[] =>
    ['b', 'small'].map((tag) => byId('sources').querySelector(tag)?.textContent);
  const sign = (): number => byId('sources').querySelectorAll('b svg').length;

  it('changes its sign and its words after a failure', () => {
    const { emit } = show({ sources: [TYROL, WEATHER] });
    expect([sign(), byId('sources').classList.contains('has-failed')]).toEqual([0, false]);
    emit({ sources: [FAILED, WEATHER] });
    expect(chip()).toEqual(['1 Quelle gestört', '1/2 Quellen geladen']);
    expect([sign(), byId('sources').classList.contains('has-failed')]).toEqual([1, true]);
    // The end-to-end tests read the numbers here.
    expect(text('progress')).toBe('1/2 Quellen geladen');
    emit({ sources: [FAILED, NO_WEATHER] });
    expect(chip()[0]).toBe('2 Quellen gestört');
  });

  it('says offline instead of a number of sources', () => {
    show({ sources: [{ ...STALE, error: 'offline' }], online: false });
    expect(chip()).toEqual(['Offline', '0/1 Quelle geladen']);
    expect(sign()).toBe(1);
  });
});

describe('on paper', () => {
  it('names the missing data in the list and in the details, without buttons', () => {
    const { emit } = show({ sources: [FAILED] });
    expect(css).toMatch(/@media print \{.*?\.source-notice-actions, \.source-notice-next, /);
    document.querySelector<HTMLElement>('.card-open')?.click();
    expect(all('source-notice')).toHaveLength(0);
    const paper = (): (string | null)[] =>
      [...byId('detail').querySelectorAll(':scope > .print-only')].map((p) => p.textContent);
    expect(paper()).toEqual([
      'Lädt gerade nicht: Schneestationen in Tirol. Die Quelle ist nicht erreichbar. Diese Werte fehlen.',
    ]);
    emit({ sources: [TYROL] });
    expect(paper()).toEqual([]);
  });
});

describe('the pictures of the map', () => {
  /** What Leaflet reports while it loads pictures. */
  function report(...events: string[]): void {
    page?.app.map.map.eachLayer((layer) => {
      if (layer instanceof L.TileLayer) for (const event of events) layer.fire(event);
    });
  }
  const failed = Array<string>(3).fill('tileerror');
  const isShown = (): boolean => !byId('map-note').hidden;

  it('have one quiet message after several errors', () => {
    show({ sources: [TYROL] });
    report('loading', 'tileerror', 'tileerror', 'tileload', 'load');
    expect(isShown()).toBe(false);
    report('loading', ...failed);
    expect(isShown()).toBe(true);
    expect(text('map-note')).toBe('Die Kartenbilder laden gerade nicht.');
    // Some pictures come, but most do not.
    report('tileload', 'load');
    expect(isShown()).toBe(true);
    report('loading', 'tileload', 'load');
    expect(isShown()).toBe(false);
    expect([spoken(), text('live-region')]).toEqual(['', '']);
  });

  it('count over several small moves of the map while none loads', () => {
    show({ sources: [TYROL] });
    report('loading', 'tileerror', 'load', 'loading', 'tileerror', 'load');
    expect(isShown()).toBe(false);
    report('loading', 'tileerror', 'load');
    expect(isShown()).toBe(true);
  });

  it('lose the message with the first round that works', () => {
    show({ sources: [TYROL] });
    report('loading', ...failed, 'load');
    expect(isShown()).toBe(true);
    report('loading', 'tileload', 'tileload', 'load');
    expect(isShown()).toBe(false);
  });

  it('come back in every gap when they load again, with one new load', () => {
    show({ sources: [TYROL] });
    const redraw = vi.spyOn(L.TileLayer.prototype, 'redraw');
    const broken = new Set<Element>();
    const answered = new Set<Element>();
    const pictures = (): Element[] => [...document.querySelectorAll('img.leaflet-tile')];
    /** Answers every picture that still loads. */
    const answer = (type: 'load' | 'error'): void => {
      for (const picture of pictures().filter((entry) => !answered.has(entry))) {
        answered.add(picture);
        if (type === 'error') broken.add(picture);
        picture.dispatchEvent(new Event(type));
      }
    };
    const gaps = (): number => pictures().filter((picture) => broken.has(picture)).length;
    answer('error');
    expect(gaps()).toBeGreaterThan(3);
    expect(isShown()).toBe(true);
    page?.app.map.map.panBy([256, 0], { animate: false });
    expect(pictures().some((picture) => !answered.has(picture))).toBe(true);
    answer('load');
    expect(redraw).toHaveBeenCalledOnce();
    answer('load');
    expect([gaps(), isShown()]).toEqual([0, false]);
    expect(redraw).toHaveBeenCalledOnce();
  });

  it('do not load again and again while most of them fail', () => {
    show({ sources: [TYROL] });
    const redraw = vi.spyOn(L.TileLayer.prototype, 'redraw');
    report('loading', ...failed, 'load');
    report('loading', 'tileload', 'load');
    expect(redraw).toHaveBeenCalledOnce();
    report(...failed, 'tileload', 'load');
    expect(isShown()).toBe(true);
    expect(redraw).toHaveBeenCalledOnce();
  });

  it('leave the word to the offline message and load again after it', async () => {
    const redraw = vi.spyOn(L.TileLayer.prototype, 'redraw');
    const { emit } = show({ sources: [TYROL] });
    emit({ sources: [TYROL], online: false });
    emit({ sources: [TYROL] });
    expect(redraw).not.toHaveBeenCalled();
    emit({ sources: [TYROL], online: false });
    report('loading', ...failed, 'load');
    expect(isShown()).toBe(false);
    emit({ sources: [TYROL] });
    expect(redraw).toHaveBeenCalledOnce();
    expect(isShown()).toBe(true);
    click('refresh');
    await vi.advanceTimersByTimeAsync(0);
    expect(redraw).toHaveBeenCalledTimes(2);
    report('tileload', 'load');
    expect(isShown()).toBe(false);
    // The button has already loaded all of them again.
    expect(redraw).toHaveBeenCalledTimes(2);
  });
});
