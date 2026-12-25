// SPDX-License-Identifier: GPL-3.0-or-later
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SETTINGS_KEY } from '../../../src/ui/settings';
import { buildTrips, FixtureClient } from '../../fixtures/ui/fixture';
import { all, byId, choose, click, media, polyfill, start, type Harness } from './setup';

let page: Harness | null = null;
const run = (...args: Parameters<typeof start>): Harness => (page = start(...args));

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

/** Six invented places. One is too far away, so the filter leaves it out. */
const SHOWN = 5;
const bodyText = (): string => document.querySelector('.panel-body')?.textContent ?? '';
const openCard = (index: number): void =>
  document.querySelectorAll<HTMLElement>('.card-open')[index]?.click();

describe('page', () => {
  it('shows places that pass apart from places to check, with the reasons', () => {
    const { client } = run();
    expect(client.started).toHaveLength(6);
    expect(byId('group-pass').textContent).toContain('Musterhang Sonnenbichl');
    expect(byId('group-pass').textContent).toContain('42 cm');
    expect(byId('group-check').textContent).toContain('Vor der Abfahrt prüfen');
    expect(byId('group-check').textContent).toContain('Schnee nur geschätzt');
    expect(byId('progress').textContent).toBe('2/5 Quellen geladen');
  });

  it('says plainly when no place passes and offers the filters', () => {
    run();
    click('filters-open');
    choose('filter-snow', '80', 'input');
    expect(byId('empty-pass').textContent).toContain('Noch passt kein Ziel sicher');
    expect(all('card')).toHaveLength(SHOWN);
    click('filter-done');
    click('empty-filters');
    expect(all('filters')).toHaveLength(1);
  });

  it('opens the details with safe links and goes back to the list', () => {
    run();
    openCard(1);
    const link = byId<HTMLAnchorElement>('website');
    expect(link.href).toBe('https://example.org/muster-alm');
    expect(link.rel).toBe('noopener');
    expect(bodyText()).toContain('231 m höher');
    expect(location.hash).toContain('place=place-1');
    click('detail-back');
    vi.advanceTimersByTime(20);
    expect(all('card')).toHaveLength(SHOWN);
    expect(location.hash).not.toContain('place=');
  });

  it('measures the straight line from Munich and says that it is not the drive', () => {
    run();
    openCard(1);
    document.querySelector<HTMLElement>('[data-focus="measure"]')?.click();
    expect(byId('distance-result').textContent).toContain('58 km Luftlinie');
    expect(byId('distance-panel').textContent).toContain('nicht die Fahrstrecke');
    choose('origin', 'trudering');
    expect(byId('distance-result').textContent).toContain('Trudering');
    click('distance-close');
    expect(byId('distance-panel').hidden).toBe(true);
  });

  it('switches the language and keeps the settings', () => {
    run();
    click('lang-switch');
    expect(byId('panel').textContent).toContain('Where to go today?');
    expect(document.documentElement.lang).toBe('en');
    expect(localStorage.getItem(SETTINGS_KEY)).toContain('"lang":"en"');
  });

  it('keeps the map when the modules behind it fail', () => {
    const fail = (): never => {
      throw new Error('broken');
    };
    run({ loadRegistry: fail, createClient: fail });
    expect(byId('banner').textContent).toContain('Live-Daten');
    expect(document.querySelector('.leaflet-container')).not.toBeNull();
    expect(bodyText()).toContain('Noch keine Rodelplätze geladen.');
  });

  it('shows the known places when only the live data fails', () => {
    run({
      createClient: () => {
        throw new Error('broken');
      },
    });
    expect(all('card')).toHaveLength(SHOWN);
    expect(byId('banner').textContent).toContain('Live-Daten');
  });

  it('keeps the last list when a record cannot be used, and recovers', () => {
    let broken = false;
    const { emit } = run({
      buildTrips: (...input) => {
        if (broken) throw new Error('bad record');
        return buildTrips(...input);
      },
    });
    broken = true;
    emit({});
    expect(all('card')).toHaveLength(SHOWN);
    expect(byId('banner').hidden).toBe(false);
    broken = false;
    emit({});
    expect(byId('banner').hidden).toBe(true);
  });

  it('shows the offline notice', () => {
    const { emit } = run({}, new FixtureClient(null));
    emit({ online: false });
    expect(byId('banner').textContent).toContain('offline');
  });
});
