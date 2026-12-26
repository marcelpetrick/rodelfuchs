// SPDX-License-Identifier: GPL-3.0-or-later
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UiLang } from '../../../src/contract/types';
import { LANGS, LANGUAGES } from '../../../src/i18n/languages';
import * as packs from '../../../src/i18n/packs';
import { SETTINGS_KEY } from '../../../src/ui/settings';
import { all, byId, click, media, polyfill, start, type Harness } from './setup';

let page: Harness | null = null;
const run = (...args: Parameters<typeof start>): Harness => (page = start(...args));
const button = (): HTMLElement => byId('lang-switch');
const menu = (): HTMLElement => byId('lang-menu');
const focused = (): string | undefined =>
  (document.activeElement as HTMLElement | null)?.dataset['testid'];
const press = (key: string): boolean =>
  (document.activeElement ?? document.body).dispatchEvent(
    new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
  );
const shown = (): string => document.documentElement.lang;
const stored = (): string => localStorage.getItem(SETTINGS_KEY) ?? '';
/** Lets a loaded language arrive. */
const arrive = async (): Promise<void> => {
  await vi.advanceTimersByTimeAsync(1);
};

/** Holds every language back until the test answers. */
function holdLanguages(): Map<UiLang, { arrive(): void; fail(): void }> {
  const waiting = new Map<UiLang, { arrive(): void; fail(): void }>();
  const real = packs.loadLanguage;
  vi.spyOn(packs, 'loadLanguage').mockImplementation(
    (lang) =>
      new Promise((resolve, reject) => {
        waiting.set(lang, {
          arrive: () => resolve(real(lang)),
          fail: () => reject(new Error('offline')),
        });
      }),
  );
  vi.spyOn(packs, 'isLoaded').mockImplementation((lang) => lang === 'de' || lang === 'en');
  return waiting;
}

