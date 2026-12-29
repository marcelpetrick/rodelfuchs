// SPDX-License-Identifier: GPL-3.0-or-later
import type { Lang, UiLang } from '../contract/types';
import { packOf } from './packs';
import { TEXTS, type TextKey } from './texts';

export { isLoaded, loadLanguage } from './packs';
export type { TextKey } from './texts';

const LOCALES: Record<UiLang, string> = {
  de: 'de-DE',
  en: 'en-GB',
  fr: 'fr-FR',
  es: 'es-ES',
  it: 'it-IT',
};
const TIME_ZONE = 'Europe/Berlin';

export type Params = Record<string, string | number>;

/** Texts, numbers, prices and times in one language. */
export interface Translator {
  lang: UiLang;
  /** A count of 1 takes the text with ".one" at the end of its key, where there is one. */
  t(key: TextKey, params?: Params): string;
  /** A remark of a place. lang is set when the text is not in the language of the page. */
  remark(texts: Record<Lang, string>): { text: string; lang: 'en' | null };
  number(value: number, digits?: number): string;
  euro(cents: number): string;
  temperature(celsius: number): string;
  /**
   * Day and time in Munich, for example "24.12., 21:40", with the year when it is not the current
   * one. A day without a time of day stays a day: "24.12.2026".
   */
  dateTime(iso: string): string;
  /** Only the time in Munich, for example "21:40". It stands only for the day of today. */
  clock(iso: string): string;
  day(iso: string): string;
  /** The short name of the day in Munich, for example "Sa". */
  weekday(iso: string): string;
}

/** Creating an Intl formatter is slow, and one drawing of the list needs hundreds of numbers. */
function keep<T>(create: (digits: number) => T): (digits: number) => T {
  const made = new Map<number, T>();
  return (digits) => {
    const known = made.get(digits) ?? create(digits);
    made.set(digits, known);
    return known;
  };
}

function forCount(key: TextKey, count: string | number | undefined): TextKey {
  const one = `${key}.one`;
  return String(count) === '1' && one in TEXTS ? (one as TextKey) : key;
}

/** French, Spanish and Italian need loadLanguage() first; until then their texts are English. */
export function createTranslator(lang: UiLang): Translator {
  const locale = LOCALES[lang];
  const index = lang === 'de' ? 0 : 1;
  const pack = packOf(lang);
  const text = (key: TextKey): string => pack?.texts[key] ?? TEXTS[key][index];
  const times = (options: Intl.DateTimeFormatOptions): ((iso: string) => string) => {
    const formatter = new Intl.DateTimeFormat(locale, { timeZone: TIME_ZONE, ...options });
    return (iso) => {
      const date = new Date(iso);
      return Number.isNaN(date.getTime()) ? text('time.unknown') : formatter.format(date);
    };
  };
  const numbers = keep(
    (digits) => new Intl.NumberFormat(locale, { maximumFractionDigits: digits }),
  );
  const euros = keep(
    (digits) =>
      new Intl.NumberFormat(locale, {
        style: 'currency',
        currency: 'EUR',
        minimumFractionDigits: digits,
      }),
  );
  /** Only the forecast on the map needs it, so it is made at its first use. */
  let weekday: ((iso: string) => string) | undefined;
  const shortTime = {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  } as const;
  const thisYear = times(shortTime);
  /** Rare, so it is made at its first use. */
  let otherYear: ((iso: string) => string) | undefined;
  const day = times({ day: '2-digit', month: '2-digit', year: 'numeric' });
  /** Every language of the page ends a day with its year. */
  const yearOf = (iso: string): string => day(iso).slice(-4);
  const dateTime = (iso: string): string => {
    if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return day(iso);
    if (yearOf(iso) === yearOf(new Date().toISOString())) return thisYear(iso);
    return (otherYear ??= times({ ...shortTime, year: 'numeric' }))(iso);
  };
  /** Only the notice about a failed download needs it. */
  let clock: ((iso: string) => string) | undefined;
  const number = (value: number, digits = 0): string => numbers(digits).format(value);
  return {
    lang,
    t: (key, params = {}) =>
      text(forCount(key, params['count'])).replace(/\{(\w+)\}/g, (match, name: string) =>
        String(params[name] ?? match),
      ),
    remark: (texts) => {
      if (lang === 'de' || lang === 'en') return { text: texts[lang], lang: null };
      const translated = pack?.places[texts.de];
      return translated === undefined
        ? { text: texts.en, lang: 'en' }
        : { text: translated, lang: null };
    },
    number,
    euro: (cents) => euros(cents % 100 === 0 ? 0 : 2).format(cents / 100),
    // "+ 0" turns a negative zero into a plain zero.
    temperature: (celsius) => `${number(Math.round(celsius) + 0).replace('-', '−')} °C`,
    dateTime,
    clock: (iso) => (clock ??= times({ hour: '2-digit', minute: '2-digit' }))(iso),
    day,
    weekday: (iso) => (weekday ??= times({ weekday: 'short' }))(iso),
  };
}
