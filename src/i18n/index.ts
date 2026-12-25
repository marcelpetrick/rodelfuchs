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
  /** A count of 1 takes the text with ".one" at the end of its key, where there is one. */
  t(key: TextKey, params?: Params): string;
  number(value: number, digits?: number): string;
  euro(cents: number): string;
  temperature(celsius: number): string;
  /** Day and time in Munich, for example "24.12., 21:40". */
  dateTime(iso: string): string;
  day(iso: string): string;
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

export function createTranslator(lang: Lang): Translator {
  const locale = LOCALES[lang];
  const index = lang === 'de' ? 0 : 1;
  const times = (options: Intl.DateTimeFormatOptions): ((iso: string) => string) => {
    const formatter = new Intl.DateTimeFormat(locale, { timeZone: TIME_ZONE, ...options });
    return (iso) => {
      const date = new Date(iso);
      return Number.isNaN(date.getTime()) ? TEXTS['time.unknown'][index] : formatter.format(date);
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
  const number = (value: number, digits = 0): string => numbers(digits).format(value);
  return {
    lang,
    t: (key, params = {}) =>
      TEXTS[forCount(key, params['count'])][index].replace(/\{(\w+)\}/g, (match, name: string) =>
        String(params[name] ?? match),
      ),
    number,
    euro: (cents) => euros(cents % 100 === 0 ? 0 : 2).format(cents / 100),
    // "+ 0" turns a negative zero into a plain zero.
    temperature: (celsius) => `${number(Math.round(celsius) + 0).replace('-', '−')} °C`,
    dateTime: times({ day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }),
    day: times({ day: '2-digit', month: '2-digit', year: 'numeric' }),
  };
}
