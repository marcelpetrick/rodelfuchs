// SPDX-License-Identifier: GPL-3.0-or-later
// "Favourites only" chooses the places of the map by the same rule as those of the list (REQ-014).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTranslator, loadLanguage } from '../../../src/i18n';
import { LANGS } from '../../../src/i18n/languages';
import { SETTINGS_KEY } from '../../../src/ui/settings';
import { all, byId, choose, click, media, polyfill, start, type Harness } from './setup';

const ALM = 'Muster-Alm';
const OBERJOCH = 'Oberjochmuster';
let page: Harness | null = null;
let update: ReturnType<typeof watch>;
const watch = (app: Harness['app']) => vi.spyOn(app.map, 'update');
const run = (): void => {
  page?.app.dispose();
  page = start();
  update = watch(page.app);
};
/** The places that the map got with its last drawing. */
const onMap = (): string[] =>
  (update.mock.lastCall?.[0].trips ?? []).map(({ destination }) => destination.name);
const names = (): (string | null | undefined)[] =>
  all('card').map((card) => card.querySelector('.card-open')?.textContent);
const press = (focus: string): void =>
  document.querySelector<HTMLElement>(`[data-focus="${focus}"]`)?.click();
const store = (settings: object): void =>
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
const search = (text: string): void => {
  choose('search', text, 'input');
  vi.advanceTimersByTime(300);
};
/** The browser goes back in its own time. */
const closePlace = (): void => {
  click('detail-back');
  vi.advanceTimersByTime(20);
};

beforeEach(() => {
  vi.useFakeTimers();
  polyfill();
  media.clear();
  media.set('(min-width: 56.25em)', true);
  media.set('(prefers-reduced-motion: reduce)', true);
  localStorage.clear();
  history.replaceState(null, '', '/');
});
afterEach(() => {
  page?.app.dispose();
  page = null;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('REQ-014: the map with "favourites only"', () => {
  it('shows the places of the list, all of them again without it, and every station', () => {
    run();
    press('star-place-1');
    const before = update.mock.lastCall?.[0];
    expect(onMap()).toHaveLength(5);
    click('only-favourites');
    expect(onMap()).toEqual([ALM]);
    expect(names()).toEqual([ALM]);
    expect(update.mock.lastCall?.[0].stations).toEqual(before?.stations);
    expect(update.mock.lastCall?.[0].layers).toEqual(before?.layers);
    click('only-favourites');
    expect(onMap()).toHaveLength(5);
  });

  it('follows a star that somebody takes away in the list', () => {
    store({ onlyFavourites: true, favourites: ['place-1', 'place-5'] });
    run();
    page?.emit({ loading: true });
    expect(onMap()).toEqual([ALM, OBERJOCH]);
    press('star-place-1');
    expect(onMap()).toEqual([OBERJOCH]);
    expect(names()).toEqual([OBERJOCH]);
  });

  it('keeps an open place without a star until it closes', () => {
    store({ onlyFavourites: true, favourites: ['place-1', 'place-5'] });
    run();
    press('card-place-1');
    document.querySelector<HTMLElement>('.star')?.click();
    expect(all('detail')).toHaveLength(1);
    expect(onMap()).toEqual([ALM, OBERJOCH]);
    // Somebody changes the mind: the star comes back.
    document.querySelector<HTMLElement>('.star')?.click();
    document.querySelector<HTMLElement>('.star')?.click();
    closePlace();
    expect(onMap()).toEqual([OBERJOCH]);
    // Its card is gone as well, so the title gets the focus.
    expect(document.activeElement?.id).toBe('list-title');
  });

  it('keeps the choice and an open place through a reload', () => {
    run();
    press('card-place-1');
    store({ onlyFavourites: true, favourites: ['place-5'] });
    run();
    page?.emit({ loading: true });
    expect(byId('detail').textContent).toContain(ALM);
    expect(onMap()).toEqual([ALM, OBERJOCH]);
    closePlace();
    expect(onMap()).toEqual([OBERJOCH]);
  });

  it('shows every place of a link, and the own choice again after "back"', () => {
    store({ onlyFavourites: true, favourites: ['place-5'] });
    run();
    const own = { hash: location.hash, state: history.state as unknown };
    history.replaceState(null, '', '#map=8/47.5/11.5');
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    expect(onMap()).toHaveLength(5);
    history.replaceState(own.state, '', own.hash);
    window.dispatchEvent(new PopStateEvent('popstate', { state: own.state }));
    expect(onMap()).toEqual([OBERJOCH]);
  });

  it('works together with the search, and "reset" brings the places back', () => {
    store({ onlyFavourites: true, favourites: ['place-1'] });
    run();
    search('oberjoch');
    expect(onMap()).toEqual([]);
    expect(byId('list-hidden').textContent).toBe('1 Ort ausgeblendet');
    click('list-reset');
    expect(onMap()).toEqual([OBERJOCH]);
  });
});

describe('REQ-014: a map without any place', () => {
  const said = (): string | null => byId('live-region').textContent;

  it('is explained by "show all places", which leaves the map where it is', () => {
    run();
    const drawn = (): number =>
      document.querySelectorAll('.leaflet-marker-icon:is(.place, .cluster-destination)').length;
    expect(drawn()).toBeGreaterThan(0);
    click('only-favourites');
    expect([onMap(), drawn()]).toEqual([[], 0]);
    const before = page?.app.map.view();
    click('fit');
    expect(said()).toContain('noch keine Favoriten');
    expect(byId('list').textContent).toContain(said());
    expect(page?.app.map.view()).toEqual(before);
    click('only-favourites');
    expect(drawn()).toBeGreaterThan(0);
    search('xyz');
    click('fit');
    expect(said()).toBe('Kein Ort gefunden für „xyz“.');
  });

  it('needs no words while a favourite is there: the map goes to it', () => {
    store({ onlyFavourites: true, favourites: ['place-5'] });
    run();
    click('fit');
    expect(said()).toBe('');
    expect(page?.app.map.view().lat).toBeCloseTo(47.51, 1);
    expect(page?.app.map.view().lon).toBeCloseTo(10.42, 0);
  });

  it('names the switch that brings the stars back, in every language', async () => {
    await Promise.all(LANGS.map(loadLanguage));
    for (const lang of LANGS) {
      const tr = createTranslator(lang);
      expect(tr.t('list.noFavourites'), lang).toContain(tr.t('list.favourites'));
    }
  });
});
