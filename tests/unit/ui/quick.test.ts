// SPDX-License-Identifier: GPL-3.0-or-later
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Destination } from '../../../src/contract/types';
import { buildTrips, loadPlaces, loadRegistry } from '../../../src/domain';
import { all, byId, click, media, polyfill, start, type Harness } from './setup';

let page: Harness | null = null;
const run = (registry: Destination[] = loadRegistry()): Harness =>
  (page = start({ loadRegistry: () => registry, buildTrips }));
/** The list draws its cards in steps. This asks for all of them. */
const names = (): string[] => {
  while (all('list-more').length > 0) click('list-more');
  return all('card').map((card) => card.dataset['id'] ?? '');
};
const count = (id: string): number =>
  Number(byId(`quick-${id}`).querySelector('.count')?.textContent);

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
});

describe('quick filters', () => {
  it('shows free local tips with one tap each, and clears the choice', () => {
    run();
    const everything = names().length;
    expect(count('local-tip') + count('official')).toBe(everything);
    click('quick-local-tip');
    expect(byId('quick-local-tip').getAttribute('aria-pressed')).toBe('true');
    expect(names()).toHaveLength(count('local-tip'));
    expect(names()).toContain('ostpark');
    expect(names()).not.toContain('wallberg');
    expect(byId('list-hidden').textContent).toContain(String(count('official')));
    expect(location.hash).toContain('category=local-tip');
    click('quick-official');
    expect(byId('quick-local-tip').getAttribute('aria-pressed')).toBe('false');
    expect(names()).toHaveLength(count('official'));
    click('quick-official');
    click('quick-smallChildren');
    expect(names()).toHaveLength(count('smallChildren'));
    click('quick-clear');
    expect(names()).toHaveLength(everything);
    expect(all('quick-clear')).toHaveLength(0);
    expect(all('list-hidden')).toHaveLength(0);
  });

  it('keeps places with an unknown price in the list and says so', () => {
    run();
    click('quick-free');
    expect(names()).toContain('ostpark');
    const card = all('card').find((entry) => entry.dataset['id'] === 'riemer-park');
    expect(card?.textContent).toContain('Preis unbekannt');
    expect(names()).not.toContain('alpspitz-nesselwang');
    click('quick-paid');
    expect(names()).not.toContain('ostpark');
  });

  it('says when no place fits', () => {
    const [first] = loadRegistry();
    if (!first) throw new Error('empty registry');
    run([{ ...first, recommendations: [] }]);
    click('quick-recommended');
    expect(names()).toEqual([]);
    expect(byId('panel').textContent).toContain('Kein Ort passt zu dieser Auswahl');
  });

  it('shows who recommends a place and links to ratings', () => {
    run();
    click('quick-local-tip');
    document.querySelector<HTMLElement>('[data-focus="card-ostpark"]')?.click();
    const ostpark = loadRegistry().find(({ id }) => id === 'ostpark');
    expect(byId('recommendations').querySelectorAll('a')).toHaveLength(
      ostpark?.recommendations.length ?? 0,
    );
    expect(byId('detail').textContent).toContain('Ein Tipp ist keine Zusage');
    expect(byId('website').textContent).toContain('Seite mit dem Tipp');
    expect(byId<HTMLAnchorElement>('ratings').href).toContain(
      'google.com/maps/search/?api=1&query=',
    );
  });

  it('marks runs from OpenStreetMap as not checked and names the source', () => {
    run(loadPlaces());
    click('quick-mapped');
    expect(names()).toHaveLength(count('mapped'));
    expect(location.hash).toContain('category=mapped');
    const [card] = all('card');
    expect(card?.textContent).toContain('Nicht geprüft');
    card?.querySelector<HTMLElement>('button.card-open')?.click();
    expect(byId('detail').textContent).toContain('von uns nicht geprüft');
    expect(byId('website').textContent).toContain('Seite zur Bahn');
    const credit = byId('mapped-credit').querySelector('a');
    expect(credit?.textContent).toContain('© OpenStreetMap contributors (ODbL)');
    expect(credit?.href).toContain('https://www.openstreetmap.org/');
  });

  it('asks for the weather of a mapped run only when somebody looks at it', () => {
    const { app, client } = run(loadPlaces());
    const shows = vi.spyOn(app.map, 'shows').mockReturnValue(true);
    expect(client.started).toHaveLength(loadRegistry().length);
    const move = (): void => void app.map.map.fire('moveend');
    move();
    expect(client.weatherFor).toEqual([]);
    const mapped = loadPlaces().filter(({ category }) => category === 'mapped');
    const [near, open] = mapped.map(({ id }) => id);
    shows.mockImplementation(({ lat, lon }) => {
      const at = mapped[0]?.location;
      return lat === at?.lat && lon === at.lon;
    });
    move();
    move();
    expect(client.weatherFor).toEqual([near]);
    shows.mockReturnValue(true);
    names();
    document.querySelector<HTMLElement>(`[data-focus="card-${open}"]`)?.click();
    expect(client.weatherFor).toEqual([near, open]);
  });

  it('offers the same filters in the dialog', () => {
    run();
    click('filters-open');
    const pick = (group: string, value: string): void =>
      byId(`filter-${group}`).querySelector<HTMLInputElement>(`[value="${value}"]`)?.click();
    pick('cost', 'free');
    pick('category', 'local-tip');
    click('filter-recommended');
    for (const id of ['free', 'local-tip', 'recommended']) {
      expect(byId(`quick-${id}`).getAttribute('aria-pressed')).toBe('true');
    }
    expect(names()).toContain('westpark');
    expect(names()).not.toContain('perlacher-mugl');
  });
});
