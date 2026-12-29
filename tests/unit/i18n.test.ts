// SPDX-License-Identifier: GPL-3.0-or-later
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import registryFile from '../../registry/destinations.json';
import type { UiLang } from '../../src/contract/types';
import { STATUS_NOTES } from '../../src/data/providers/odh';
import { LIT_HINT } from '../../src/domain/osm-runs';
import { createTranslator, isLoaded, loadLanguage } from '../../src/i18n';
import { LANGUAGES, LANGS } from '../../src/i18n/languages';
import type { LanguagePack } from '../../src/i18n/packs';
import { TEXTS, type TextKey } from '../../src/i18n/texts';
import es from '../../src/i18n/es';
import fr from '../../src/i18n/fr';
import it_ from '../../src/i18n/it';

const PACKS: Record<'fr' | 'es' | 'it', LanguagePack> = { fr, es, it: it_ };
const LAZY = Object.entries(PACKS);
const KEYS = Object.keys(TEXTS) as TextKey[];

/** Every pair { de, en } inside a value. */
function pairs(value: unknown): { de: string; en: string }[] {
  if (typeof value !== 'object' || value === null) return [];
  if ('de' in value && 'en' in value) return [value as { de: string; en: string }];
  return Object.values(value).flatMap(pairs);
}
const PLACE_TEXTS = new Set(
  [...pairs(registryFile), ...pairs(STATUS_NOTES), LIT_HINT].map(({ de }) => de),
);
const digits = (text: string): string => text.replace(/\D/g, '');
const links = (text: string): string[] => text.match(/\b[\w-]+\.(?:com|org)\b/g) ?? [];

