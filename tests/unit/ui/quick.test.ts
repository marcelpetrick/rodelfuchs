// SPDX-License-Identifier: GPL-3.0-or-later
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Destination } from '../../../src/contract/types';
import { buildTrips, loadRegistry } from '../../../src/domain';
import { all, byId, click, media, polyfill, start, type Harness } from './setup';

let page: Harness | null = null;
const run = (registry: Destination[] = loadRegistry()): Harness =>
  (page = start({ loadRegistry: () => registry, buildTrips }));
const names = (): string[] => all('card').map((card) => card.dataset['id'] ?? '');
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
    expect(byId('recommendations').querySelectorAll('a')).toHaveLength(3);
    expect(byId('detail').textContent).toContain('Ein Tipp ist keine Zusage');
    expect(byId('website').textContent).toContain('Seite mit dem Tipp');
    expect(byId<HTMLAnchorElement>('ratings').href).toContain(
      'google.com/maps/search/?api=1&query=',
    );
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
