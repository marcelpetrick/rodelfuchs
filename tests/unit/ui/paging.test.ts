// SPDX-License-Identifier: GPL-3.0-or-later
// The list draws its cards in steps, because laying out hundreds of cards is slow on a phone.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Place, Trip } from '../../../src/contract/types';
import { destination, FixtureClient, trip } from '../../fixtures/ui/fixture';
import { all, byId, click, media, polyfill, small, start, type Harness } from './setup';

const HOME: Place = destination().location;
let page: Harness | null = null;
const show = (count: number, at: Record<string, Place> = {}): Trip[] => {
  const trips = Array.from({ length: count }, (_, index) =>
    trip({
      destination: destination({
        id: `p${index}`,
        name: `Ort ${index}`,
        location: at[`p${index}`] ?? HOME,
      }),
    }),
  );
  page = start(
    {
      loadRegistry: () => trips.map((entry) => entry.destination),
      buildTrips: () => [...trips],
      sortTrips: (all) => [...all],
    },
    new FixtureClient(small()),
  );
  return trips;
};
const focusedKey = (): string | undefined =>
  (document.activeElement as HTMLElement | null)?.dataset['focus'];
const more = (): HTMLElement | null => document.querySelector('[data-testid="list-more"]');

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
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('a long list', () => {
  it('draws 30 cards and adds the others on request', () => {
    show(70);
    expect(all('card')).toHaveLength(30);
    expect(more()?.textContent).toBe('Mehr Orte zeigen (noch 40)');
    click('list-more');
    expect(all('card')).toHaveLength(60);
    // The keyboard goes on at the first new card.
    expect((document.activeElement as HTMLElement).dataset['focus']).toBe('card-p30');
    expect(more()?.textContent).toContain('noch 10');
    click('list-more');
    expect(all('card')).toHaveLength(70);
    expect(more()).toBeNull();
  });

  it('keeps its length when it is drawn again', () => {
    show(70);
    click('list-more');
    click('only-favourites');
    click('only-favourites');
    expect(all('card')).toHaveLength(60);
  });

  it('needs no button when all cards fit', () => {
    show(30);
    expect(all('card')).toHaveLength(30);
    expect(more()).toBeNull();
  });

  it('puts every card on paper, and the time of the data', () => {
    show(70);
    window.dispatchEvent(new Event('beforeprint'));
    expect(all('card')).toHaveLength(70);
    expect(document.querySelector('.print-only')?.textContent).toMatch(
      /Zuletzt geladen|Noch keine/,
    );
    window.dispatchEvent(new Event('afterprint'));
    expect(all('card')).toHaveLength(30);
  });

  it('goes back to a card that new data has moved behind the drawn ones', async () => {
    const trips = show(70);
    document.querySelector<HTMLElement>('[data-focus="card-p5"]')?.click();
    expect(byId('detail')).toBeTruthy();
    trips.push(...trips.splice(5, 1));
    page?.emit({});
    click('detail-back');
    await vi.advanceTimersByTimeAsync(50);
    expect(focusedKey()).toBe('card-p5');
    expect(all('card')).toHaveLength(70);
  });

  it('stays short after a place behind the drawn cards was opened from the map', async () => {
    show(70, { p60: { lat: 46.9, lon: 11, elevationM: 1200 } });
    page?.app.map.map.setView([46.9, 11], 12, { animate: false });
    document
      .querySelector('.leaflet-marker-icon.place')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(byId('detail').textContent).toContain('Ort 60');
    click('detail-back');
    await vi.advanceTimersByTimeAsync(50);
    expect(all('card')).toHaveLength(30);
    expect(document.activeElement?.id).toBe('list-title');
  });

  it('forgets the card of the place before when a pasted link opens another one', async () => {
    show(70);
    click('list-more');
    document.querySelector<HTMLElement>('[data-focus="card-p40"]')?.click();
    location.hash = '#map=9/47.2000/11.2000&place=p3';
    await vi.advanceTimersByTimeAsync(50);
    expect(byId('detail').textContent).toContain('Ort 3');
    click('detail-back');
    await vi.advanceTimersByTimeAsync(50);
    expect(focusedKey()).not.toBe('card-p40');
  });

  it('keeps the focus on a card that new data moves behind the drawn ones', () => {
    const trips = show(70);
    document.querySelector<HTMLElement>('[data-focus="card-p5"]')?.focus();
    trips.push(...trips.splice(5, 1));
    page?.emit({});
    expect(focusedKey()).toBe('card-p5');
    expect(all('card')).toHaveLength(70);
  });

  it('keeps the button while it has the focus, also when the last cards wait (REQ-055)', () => {
    let near = (): void => undefined;
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(told: (entries: { isIntersecting: boolean }[]) => void) {
          near = () => told([{ isIntersecting: true }]);
        }
        observe = vi.fn();
        unobserve = vi.fn();
        disconnect = vi.fn();
      },
    );
    show(50);
    more()?.focus();
    near();
    expect(all('card')).toHaveLength(30);
    expect(focusedKey()).toBe('list-more');
    more()?.blur();
    near();
    expect(more()).toBeNull();
    expect(all('card')).toHaveLength(50);
  });

  it('adds cards when the end of the list comes near', () => {
    let near: (seen: boolean) => void = vi.fn();
    const observe = vi.fn();
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(told: (entries: { isIntersecting: boolean }[]) => void) {
          near = (isIntersecting) => told([{ isIntersecting }]);
        }
        observe = observe;
        unobserve = vi.fn();
        disconnect = vi.fn();
      },
    );
    show(70);
    const before = observe.mock.calls.length;
    near(false);
    expect(all('card')).toHaveLength(30);
    near(true);
    expect(all('card')).toHaveLength(60);
    // Still in view? The browser must answer again.
    expect(observe).toHaveBeenCalledTimes(before + 1);
    near(true);
    expect(all('card')).toHaveLength(70);
    expect(observe).toHaveBeenCalledTimes(before + 1);
    expect(byId('list')).toBeTruthy();
  });
});