describe.each(LAZY)('texts in %s', (lang, pack) => {
  it('name every key once, with the placeholders of the German text', () => {
    expect(Object.keys(pack.texts).sort()).toEqual([...KEYS].sort());
    const names = (value: string): string[] => (value.match(/\{\w+\}/g) ?? []).sort();
    for (const key of KEYS) {
      expect(pack.texts[key].trim(), key).not.toBe('');
      expect(names(pack.texts[key]), key).toEqual(names(TEXTS[key][0]));
      expect(links(pack.texts[key]), key).toEqual(links(TEXTS[key][0]));
    }
  });

  it('translate every text of the places and nothing else', () => {
    const missing = [...PLACE_TEXTS].filter((text) => !pack.places[text]?.trim());
    const left = Object.keys(pack.places).filter((text) => !PLACE_TEXTS.has(text));
    expect({ missing, left }).toEqual({ missing: [], left: [] });
  });

  it('keep the digits of times, prices and dates in their order', () => {
    for (const [german, text] of Object.entries(pack.places)) {
      expect(digits(text), german).toBe(digits(german));
      expect(text.includes('€'), german).toBe(german.includes('€'));
    }
  });

  it('use the typography of the language', () => {
    const wrong = [...Object.values(pack.texts), ...Object.values(pack.places)].filter((text) => {
      if (/ {2}|^\s*$|["„“]|\.\.\./.test(text)) return true;
      if (lang === 'fr') {
        // A colon inside a time or an address needs no space.
        return /[^\u202f\s][;!?»]|[^\u202f\s]:(?!\d|\/\/)|[ \u00a0][:;!?»]|«(?!\u202f)|'/u.test(
          text,
        );
      }
      // Each closing mark of Spanish has its opening one. A lone "?" is the sign for unknown.
      const count = (sign: string): number => text.split(sign).length;
      const lone = text.replace(/[«“]\?[»”]|^\? /gu, '');
      return lang === 'es' && (count('!') !== count('¡') || lone.split('?').length !== count('¿'));
    });
    expect(wrong).toEqual([]);
  });
});

describe('languages', () => {
  it('are five, each with its own name', () => {
    expect(LANGS.map((lang) => LANGUAGES[lang])).toEqual([
      'Deutsch',
      'English',
      'Français',
      'Español',
      'Italiano',
    ]);
  });

  it('come with German and English and load the others once', async () => {
    expect(LANGS.filter(isLoaded)).toEqual(['de', 'en']);
    await Promise.all(LANGS.map(loadLanguage));
    expect(LANGS.every(isLoaded)).toBe(true);
    await expect(loadLanguage('fr')).resolves.toBeUndefined();
  });
});

describe('the Italian texts of the places', () => {
  it('do not call the weather bad where the source names only the weather', () => {
    const wrong = Object.entries(it_.places).filter(
      ([german, text]) => text.includes('maltempo') && !/schlecht|unwetter/i.test(german),
    );
    expect(wrong).toEqual([]);
  });
});

describe('translator', () => {
  beforeAll(() => Promise.all(LANGS.map(loadLanguage)));
  beforeEach(() => void vi.setSystemTime('2026-12-25T06:30:00Z'));
  afterEach(() => void vi.useRealTimers());
  const plain = (text: string): string => text.replace(/\s/gu, ' ');

  it.each([
    ['fr', '1 234,6', '8 €', '102,40 €', '24/12 21:40', '25/12/2026', '−3 °C'],
    ['es', '1234,6', '8 €', '102,40 €', '24/12, 21:40', '25/12/2026', '−3 °C'],
    ['it', '1234,6', '8 €', '102,40 €', '24/12, 21:40', '25/12/2026', '−3 °C'],
  ] as [UiLang, ...string[]][])(
    'formats values in %s',
    (lang, number, full, cents, time, day, cold) => {
      const tr = createTranslator(lang);
      expect(plain(tr.number(1234.56, 1))).toBe(number);
      expect(plain(tr.euro(800))).toBe(full);
      expect(plain(tr.euro(10240))).toBe(cents);
      expect(plain(tr.dateTime('2026-12-24T20:40:00Z'))).toBe(time);
      expect(tr.day('2026-12-24T23:30:00Z')).toBe(day);
      expect(tr.temperature(-3.4)).toBe(cold);
      expect(tr.day('nonsense')).toBe(PACKS[lang as 'fr'].texts['time.unknown']);
    },
  );

  it.each([
    ['de', '31.12., 21:40', '31.12.2026, 21:40', '01.01., 00:30'],
    ['en', '31/12, 21:40', '31/12/2026, 21:40', '01/01, 00:30'],
    ['fr', '31/12 21:40', '31/12/2026 21:40', '01/01 00:30'],
    ['es', '31/12, 21:40', '31/12/2026, 21:40', '1/1, 00:30'],
    ['it', '31/12, 21:40', '31/12/2026, 21:40', '01/01, 00:30'],
  ] as [UiLang, ...string[]][])(
    'REQ-024: names the year in %s when it is not the current one in Munich',
    (lang, short, long, newYear) => {
      // The page keeps one translator over midnight.
      const tr = createTranslator(lang);
      const time = (iso: string): string => plain(tr.dateTime(iso));
      vi.setSystemTime('2026-12-31T22:59:00Z');
      expect(time('2026-12-31T20:40:00Z')).toBe(short);
      // In Munich the new year starts one hour before it does in UTC.
      vi.setSystemTime('2026-12-31T23:30:00Z');
      expect(time('2026-12-31T20:40:00Z')).toBe(long);
      expect(time('2026-12-31T23:30:00Z')).toBe(newYear);
      expect(time('nonsense')).toBe(tr.t('time.unknown'));
    },
  );

  it('REQ-024: gives a day without a time of day as a day', () => {
    expect(createTranslator('de').dateTime('2026-12-10')).toBe('10.12.2026');
  });

  it('gives a remark in the language of the page, else in English and says so', () => {
    const known = { de: 'Preis nicht gefunden.', en: 'Price not found.' };
    const unknown = { de: 'Neu vom Betreiber.', en: 'New from the operator.' };
    expect(createTranslator('de').remark(known)).toEqual({ text: known.de, lang: null });
    expect(createTranslator('en').remark(known)).toEqual({ text: known.en, lang: null });
    expect(createTranslator('it').remark(known)).toEqual({
      text: 'Prezzo non trovato.',
      lang: null,
    });
    expect(createTranslator('it').remark(unknown)).toEqual({ text: unknown.en, lang: 'en' });
  });
});
