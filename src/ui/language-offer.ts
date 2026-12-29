// SPDX-License-Identifier: GPL-3.0-or-later
// One line for a visitor whose browser prefers another language than German, in that language.
// The page itself still starts in German (D-113).
import type { UiLang } from '../contract/types';
import { LANGS, LANGUAGES } from '../i18n/languages';
import { h, hiddenText, icon } from './dom';

type OfferedLang = Exclude<UiLang, 'de'>;

/** Not in the language files: those load only when somebody chooses the language. */
export const OFFERS: Record<OfferedLang, { text: string; close: string }> = {
  en: { text: 'This page is also available in English.', close: 'Close' },
  fr: { text: 'Cette page existe aussi en français.', close: 'Fermer' },
  es: { text: 'Esta página también está en español.', close: 'Cerrar' },
  it: { text: 'Questa pagina c’è anche in italiano.', close: 'Chiudi' },
};

/** The first language of the browser that the page speaks. null = German, or none of them. */
export function offeredLanguage(preferred: readonly string[]): OfferedLang | null {
  const known = preferred
    .map((tag) => LANGS.find((lang) => lang === tag.toLowerCase().split('-')[0]))
    .find((lang) => lang !== undefined);
  return known === undefined || known === 'de' ? null : known;
}

export function renderLanguageOffer(
  lang: OfferedLang,
  actions: { accept(lang: UiLang): void; close(): void },
): HTMLElement {
  const { text, close } = OFFERS[lang];
  return h(
    'section',
    {
      class: 'language-offer',
      attrs: { lang, 'aria-labelledby': 'language-offer', 'data-testid': 'language-offer' },
    },
    h('p', { attrs: { id: 'language-offer' } }, text),
    h(
      'button',
      {
        class: 'button',
        attrs: { type: 'button', 'data-testid': 'language-offer-switch' },
        on: { click: () => actions.accept(lang) },
      },
      LANGUAGES[lang],
    ),
    h(
      'button',
      {
        class: 'icon-button',
        attrs: { type: 'button', 'data-testid': 'language-offer-close' },
        on: { click: () => actions.close() },
      },
      icon('close', 18),
      hiddenText(close),
    ),
  );
}
