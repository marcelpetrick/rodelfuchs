// SPDX-License-Identifier: GPL-3.0-or-later
// The distance tool in words: the start point, the result, and what the number does not say.
import type { Translator } from '../i18n';
import { h, hiddenText, icon, replaceContent, type Child } from './dom';
import type { OriginPreset } from './settings';

/** "me" is the position of the visitor. It is never stored. */
export type OriginChoice = OriginPreset | 'me';

export interface DistanceState {
  origin: OriginChoice;
  /** The distance in words; null = no target yet. */
  km: string | null;
  /** null = a point on the map without a name. */
  targetName: string | null;
}

export function originField(
  tr: Translator,
  origin: OriginChoice,
  testid: string,
  choose: (choice: OriginChoice) => void,
): HTMLElement {
  return h(
    'label',
    { class: 'field' },
    h('span', {}, tr.t('distance.origin')),
    h(
      'select',
      {
        attrs: { 'data-testid': testid, 'data-focus': testid },
        on: {
          change: (event) => choose((event.target as HTMLSelectElement).value as OriginChoice),
        },
      },
      ...(['munich', 'trudering', 'me'] as const).map((choice) =>
        h(
          'option',
          { attrs: { value: choice, selected: choice === origin } },
          tr.t(`origin.${choice}`),
        ),
      ),
    ),
  );
}

export const originPrivacy = (tr: Translator, origin: OriginChoice): Child =>
  origin === 'me' && h('p', { class: 'muted' }, tr.t('distance.privacy'));

export function renderDistancePanel(
  box: HTMLElement,
  tr: Translator,
  state: DistanceState,
  actions: { close(): void; origin(choice: OriginChoice): void },
): void {
  const { origin, km, targetName } = state;
  replaceContent(
    box,
    h(
      'div',
      { class: 'distance-head' },
      h('strong', {}, tr.t('distance.title')),
      h(
        'button',
        {
          class: 'icon-button',
          attrs: { type: 'button', 'data-testid': 'distance-close', 'data-focus': 'close' },
          on: { click: actions.close },
        },
        icon('close', 18),
        hiddenText(tr.t('app.close')),
      ),
    ),
    originField(tr, origin, 'origin', actions.origin),
    h(
      'div',
      { attrs: { 'aria-live': 'polite', 'data-testid': 'distance-result' } },
      km !== null
        ? h(
            'p',
            { class: 'distance-value' },
            h('strong', {}, tr.t('distance.result', { km })),
            h(
              'span',
              {},
              tr.t('distance.fromTo', {
                origin: tr.t(`origin.${origin}`),
                target: targetName ?? tr.t('distance.point'),
              }),
            ),
          )
        : h('p', {}, tr.t('distance.hint')),
    ),
    h('p', { class: 'muted' }, tr.t('distance.notDriving')),
    originPrivacy(tr, origin),
  );
}
