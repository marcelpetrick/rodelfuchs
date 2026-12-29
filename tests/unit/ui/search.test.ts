// SPDX-License-Identifier: GPL-3.0-or-later
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Trip } from '../../../src/contract/types';
import { buildTrips as realTrips, loadRegistry } from '../../../src/domain';
import { SETTINGS_KEY } from '../../../src/ui/settings';
import { destination, FixtureClient, trip } from '../../fixtures/ui/fixture';
import { all, byId, click, media, polyfill, small, start, type Harness } from './setup';

const WIDE = '(min-width: 56.25em)';
const PAUSE = 200;
let page: Harness;
const run = (...args: Parameters<typeof start>): Harness => (page = start(...args));
const field = (): HTMLInputElement => byId<HTMLInputElement>('search');
const wait = (ms: number): void => void vi.advanceTimersByTime(ms);
/** What the browser does for each letter. */
const enter = (text: string): void => {
  field().focus();
  field().value = text;
  field().dispatchEvent(new Event('input', { bubbles: true }));
};
const search = (text: string): void => {
  enter(text);
  wait(PAUSE);
};
const key = (name: string, init: KeyboardEventInit = {}): KeyboardEvent => {
  const event = new KeyboardEvent('keydown', {
    key: name,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  field().dispatchEvent(event);
  return event;
};
const names = (): (string | null | undefined)[] =>
  all('card').map((card) => card.querySelector('.card-open')?.textContent);
const status = (): string | null => byId('search-status').textContent;
const list = (): string | null => byId('list').textContent;
/** The places that the map gets with each drawing. */
const watchMap = (): (() => string[]) => {
  const update = vi.spyOn(page.app.map, 'update');
  return () => (update.mock.lastCall?.[0].trips ?? []).map((entry) => entry.destination.name);
};
/** Many places with the names "Ort 0", "Ort 1" and so on. */
const many = (count: number): void => {
  const trips: Trip[] = Array.from({ length: count }, (_, i) =>
    trip({ destination: destination({ id: `p${i}`, name: `Ort ${i}` }) }),
  );
  run({
    loadRegistry: () => trips.map((entry) => entry.destination),
    buildTrips: () => [...trips],
    sortTrips: (entries) => [...entries],
  });
};

beforeEach(() => {
  vi.useFakeTimers();
  polyfill();
  media.clear();
  media.set(WIDE, true);
  localStorage.clear();
  history.replaceState(null, '', '/');
});
afterEach(() => {
  page.app.dispose();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('REQ-013: the search', () => {
  it('narrows the list and the map after a short pause, and an empty field shows all', () => {
    run();
    const onMap = watchMap();
    const before = byId('panel').cloneNode(true);
    enter('oberjoch');
    wait(PAUSE - 1);
    expect(names()).toHaveLength(5);
    wait(1);
    expect(names()).toEqual(['Oberjochmuster']);
    expect(onMap()).toEqual(['Oberjochmuster']);
    // The region counts as well, and it takes the accents as people type them.
    search('allgau');
    expect(names()).toEqual(['Oberjochmuster']);
    enter('');
    wait(PAUSE);
    expect(onMap()).toHaveLength(5);
    expect(byId('panel').isEqualNode(before)).toBe(true);
  });

  it('draws once for several letters', () => {
    run();
    const update = vi.spyOn(page.app.map, 'update');
    for (const text of ['m', 'mu', 'mus']) {
      enter(text);
      wait(100);
    }
    expect(update).not.toHaveBeenCalled();
    wait(100);
    expect(update).toHaveBeenCalledTimes(1);
  });

  it('has a name for a screen reader, in the language of the page', () => {
    run();
    expect(field().type).toBe('search');
    expect(field().labels?.[0]?.textContent).toBe('Ort suchen');
    const before = field();
    search('oberjoch');
    click('lang-switch');
    click('lang-en');
    expect(field()).toBe(before);
    expect(field().labels?.[0]?.textContent).toBe('Find a place');
    expect(field().placeholder).toBe('Find a place');
    expect(byId('search-clear').textContent).toBe('Clear search');
    expect(field().value).toBe('oberjoch');
    expect(names()).toEqual(['Oberjochmuster']);
  });

  it('is not disturbed by new data: same field, cursor, letters and input method', () => {
    run();
    const before = field();
    before.focus();
    before.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    enter('oberj');
    before.setSelectionRange(4, 4);
    const again = vi.spyOn(before, 'focus');
    const removed = vi.fn();
    const observer = new MutationObserver((changes) => {
      for (const { removedNodes } of changes)
        for (const node of removedNodes) if (node.contains(before)) removed();
    });
    observer.observe(byId('panel'), { childList: true, subtree: true });
    page.emit({ loading: true });
    page.emit({ loading: false });
    wait(PAUSE);
    for (const change of observer.takeRecords())
      for (const node of change.removedNodes) if (node.contains(before)) removed();
    observer.disconnect();
    expect(removed).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(before);
    expect(again).not.toHaveBeenCalled();
    expect([before.value, before.selectionStart]).toEqual(['oberj', 4]);
    // Some browsers send the last letters only with the end of the composition.
    before.value = 'oberjoch';
    before.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
    wait(PAUSE);
    expect(names()).toEqual(['Oberjochmuster']);
  });

  it('gives the focus back to other controls of the list, as before', () => {
    run();
    const star = (): HTMLElement | null => document.querySelector('[data-focus="star-place-1"]');
    const old = star();
    old?.focus();
    page.emit({ loading: true });
    expect(star()).not.toBe(old);
    expect(document.activeElement).toBe(star());
  });

  it('announces the number once after the pause, not with new data', () => {
    run();
    enter('muster');
    expect(status()).toBe('');
    wait(PAUSE);
    expect(status()).toBe('5 Orte gefunden · 1 Ort ausgeblendet');
    expect(byId('search-status').getAttribute('role')).toBe('status');
    const changes = vi.fn();
    const observer = new MutationObserver(changes);
    observer.observe(byId('search-status'), { childList: true, characterData: true });
    page.emit({ loading: true });
    expect(observer.takeRecords()).toEqual([]);
    // The same number again is a new answer, so the field is empty in between.
    enter('musterh');
    expect(status()).toBe('');
    wait(PAUSE);
    expect(status()).toBe('1 Ort gefunden');
    search('');
    expect(status()).toBe('');
    observer.disconnect();
  });

  it('is cleared by the button and by Escape, and the focus stays', () => {
    run();
    expect(byId('search-clear').hidden).toBe(true);
    search('oberjoch');
    expect(byId('search-clear').hidden).toBe(false);
    click('search-clear');
    expect([field().value, names().length]).toEqual(['', 5]);
    expect(document.activeElement).toBe(field());
    expect(byId('search-clear').hidden).toBe(true);
    search('oberjoch');
    expect(key('a').defaultPrevented).toBe(false);
    // This Escape belongs to the input method.
    expect(key('Escape', { isComposing: true }).defaultPrevented).toBe(false);
    expect(field().value).toBe('oberjoch');
    expect(key('Escape').defaultPrevented).toBe(true);
    expect([field().value, names().length]).toEqual(['', 5]);
    expect(key('Escape').defaultPrevented).toBe(false);
  });

  it('stays on the device: not stored, not in the address, gone with a reload', () => {
    run();
    search('oberjoch');
    click('only-favourites');
    click('only-favourites');
    expect(localStorage.getItem(SETTINGS_KEY)).not.toBeNull();
    expect(JSON.stringify([localStorage, history.state])).not.toContain('oberjoch');
    expect(location.href).not.toContain('oberjoch');
    page.app.dispose();
    run();
    expect([field().value, names().length]).toEqual(['', 5]);
  });
});

describe('REQ-092: other names and missing places', () => {
  const south = (id: string, name: string, region: string): Trip =>
    trip({
      destination: destination({ id, name, region, country: 'IT' }),
      reasons: ['snow-not-confirmed'],
    });
  const show = (...trips: Trip[]): void => {
    run({
      loadRegistry: () => trips.map((entry) => entry.destination),
      buildTrips: () => trips,
      sortTrips: (entries) => [...entries],
    });
  };
  const notes = (): (string | null)[] => all('other-name').map((note) => note.textContent);

  it('finds a place by its Italian name and says why, in the suggestion and on the card', () => {
    show(south('a', 'Rosskopf (Sterzing)', 'Südtirol'), south('b', 'Rodelbahn', 'Ahrntal'));
    const onMap = watchMap();
    expect(notes()).toEqual([]);
    search('Vipiteno');
    expect(names()).toEqual(['Rosskopf (Sterzing)']);
    expect(onMap()).toEqual(['Rosskopf (Sterzing)']);
    expect(status()).toBe('1 Ort gefunden');
    expect(notes()).toEqual(['Sterzing heißt auch Vipiteno', 'Sterzing heißt auch Vipiteno']);
    expect(byId('answer').contains(all('other-name')[0] as Node)).toBe(true);
    expect(byId('card').contains(all('other-name')[1] as Node)).toBe(true);
    // The word is visible on the card, so there is nothing to explain.
    search('sterzing');
    expect([names().length, notes()]).toEqual([1, []]);
    search('valle aurina');
    expect(names()).toEqual(['Rodelbahn']);
    expect(localStorage.getItem(SETTINGS_KEY) ?? '').not.toContain('aurina');
    expect(location.href).not.toContain('aurina');
  });

  it('offers the form for a missing place, without the typed word', () => {
    run();
    expect(all('search-missing')).toHaveLength(0);
    search('Xyzdorf');
    const link = byId<HTMLAnchorElement>('search-missing');
    expect(link.textContent).toContain('Fehlenden Ort melden');
    expect(link.href).not.toMatch(/xyz/i);
    expect([link.target, link.rel]).toEqual(['_blank', 'noopener']);
    click('about');
    // One form, two links to it.
    expect(link.href).toBe(
      document.querySelector<HTMLAnchorElement>('[data-testid="about-missing"]')?.href,
    );
    click('dialog-close');
    search('oberjoch');
    expect(all('search-missing')).toHaveLength(0);
  });

  it('does not offer the form while places may still come, or when a filter hides the place', () => {
    run({ loadRegistry, buildTrips: realTrips });
    page.emit({ loading: true });
    search('xyz');
    expect(all('search-missing')).toHaveLength(0);
    page.emit({ loading: false });
    expect(all('search-missing')).toHaveLength(1);
    click('quick-official');
    search('luitpold');
    expect(names()).toEqual([]);
    expect(all('search-missing')).toHaveLength(0);
  });

  it('does not offer it when no place is loaded at all, or without a search', () => {
    show();
    search('xyz');
    expect(all('search-missing')).toHaveLength(0);
    page.app.dispose();
    run();
    click('only-favourites');
    expect(names()).toEqual([]);
    expect(all('search-missing')).toHaveLength(0);
  });
});

describe('REQ-013: the search and the rest of the page', () => {
  it('says how many places the filters hide', () => {
    run({ loadRegistry, buildTrips: realTrips });
    click('quick-official');
    const others = byId('list-hidden').textContent;
    search('luitpold');
    expect(names()).toEqual([]);
    expect(byId('list-hidden').textContent).toBe('1 Ort ausgeblendet');
    expect(list()).toContain('Nimm einen Filter weg');
    expect(status()).toBe('0 Orte gefunden · 1 Ort ausgeblendet');
    click('list-reset');
    expect(names()).toEqual(['Luitpoldhügel (München)']);
    // The old number would be wrong now.
    expect(status()).toBe('');
    click('quick-official');
    click('search-clear');
    expect(byId('list-hidden').textContent).toBe(others);
  });

  it('says it also for "favourites only"', () => {
    run();
    document.querySelector<HTMLElement>('[data-focus="star-place-1"]')?.click();
    click('only-favourites');
    expect(all('list-hidden')).toHaveLength(0);
    search('oberjoch');
    expect(byId('list-hidden').textContent).toBe('1 Ort ausgeblendet');
    expect(list()).toContain('Nimm einen Filter weg');
  });

  it.each(['Валльберг', 'xyz 🛷', '<b>xyz</b>'])('finds nothing for %s and says so', (text) => {
    run();
    search(` ${text} `);
    expect(names()).toEqual([]);
    expect(list()).toContain(`Kein Ort gefunden für „${text}“.`);
    expect(list()).not.toContain('Filter weg');
    expect(all('list-hidden')).toHaveLength(0);
    expect(status()).toBe('0 Orte gefunden');
  });

  it('says that more places may come while the sources still load', () => {
    run();
    page.emit({ loading: true });
    search('xyz');
    expect(list()).toContain('„xyz“. Der Fuchs sucht');
    page.emit({ loading: false, liveDestinations: [destination({ id: 'l', name: 'Xyzalm' })] });
    expect(names()).toEqual(['Xyzalm']);
  });

  it('shows every place for signs without a letter', () => {
    run();
    search('🛷');
    expect(names()).toHaveLength(5);
    expect(status()).toBe('');
    expect(byId('search-clear').hidden).toBe(false);
  });

  it('keeps an open place that it hides, and the way back', () => {
    run();
    const onMap = watchMap();
    enter('oberjoch');
    document.querySelector<HTMLElement>('[data-focus="card-place-1"]')?.click();
    wait(PAUSE);
    expect(byId('detail').textContent).toContain('Muster-Alm');
    expect(onMap()).toEqual(['Muster-Alm', 'Oberjochmuster']);
    click('detail-back');
    wait(20);
    expect(names()).toEqual(['Oberjochmuster']);
    expect(field().value).toBe('oberjoch');
    expect(onMap()).toEqual(['Oberjochmuster']);
  });

  it('keeps the comparison', () => {
    run();
    document.querySelector<HTMLElement>('[data-focus="card-place-1"]')?.click();
    click('compare-toggle');
    click('detail-back');
    wait(20);
    search('oberjoch');
    document.querySelector<HTMLElement>('.card-open')?.click();
    click('compare-toggle');
    click('compare-open');
    expect(byId('compare-dialog').textContent).toContain('Muster-Alm');
    expect(byId('compare-dialog').textContent).toContain('Oberjochmuster');
  });

  it('ends with a link that somebody pastes, which brings a list of its own', () => {
    run();
    search('oberjoch');
    enter('xyz');
    location.hash = '#map=9/47.2000/11.2000&sort=distance';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    wait(PAUSE);
    expect([field().value, names().length, status()]).toEqual(['', 5, '']);
  });

  it('starts with the first cards, and "show more" is as before when it ends', () => {
    many(70);
    click('list-more');
    expect(names()).toHaveLength(60);
    search('ort');
    expect(names()).toHaveLength(30);
    click('list-more');
    expect(names()).toHaveLength(60);
    search('ort 6');
    // 6 and 60 to 69
    expect(names()).toHaveLength(11);
    click('search-clear');
    expect(names()).toHaveLength(60);
  });

  it('names itself on paper, where the field is not', () => {
    many(70);
    const paper = (): (string | null)[] =>
      [...document.querySelectorAll('.print-only')].map((line) => line.textContent);
    expect(paper()).toHaveLength(1);
    search('ort');
    window.dispatchEvent(new Event('beforeprint'));
    expect(names()).toHaveLength(70);
    expect(paper()).toContain('Suche: ort');
    window.dispatchEvent(new Event('afterprint'));
    expect(names()).toHaveLength(30);
  });

  it('gives the list the whole phone, where the keyboard needs half of it', () => {
    run();
    field().focus();
    expect(byId('panel').dataset['sheet']).toBe('half');
    field().blur();
    media.set(WIDE, false);
    field().focus();
    expect(byId('panel').dataset['sheet']).toBe('full');
  });

  it('does not take a card away from under a finger', () => {
    run();
    enter('oberjoch');
    const real = document.querySelector.bind(document);
    const pressed = vi
      .spyOn(document, 'querySelector')
      .mockImplementation((query: string) => (query.includes(':active') ? field() : real(query)));
    wait(PAUSE);
    expect(names()).toHaveLength(5);
    pressed.mockRestore();
    wait(100);
    expect(names()).toHaveLength(1);
  });

  it('gets the focus back from a window', () => {
    run();
    field().focus();
    click('help');
    byId('dialog-close').focus();
    click('dialog-close');
    expect(document.activeElement).toBe(field());
  });

  it('draws nothing after the end of the page', () => {
    run({}, new FixtureClient(small()));
    enter('oberjoch');
    const update = vi.spyOn(page.app.map, 'update');
    page.app.dispose();
    wait(1000);
    expect(update).not.toHaveBeenCalled();
    run();
  });
});
