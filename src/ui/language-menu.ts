// SPDX-License-Identifier: GPL-3.0-or-later
import type { UiLang } from '../contract/types';
import type { Translator } from '../i18n';
import { LANGS, LANGUAGES } from '../i18n/languages';
import { h, hiddenText } from './dom';

/** A stripe or a cross: the path, its colour, and the width when it is a line. */
type Shape = readonly [path: string, colour: string, width?: number];

/** Own drawings on a grid of 30 x 20. Windows shows no emoji flags. */
const FLAGS: Record<UiLang, readonly Shape[]> = {
  de: [
    ['M0 0h30v7H0Z', '#000000'],
    ['M0 6.7h30v7H0Z', '#dd0000'],
    ['M0 13.3h30V20H0Z', '#ffce00'],
  ],
  en: [
    ['M0 0h30v20H0Z', '#012169'],
    ['M0 0l30 20M30 0 0 20', '#ffffff', 4],
    ['M0 0l30 20M30 0 0 20', '#c8102e', 1.5],
    ['M15 0v20M0 10h30', '#ffffff', 6.6],
    ['M15 0v20M0 10h30', '#c8102e', 4],
  ],
  fr: [
    ['M0 0h10v20H0Z', '#0055a4'],
    ['M10 0h10v20H10Z', '#ffffff'],
    ['M20 0h10v20H20Z', '#ef4135'],
  ],
  es: [
    ['M0 0h30v20H0Z', '#aa151b'],
    ['M0 5h30v10H0Z', '#f1bf00'],
  ],
  it: [
    ['M0 0h10v20H0Z', '#009246'],
    ['M10 0h10v20H10Z', '#ffffff'],
    ['M20 0h10v20H20Z', '#ce2b37'],
  ],
};

const SVG = 'http://www.w3.org/2000/svg';

/** Decoration only: the name of the language stands beside it. */
function flag(lang: UiLang): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 30 20');
  svg.setAttribute('width', '24');
  svg.setAttribute('height', '16');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('flag');
  for (const [d, colour, width] of FLAGS[lang]) {
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', d);
    path.setAttribute(width === undefined ? 'fill' : 'stroke', colour);
    if (width !== undefined) path.setAttribute('stroke-width', String(width));
    svg.append(path);
  }
  return svg;
}

const name = (lang: UiLang): HTMLElement => h('span', { attrs: { lang } }, LANGUAGES[lang]);

/** The button with the current language and the list of the others. */
export function renderLanguageMenu(
  tr: Translator,
  open: boolean,
  pick: (lang: UiLang) => void,
): HTMLElement {
  const label = tr.t('tool.lang');
  const button = h(
    'button',
    {
      class: 'tool lang-switch',
      attrs: {
        type: 'button',
        'data-testid': 'lang-switch',
        'data-focus': 'lang-switch',
        'data-tip': tr.t('tool.lang.tip'),
        'aria-haspopup': 'menu',
        'aria-expanded': String(open),
        'aria-controls': 'lang-menu',
      },
      on: { click: () => setOpen(box, menu.hidden ? 'first' : null) },
    },
    flag(tr.lang),
    hiddenText(`${label}${tr.t('text.colon')}`),
    name(tr.lang),
  );
  const menu = h(
    'div',
    {
      class: 'lang-menu',
      attrs: {
        id: 'lang-menu',
        role: 'menu',
        'aria-label': label,
        'data-testid': 'lang-menu',
        hidden: !open,
      },
    },
    ...LANGS.filter((lang) => lang !== tr.lang).map((lang) =>
      h(
        'button',
        {
          class: 'lang-item',
          attrs: {
            type: 'button',
            role: 'menuitem',
            tabindex: -1,
            lang,
            'data-testid': `lang-${lang}`,
            'data-focus': `lang-${lang}`,
          },
          on: {
            click: () => {
              setOpen(box, null);
              button.focus();
              pick(lang);
            },
          },
        },
        flag(lang),
        LANGUAGES[lang],
      ),
    ),
  );
  const box: HTMLElement = h(
    'div',
    { class: 'lang', on: { keydown: (event) => onKey(event, box) } },
    button,
    menu,
  );
  return box;
}

const partsOf = (
  box: Element,
): { button: HTMLElement; menu: HTMLElement; items: HTMLElement[] } => ({
  button: box.querySelector('.lang-switch') as HTMLElement,
  menu: box.querySelector('.lang-menu') as HTMLElement,
  items: [...box.querySelectorAll<HTMLElement>('.lang-item')],
});

/** Opens the list with the focus on its first or last entry; null closes it. */
function setOpen(box: Element, at: 'first' | 'last' | null): void {
  const { button, menu, items } = partsOf(box);
  menu.hidden = at === null;
  button.setAttribute('aria-expanded', String(at !== null));
  if (at !== null) items.at(at === 'first' ? 0 : -1)?.focus();
}

function onKey(event: KeyboardEvent, box: Element): void {
  const { button, menu, items } = partsOf(box);
  const { key } = event;
  if (menu.hidden) {
    if (key !== 'ArrowDown' && key !== 'ArrowUp') return;
    setOpen(box, key === 'ArrowDown' ? 'first' : 'last');
  } else if (key === 'Escape' || key === 'Tab') {
    button.focus();
    setOpen(box, null);
    // From the button, the browser itself goes on to the next or the previous control.
    if (key === 'Tab') return;
  } else {
    const now = items.indexOf(event.target as HTMLElement);
    const next = { ArrowDown: now + 1, ArrowUp: now - 1, Home: 0, End: -1 }[key];
    if (next === undefined) return;
    items.at(next === items.length ? 0 : next)?.focus();
  }
  // The page must not scroll, and Escape must not close the phone menu around the list.
  event.preventDefault();
}

/** True while the list is open. The toolbar draws it again in the same state. */
export const isLanguageMenuOpen = (toolbar: Element): boolean =>
  toolbar.querySelector<HTMLElement>('.lang-menu')?.hidden === false;

/** A press anywhere else closes the list. Returns the function that ends this. */
export function closeLanguageMenuOutside(toolbar: Element): () => void {
  const onPress = (event: Event): void => {
    const box = toolbar.querySelector('.lang');
    if (box && !box.contains(event.target as Node)) setOpen(box, null);
  };
  document.addEventListener('pointerdown', onPress);
  return () => document.removeEventListener('pointerdown', onPress);
}