beforeEach(async () => {
  // The first import takes real time. Afterwards an answer needs only one turn.
  await Promise.all(LANGS.map(packs.loadLanguage));
  vi.useFakeTimers();
  polyfill();
  // jsdom does not load our style sheet. In the bar the tools are visible without a popover.
  document.head.innerHTML = '<style>.more { display: flex }</style>';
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

describe('language menu', () => {
  it('shows the current language and offers the other four', () => {
    run();
    expect(button().textContent).toBe('Sprache: Deutsch');
    expect(button().getAttribute('aria-haspopup')).toBe('menu');
    expect(button().getAttribute('aria-expanded')).toBe('false');
    expect(menu().hidden).toBe(true);
    click('lang-switch');
    expect(menu().hidden).toBe(false);
    expect(button().getAttribute('aria-expanded')).toBe('true');
    const entries = [...menu().querySelectorAll<HTMLElement>('[role="menuitem"]')];
    expect(
      entries.map((entry) => [entry.dataset['testid'], entry.lang, entry.textContent]),
    ).toEqual(
      (['en', 'fr', 'es', 'it'] as const).map((lang) => [`lang-${lang}`, lang, LANGUAGES[lang]]),
    );
    for (const element of [button(), ...entries]) {
      expect(element.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    }
    // Only the help stands before it.
    expect(document.querySelector('.more')?.children[1]?.contains(button())).toBe(true);
  });

  it('switches, closes and gives the focus back to the button', () => {
    run();
    click('lang-switch');
    expect(focused()).toBe('lang-en');
    click('lang-en');
    expect(shown()).toBe('en');
    expect(stored()).toContain('"lang":"en"');
    expect(location.hash).toContain('lang=en');
    expect(menu().hidden).toBe(true);
    expect(focused()).toBe('lang-switch');
    expect(button().textContent).toBe('Language: English');
    expect(all('lang-en')).toHaveLength(0);
    expect(all('lang-de')).toHaveLength(1);
  });

  it('works with the keyboard', () => {
    run();
    button().focus();
    expect(press('ArrowDown')).toBe(false);
    expect(focused()).toBe('lang-en');
    press('ArrowDown');
    expect(focused()).toBe('lang-fr');
    press('End');
    expect(focused()).toBe('lang-it');
    press('ArrowDown');
    expect(focused()).toBe('lang-en');
    press('ArrowUp');
    expect(focused()).toBe('lang-it');
    press('Home');
    expect(focused()).toBe('lang-en');
    expect(press('x')).toBe(true);
    expect(press('Escape')).toBe(false);
    expect(menu().hidden).toBe(true);
    expect(focused()).toBe('lang-switch');
    press('ArrowUp');
    expect(focused()).toBe('lang-it');
    // The browser moves on from the button, so Tab itself stays untouched.
    expect(press('Tab')).toBe(true);
    expect(menu().hidden).toBe(true);
    expect(focused()).toBe('lang-switch');
    expect(press('Escape')).toBe(true);
    expect(press('Home')).toBe(true);
  });

  it('closes with a second press and with a press outside', () => {
    run();
    click('lang-switch');
    click('lang-switch');
    expect(menu().hidden).toBe(true);
    click('lang-switch');
    byId('lang-fr').dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(menu().hidden).toBe(false);
    byId('map').dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(menu().hidden).toBe(true);
    byId('theme-switch').focus();
    press('ArrowDown');
    expect(menu().hidden).toBe(true);
  });

  it('stays open with the same focus while data arrives', () => {
    const { emit } = run();
    click('lang-switch');
    press('End');
    emit({});
    expect(menu().hidden).toBe(false);
    expect(focused()).toBe('lang-it');
  });
});

describe('language of the page', () => {
  it('is German for everybody at first, whatever the browser prefers', () => {
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('fr-FR');
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['fr-FR', 'en']);
    run();
    expect(shown()).toBe('de');
  });

  it.each(['fr', 'es', 'it'] as const)('can be %s, also after a reload', async (lang) => {
    run();
    click('lang-switch');
    click(`lang-${lang}`);
    await arrive();
    expect(shown()).toBe(lang);
    expect(stored()).toContain(`"lang":"${lang}"`);
    expect(location.hash).toContain(`lang=${lang}`);
    expect(button().textContent).toContain(LANGUAGES[lang]);
    page?.app.dispose();
    history.replaceState(null, '', '/');
    run();
    await arrive();
    expect(shown()).toBe(lang);
    expect(document.title).not.toContain('Schnee');
  });

  it('keeps the old language until the new one is there', async () => {
    const waiting = holdLanguages();
    run();
    click('lang-switch');
    click('lang-fr');
    expect(shown()).toBe('de');
    expect(menu().hidden).toBe(true);
    expect(focused()).toBe('lang-switch');
    expect(location.hash).not.toContain('lang=fr');
    waiting.get('fr')?.arrive();
    await arrive();
    expect(shown()).toBe('fr');
    expect(focused()).toBe('lang-switch');
  });

  it('keeps the language and says so when the new one does not load', async () => {
    const waiting = holdLanguages();
    run();
    click('lang-switch');
    click('lang-es');
    waiting.get('es')?.fail();
    await arrive();
    expect(shown()).toBe('de');
    expect(stored()).not.toContain('"lang":"es"');
    expect(byId('live-region').textContent).toContain('Español konnte nicht geladen werden');
    click('lang-switch');
    click('lang-es');
    waiting.get('es')?.arrive();
    await arrive();
    expect(shown()).toBe('es');
  });

  it('follows the last choice when an older one arrives or fails late', async () => {
    const waiting = holdLanguages();
    run();
    for (const lang of ['fr', 'es', 'it'] as const) {
      click('lang-switch');
      click(`lang-${lang}`);
    }
    waiting.get('it')?.arrive();
    await arrive();
    waiting.get('fr')?.arrive();
    waiting.get('es')?.fail();
    await arrive();
    expect(shown()).toBe('it');
    expect(byId('live-region').textContent).toBe('');
  });

  it('does not show German first when another language is stored', async () => {
    localStorage.setItem(SETTINGS_KEY, '{"lang":"it"}');
    const waiting = holdLanguages();
    run();
    const app = byId('map').closest('#app');
    expect(app?.classList).toContain('is-waiting');
    waiting.get('it')?.arrive();
    await arrive();
    expect(app?.classList).not.toContain('is-waiting');
    expect(shown()).toBe('it');
  });

  it('shows the page in German when the stored language is slow, and keeps the choice', async () => {
    localStorage.setItem(SETTINGS_KEY, '{"lang":"it"}');
    const waiting = holdLanguages();
    run();
    vi.advanceTimersByTime(1500);
    expect(byId('map').closest('#app')?.classList).not.toContain('is-waiting');
    expect(shown()).toBe('de');
    waiting.get('it')?.fail();
    await arrive();
    expect(byId('live-region').textContent).toContain('Italiano');
    click('quick-free');
    expect(stored()).toContain('"lang":"it"');
  });

  it('stays in the stored language when the language of a link does not load', async () => {
    localStorage.setItem(SETTINGS_KEY, '{"lang":"en"}');
    history.replaceState(null, '', '/#map=9/47.2000/11.2000&lang=fr');
    const waiting = holdLanguages();
    run();
    vi.advanceTimersByTime(1500);
    expect(shown()).toBe('en');
    waiting.get('fr')?.fail();
    await arrive();
    expect(shown()).toBe('en');
    expect(byId('live-region').textContent).toContain('Français');
  });

  it('goes back to a stored language that must load itself when the one of a link fails', async () => {
    localStorage.setItem(SETTINGS_KEY, '{"lang":"it"}');
    history.replaceState(null, '', '/#map=9/47.2000/11.2000&lang=fr');
    const waiting = holdLanguages();
    run();
    waiting.get('fr')?.fail();
    await arrive();
    waiting.get('it')?.arrive();
    await arrive();
    expect(shown()).toBe('it');
    expect(byId('live-region').textContent).toContain('Français');
  });

  it('keeps the language that the visitor picked when the browser goes back', async () => {
    run();
    location.hash = '#map=9/47.2000/11.2000&lang=fr';
    await vi.advanceTimersByTimeAsync(20);
    expect(shown()).toBe('fr');
    click('lang-switch');
    click('lang-en');
    await arrive();
    history.back();
    await vi.advanceTimersByTimeAsync(20);
    expect(shown()).toBe('en');
    expect(location.hash).toContain('lang=en');
  });

  it('does not go back to a picked language that never loaded', async () => {
    const waiting = holdLanguages();
    run();
    click('lang-switch');
    click('lang-es');
    waiting.get('es')?.fail();
    await arrive();
    expect(shown()).toBe('de');
    waiting.delete('es');
    location.hash = '#map=9/47.2000/11.2000&lang=en';
    await vi.advanceTimersByTimeAsync(20);
    expect(shown()).toBe('en');
    history.back();
    await vi.advanceTimersByTimeAsync(20);
    expect(waiting.has('es')).toBe(false);
    expect(shown()).toBe('de');
  });

  it('closes a window of the old language when a slow language arrives', async () => {
    localStorage.setItem(SETTINGS_KEY, '{"lang":"it"}');
    const waiting = holdLanguages();
    run();
    vi.advanceTimersByTime(1500);
    click('about');
    expect(document.querySelector('dialog[open]')).not.toBeNull();
    waiting.get('it')?.arrive();
    await arrive();
    expect(shown()).toBe('it');
    expect(document.querySelector('dialog[open]')).toBeNull();
  });

  it('ignores a language that arrives after the page is gone', async () => {
    const waiting = holdLanguages();
    run();
    click('lang-switch');
    click('lang-fr');
    page?.app.dispose();
    page = null;
    waiting.get('fr')?.arrive();
    await arrive();
    expect(shown()).toBe('de');
  });

  it('follows a pasted link and does not store its language', async () => {
    run();
    location.hash = '#map=9/47.2000/11.2000&lang=fr';
    await vi.advanceTimersByTimeAsync(20);
    expect(shown()).toBe('fr');
    expect(location.hash).toContain('lang=fr');
    expect(stored()).not.toContain('"lang":"fr"');
  });

  it('shows the release notes in English, marked as English', async () => {
    run();
    const notes = (): string[] =>
      [...document.querySelectorAll<HTMLElement>('[data-testid="release-notes"]')].map(
        ({ lang }) => lang,
      );
    click('about');
    expect(new Set(notes())).toEqual(new Set(['']));
    click('dialog-close');
    click('lang-switch');
    click('lang-fr');
    await arrive();
    click('about');
    expect(new Set(notes())).toEqual(new Set(['en']));
  });
});
