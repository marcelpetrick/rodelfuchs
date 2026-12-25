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

/** Creating an Intl formatter is slow, and one drawing of the list needs hundreds of numbers. */
function keep<T>(create: (digits: number) => T): (digits: number) => T {
  const made = new Map<number, T>();
  return (digits) => {
    const known = made.get(digits) ?? create(digits);
    made.set(digits, known);
    return known;
  };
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
      TEXTS[key][index].replace(/\{(\w+)\}/g, (match, name: string) =>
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

const MUNICH_HOUR = new Intl.DateTimeFormat('sv-SE', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
});

/**
 * The wall clock hour in Munich, "YYYY-MM-DDTHH". Weather sources send either times with an
 * offset or plain local times without one; both become comparable.
 */
export function munichHour(time: string | Date): string {
  if (typeof time === 'string' && !/(Z|[+-]\d{2}:?\d{2})$/.test(time)) return time.slice(0, 13);
  return MUNICH_HOUR.format(new Date(time)).replace(' ', 'T');
}
