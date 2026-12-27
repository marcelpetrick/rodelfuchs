// SPDX-License-Identifier: GPL-3.0-or-later
import type { Translator } from '../i18n';
import { h, hiddenText, icon, restoreFocus, type Child } from './dom';
import { isByKeyboard } from './input';

export interface DialogOptions {
  title: string;
  testid: string;
  /** "side" keeps the map in view on wide screens. */
  shape?: 'side' | 'wide';
  onClose?: () => void;
}

/**
 * Opens a modal window. The browser traps the focus, closes on Escape and restores the focus. When
 * a redraw has replaced the control that opened the window, its new version gets the focus.
 */
export function openDialog(
  tr: Translator,
  options: DialogOptions,
  body: Child[],
  footer: Child[] = [],
): HTMLDialogElement {
  const key = document.querySelector<HTMLElement>(':focus')?.dataset['focus'];
  const titleId = `${options.testid}-title`;
  const dialog = h(
    'dialog',
    {
      class: `dialog dialog-${options.shape ?? 'normal'}`,
      attrs: { 'data-testid': options.testid, 'aria-labelledby': titleId },
    },
    h(
      'header',
      { class: 'dialog-head' },
      h('h2', { attrs: { id: titleId } }, options.title),
      h(
        'button',
        {
          class: 'icon-button',
          attrs: { type: 'button', 'data-testid': 'dialog-close', 'data-tip': tr.t('app.close') },
          on: { click: () => dialog.close() },
        },
        icon('close'),
        hiddenText(tr.t('app.close')),
      ),
    ),
    h('div', { class: 'dialog-body' }, ...body),
    footer.length > 0 && h('footer', { class: 'dialog-foot' }, ...footer),
  );
  dialog.addEventListener('close', () => {
    dialog.remove();
    options.onClose?.();
    if (document.activeElement === document.body) restoreFocus(document, key, isByKeyboard());
  });
  // A press on the dimmed area hits the dialog element itself, not its content.
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}
