// SPDX-License-Identifier: GPL-3.0-or-later
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildTrips, loadRegistry } from '../../../src/domain';
import { createTranslator, loadLanguage } from '../../../src/i18n';
import { LANGS } from '../../../src/i18n/languages';
import { Sheet } from '../../../src/ui/effects';
import { destination } from '../../fixtures/ui/fixture';
import { all, byId, choose, click, media, polyfill, start, type Harness } from './setup';

let page: Harness | null = null;
const run = (...args: Parameters<typeof start>): Harness => (page = start(...args));
const done = (): string => byId('filter-done').textContent;
/** The list draws its cards in steps. This asks for all of them. */
const cards = (): number => {
  while (all('list-more').length > 0) click('list-more');
  return all('card').length;
};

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
  document.body.replaceChildren();
});

describe('the button that closes the filters (REQ-058)', () => {
  /** The invented places keep their reasons, whatever the filters say. */
  const real = (): Harness => run({ loadRegistry, buildTrips });

  it('says how many places the list shows, after each change of a filter', () => {
    real();
    const everything = cards();
    click('filters-open');
    const button = byId('filter-done');
    expect(done()).toBe(`${everything} Orte zeigen`);
    choose('filter-distance', '40');
    const near = cards();
    expect(near).toBeGreaterThan(1);
    expect(near).toBeLessThan(everything);
    expect(done()).toBe(`${near} Orte zeigen`);
    click('filter-reset');
    expect(done()).toBe(`${everything} Orte zeigen`);
    // The words are the name, and the button keeps the focus and a tap that has begun.
    expect(button.getAttribute('aria-label')).toBeNull();
    expect(button.childElementCount).toBe(0);
    expect(byId('filter-done')).toBe(button);
    click('filter-done');
    expect(all('filters')).toHaveLength(0);
    // Without the window a drawing has no button to write to.
    click('quick-free');
    expect(all('filter-done')).toHaveLength(0);
  });

  it('counts with the search and with new data', () => {
    const { emit } = real();
    choose('search', 'wallberg', 'input');
    vi.advanceTimersByTime(300);
    click('filters-open');
    const found = cards();
    expect(found).toBeGreaterThan(0);
    expect(parseInt(done(), 10)).toBe(found);
    emit({ liveDestinations: [destination({ id: 'live', name: 'Wallberg Nord' })] });
    expect(cards()).toBe(found + 1);
    expect(done()).toBe(`${found + 1} Orte zeigen`);
  });

  it('has words for one favourite and for none, and still closes the window', () => {
    run();
    click('only-favourites');
    click('filters-open');
    expect(cards()).toBe(0);
    expect(done()).toBe('Kein Ort übrig');
    click('filter-done');
    click('only-favourites');
    document.querySelector<HTMLElement>('.star')?.click();
    click('only-favourites');
    click('filters-open');
    expect(cards()).toBe(1);
    expect(done()).toBe('1 Ort zeigen');
  });

  it('gives no number while no place is known', () => {
    run({ loadRegistry: () => [], buildTrips });
    click('filters-open');
    expect(done()).toBe('Fertig');
  });

  it('speaks five languages', async () => {
    await Promise.all(LANGS.map(loadLanguage));
    const words = LANGS.map((lang) => {
      const { t } = createTranslator(lang);
      return [
        t('filters.show', { count: 12 }),
        t('filters.show', { count: 1 }),
        t('filters.show.none'),
      ];
    });
    expect(words).toEqual([
      ['12 Orte zeigen', '1 Ort zeigen', 'Kein Ort übrig'],
      ['Show 12 places', 'Show 1 place', 'No place left'],
      ['Voir 12 sites', 'Voir 1 site', 'Aucun site restant'],
      ['Ver 12 lugares', 'Ver 1 lugar', 'Ningún lugar'],
      ['Mostra 12 posti', 'Mostra 1 posto', 'Nessun posto'],
    ]);
  });

  it('may break its words, so that it stays beside the other button', () => {
    const css = readFileSync('src/styles/main.css', 'utf8');
    run();
    click('filters-open');
    expect(byId('filter-done').classList).toContain('filter-done');
    expect(css).toMatch(/\.filter-done \{[^}]*flex: 99 1 0;/);
  });
});

describe('the handle of the list (REQ-058)', () => {
  const RELEASE_MS = 400;
  const make = (): { sheet: Sheet; handle: HTMLElement; drag(end?: string): void } => {
    vi.stubGlobal('innerHeight', 1000);
    const handle = document.createElement('button');
    const panel = document.createElement('div');
    document.body.append(panel, handle);
    const send = (type: string, clientY: number): void => {
      const event = new MouseEvent(type, { bubbles: true, clientY });
      handle.dispatchEvent(Object.assign(event, { pointerId: 1 }));
    };
    return {
      sheet: new Sheet(panel, handle, () => undefined),
      handle,
      drag(end = 'pointerup') {
        send('pointerdown', 900);
        send('pointermove', 400);
        send(end, 400);
      },
    };
  };
  afterEach(() => vi.unstubAllGlobals());

  it.each(['pointerup', 'pointercancel'])(
    'takes the keyboard after a drag that ends with %s and without a click',
    (end) => {
      const { sheet, handle, drag } = make();
      drag(end);
      expect(sheet.state).toBe('half');
      vi.advanceTimersByTime(RELEASE_MS);
      handle.click();
      expect(sheet.state).toBe('full');
    },
  );

  it('snaps also when the next drag begins at once', () => {
    const { sheet, handle, drag } = make();
    drag();
    vi.advanceTimersByTime(RELEASE_MS - 100);
    for (const [type, clientY, wait] of [
      ['pointerdown', 900, 0],
      ['pointermove', 100, 200],
      ['pointerup', 100, 0],
    ] as const) {
      const event = new MouseEvent(type, { clientY });
      handle.dispatchEvent(Object.assign(event, { pointerId: 1 }));
      vi.advanceTimersByTime(wait);
    }
    expect(sheet.state).toBe('full');
  });

  it('still ignores the click that ends a drag', () => {
    const { sheet, handle, drag } = make();
    drag();
    vi.advanceTimersByTime(RELEASE_MS - 1);
    handle.click();
    expect(sheet.state).toBe('half');
    handle.click();
    expect(sheet.state).toBe('full');
  });
});
