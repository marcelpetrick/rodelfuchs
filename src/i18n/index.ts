// SPDX-License-Identifier: GPL-3.0-or-later
import type { Lang } from '../contract/types';
import { TEXTS, type TextKey } from './texts';

export type { TextKey } from './texts';

const LOCALES: Record<Lang, string> = { de: 'de-DE', en: 'en-GB' };
const TIME_ZONE = 'Europe/Berlin';

export type Params = Record<string, string | number>;

/** Texts, numbers, prices and times in one language. */
export interface Translator {
  lang: Lang;
  t(key: TextKey, params?: Params): string;
  number(value: number, digits?: number): string;
  euro(cents: number): string;
  temperature(celsius: number): string;
  /** Day and time in Munich, for example "24.12., 21:40". */
  dateTime(iso: string): string;
  day(iso: string): string;
}

export function createTranslator(lang: Lang): Translator {
  const locale = LOCALES[lang];
  const index = lang === 'de' ? 0 : 1;
  const format = (iso: string, options: Intl.DateTimeFormatOptions): string => {
    const date = new Date(iso);
    return Number.isNaN(date.getTime())
      ? TEXTS['time.unknown'][index]
      : new Intl.DateTimeFormat(locale, { timeZone: TIME_ZONE, ...options }).format(date);
  };
  const number = (value: number, digits = 0): string =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(value);
  return {
    lang,
    t: (key, params = {}) =>
      TEXTS[key][index].replace(/\{(\w+)\}/g, (match, name: string) =>
        String(params[name] ?? match),
      ),
    number,
    euro: (cents) =>
      new Intl.NumberFormat(locale, {
        style: 'currency',
        currency: 'EUR',
        minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
      }).format(cents / 100),
    // "+ 0" turns a negative zero into a plain zero.
    temperature: (celsius) => `${number(Math.round(celsius) + 0).replace('-', '−')} °C`,
    dateTime: (iso) =>
      format(iso, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }),
    day: (iso) => format(iso, { day: '2-digit', month: '2-digit', year: 'numeric' }),
  };
}

/**
 * The wall clock hour in Munich, "YYYY-MM-DDTHH". Weather sources send either times with an
 * offset or plain local times without one; both become comparable.
 */
export function munichHour(time: string | Date): string {
  if (typeof time === 'string' && !/(Z|[+-]\d{2}:?\d{2})$/.test(time)) return time.slice(0, 13);
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
  })
    .format(new Date(time))
    .replace(' ', 'T');
}
