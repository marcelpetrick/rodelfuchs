// SPDX-License-Identifier: GPL-3.0-or-later
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LANGS, LANGUAGES } from '../../../src/i18n/languages';
import * as packs from '../../../src/i18n/packs';
import { TEXTS } from '../../../src/i18n/texts';
import { OFFERS, offeredLanguage } from '../../../src/ui/language-offer';
import { loadSettings, SETTINGS_KEY } from '../../../src/ui/settings';
import { all, byId, click, media, polyfill, start, type Harness } from './setup';

let page: Harness | null = null;
const run = (): Harness => (page = start());
/** Ends the page. The address and the entry of the history stay, as with a reload. */
const reload = (): void => {
  page?.app.dispose();
  run();
};
const visitAgain = (address = '/'): void => {
  page?.app.dispose();
  history.replaceState(null, '', address);
  run();
};
const prefer = (...languages: string[]): void => {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(languages);
};
const isOffered = (): boolean => all('language-offer').length === 1;
const shown = (): string => document.documentElement.lang;
const focused = (): string | undefined =>
  (document.activeElement as HTMLElement | null)?.dataset['testid'];
const wait = (ms = 1): Promise<unknown> => vi.advanceTimersByTimeAsync(ms);

beforeEach(async () => {
  await Promise.all(LANGS.map(packs.loadLanguage));
  vi.useFakeTimers();
  polyfill();
  // In the bar the tools are visible without a popover.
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

describe('REQ-092: the line in the language of the browser', () => {
  it.each([
    [['it-IT', 'it', 'en'], 'it'],
    [['FR'], 'fr'],
    [['es-419', 'de'], 'es'],
    [['en-GB'], 'en'],
    // The first language that the page speaks counts.
    [['nl-NL', 'en', 'de'], 'en'],
    [['nl-NL', 'de', 'en'], null],
    [['de-AT', 'it'], null],
    [['nl', 'itx'], null],
    [[], null],
  ])('%j gets %s', (languages, expected) => {
    expect(offeredLanguage(languages)).toBe(expected);
  });

  it('has the words of the language file, and a sentence for each language but German', () => {
    expect(['de', ...Object.keys(OFFERS)].sort()).toEqual([...LANGS].sort());
    expect(OFFERS.en.close).toBe(TEXTS['app.close'][1]);
    for (const lang of ['fr', 'es', 'it'] as const) {
      expect(OFFERS[lang].close).toBe(packs.packOf(lang)?.texts['app.close']);
      expect(OFFERS[lang].text).not.toMatch(/['"]/);
    }
  });

  it('speaks Italian on the German page, says so to a screen reader and takes no focus', () => {
    prefer('it-IT', 'en');
    run();
    const line = byId('language-offer');
    expect(shown()).toBe('de');
    expect(line.lang).toBe('it');
    expect(line.querySelector('p')?.textContent).toBe('Questa pagina c’è anche in italiano.');
    expect(line.getAttribute('aria-labelledby')).toBe(line.querySelector('p')?.id);
    expect(line.querySelectorAll('[role="status"], [aria-live]')).toHaveLength(0);
    expect(byId('language-offer-switch').textContent).toBe(LANGUAGES.it);
    expect(byId('language-offer-close').textContent).toBe('Chiudi');
    expect(document.activeElement).toBe(document.body);
    // Between the bar and the map: the list, which stands at the lower edge of a phone, stays.
    expect(line.previousElementSibling?.matches('header')).toBe(true);
    expect(line.nextElementSibling?.matches('main')).toBe(true);
    page?.emit({ loading: true });
    expect(byId('language-offer')).toBe(line);
  });

  it('switches the language, goes away for good and hands the focus on', async () => {
    prefer('it-IT');
    const { app } = run();
    const resize = vi.spyOn(app.map, 'resize');
    byId('language-offer-switch').focus();
    click('language-offer-switch');
    await wait();
    expect(shown()).toBe('it');
    expect(isOffered()).toBe(false);
    expect(focused()).toBe('lang-switch');
    expect(resize).toHaveBeenCalled();
    expect(loadSettings().lang).toBe('it');
    visitAgain();
    await wait();
    expect([shown(), isOffered()]).toEqual(['it', false]);
  });

  it('closes, stays German and stays closed', () => {
    prefer('fr-FR');
    run();
    byId('language-offer-close').focus();
    click('language-offer-close');
    expect([shown(), isOffered(), focused()]).toEqual(['de', false, 'lang-switch']);
    expect(JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '')).toEqual({ languageOffer: false });
    reload();
    expect(isOffered()).toBe(false);
    visitAgain();
    expect(isOffered()).toBe(false);
  });

  it('leaves the focus where it is when another control ends it', async () => {
    prefer('es-ES');
    run();
    click('lang-switch');
    click('lang-fr');
    await wait();
    expect([shown(), isOffered(), focused()]).toEqual(['fr', false, 'lang-switch']);
    visitAgain();
    prefer('es-ES');
    expect(isOffered()).toBe(false);
  });

  it('stays until somebody uses it, also after a reload with the address of the page', () => {
    prefer('en-US');
    run();
    click('quick-free');
    expect(location.hash).toContain('lang=de');
    reload();
    expect(isOffered()).toBe(true);
    visitAgain();
    expect(isOffered()).toBe(true);
  });

  it('stays when the language does not load, so that a second try is possible', async () => {
    prefer('it-IT');
    vi.spyOn(packs, 'isLoaded').mockImplementation((lang) => lang === 'de' || lang === 'en');
    vi.spyOn(packs, 'loadLanguage').mockRejectedValue(new Error('offline'));
    run();
    click('language-offer-switch');
    await wait();
    expect([shown(), isOffered()]).toEqual(['de', true]);
    expect(byId('live-region').textContent).toContain('Italiano');
  });

  it('is not there for a German browser', () => {
    run();
    expect(isOffered()).toBe(false);
  });

  it.each(['de', 'fr'])('is not there when the address names %s, also after a reload', (lang) => {
    prefer('it-IT');
    visitAgain(`/#map=9/47.2000/11.2000&lang=${lang}`);
    expect(isOffered()).toBe(false);
    reload();
    expect(isOffered()).toBe(false);
  });

  it('is there for a link that names no language', () => {
    prefer('it-IT');
    visitAgain('/#map=9/47.2000/11.2000');
    expect(isOffered()).toBe(true);
  });

  it('is not there when the settings name a language, also German', () => {
    prefer('it-IT');
    localStorage.setItem(SETTINGS_KEY, '{"lang":"de"}');
    run();
    expect(isOffered()).toBe(false);
    // A damaged value is no choice.
    localStorage.setItem(SETTINGS_KEY, '{"lang":"xx"}');
    visitAgain();
    expect(isOffered()).toBe(true);
  });

  it('goes when somebody pastes a link with a language, and stays with one without', async () => {
    prefer('it-IT');
    run();
    location.hash = '#map=9/47.2000/11.2000';
    await wait(20);
    expect(isOffered()).toBe(true);
    location.hash = '#map=9/47.3000/11.2000&lang=de';
    await wait(20);
    expect(isOffered()).toBe(false);
    expect(localStorage.getItem(SETTINGS_KEY) ?? '').not.toContain('languageOffer');
  });

  it('has a row of its own in the frame, and none on paper', () => {
    const css = readFileSync('src/styles/main.css', 'utf8').replace(/\s+/g, ' ');
    expect(css).toContain(
      '#app:has(> .language-offer) { grid-template-rows: auto auto minmax(0, 1fr); }',
    );
    expect(css).toMatch(/@media print \{.*?\.language-offer,.*?display: none !important/);
  });
});
