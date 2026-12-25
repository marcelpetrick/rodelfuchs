// SPDX-License-Identifier: GPL-3.0-or-later
import type { Lang, UiLang } from '../contract/types';
import type { TextKey } from './texts';

/** Everything that the page says in one more language. */
export interface LanguagePack {
  texts: Record<TextKey, string>;
  /** Texts of the places: the German text leads to the translation. */
  places: Record<string, string>;
}

type LazyLang = Exclude<UiLang, Lang>;

/** Each language is a file of its own. The browser loads it only when somebody chooses it. */
const IMPORTS: Record<LazyLang, () => Promise<{ default: LanguagePack }>> = {
  fr: () => import('./fr'),
  es: () => import('./es'),
  it: () => import('./it'),
};

const loaded = new Map<UiLang, LanguagePack>();

const isBuiltIn = (lang: UiLang): lang is Lang => lang === 'de' || lang === 'en';

export const packOf = (lang: UiLang): LanguagePack | undefined => loaded.get(lang);

/** True when the page can show this language at once. */
export const isLoaded = (lang: UiLang): boolean => isBuiltIn(lang) || loaded.has(lang);

/** Rejects when the file does not arrive. A later call tries again. */
export async function loadLanguage(lang: UiLang): Promise<void> {
  if (isBuiltIn(lang)) return;
  loaded.set(lang, (await IMPORTS[lang]()).default);
}
