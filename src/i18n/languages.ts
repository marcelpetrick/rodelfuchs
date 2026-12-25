// SPDX-License-Identifier: GPL-3.0-or-later
import type { UiLang } from '../contract/types';

/** The languages of the page, each with its own name. The first one is the default. */
export const LANGUAGES: Record<UiLang, string> = {
  de: 'Deutsch',
  en: 'English',
  fr: 'Français',
  es: 'Español',
  it: 'Italiano',
};
export const LANGS = Object.keys(LANGUAGES) as UiLang[];
