// SPDX-License-Identifier: GPL-3.0-or-later
// The windows for the filters, the sources and the comparison. app.ts keeps the state: it passes
// it in when a window opens, and tells the open window what has changed. A window keeps its language:
// app.ts closes the windows before it changes the language.
import type { Snapshot, Trip } from '../contract/types';
import type { Translator } from '../i18n';
import { openDialog } from './dialog';
import { originField, originPrivacy, type OriginChoice } from './distance';
import { h, icon, replaceContent } from './dom';
import { renderFilters, type FilterActions } from './filters';
import { renderCompare, renderSources } from './info';
import { lastError } from './report';
import type { Settings } from './settings';

interface OpenWindow {
  /** The line for messages. The window covers the toast. */
  status: HTMLElement;
}

export interface FilterWindow extends OpenWindow {
  /** The button that closes the window says how many places the list shows. */
  showDone(text: string): void;
  showOrigin(origin: OriginChoice): void;
}

export interface FilterWindowModel {
  tr: Translator;
  /** The settings of the page themselves, no copy: after "reset" the form reads them again. */
  settings: Settings;
  origin: OriginChoice;
  done: string;
}

export interface FilterWindowActions extends FilterActions {
  origin(choice: OriginChoice): void;
  reset(): void;
  closed(): void;
}

export function openFilterWindow(
  { tr, settings, origin, done }: FilterWindowModel,
  actions: FilterWindowActions,
): FilterWindow {
  const startBox = h('div', {});
  const showOrigin = (chosen: OriginChoice): void => {
    const field = originField(tr, chosen, 'filter-origin', actions.origin);
    replaceContent(startBox, field, originPrivacy(tr, chosen));
  };
  showOrigin(origin);
  const status = h('p', {
    class: 'muted',
    attrs: { role: 'status', 'data-testid': 'origin-status' },
  });
  const start = h('div', {}, startBox, status);
  const doneButton = h(
    'button',
    {
      class: 'button primary filter-done',
      attrs: { type: 'button', 'data-testid': 'filter-done' },
      on: { click: () => dialog.close() },
    },
    done,
  );
  const form = h('div', { class: 'form' }, ...renderFilters(tr, settings, actions, start));
  const dialog = openDialog(
    tr,
    { title: tr.t('filters.title'), testid: 'filters', shape: 'side', onClose: actions.closed },
    [form],
    [
      h(
        'button',
        {
          class: 'button',
          attrs: { type: 'button', 'data-testid': 'filter-reset' },
          on: {
            click: () => {
              actions.reset();
              form.replaceChildren(
                ...renderFilters(tr, settings, actions, start).filter(
                  (part) => part instanceof Node,
                ),
              );
            },
          },
        },
        tr.t('filters.reset'),
      ),
      doneButton,
    ],
  );
  return {
    status,
    // The same element stays: a new one would lose the focus and a tap that has begun.
    showDone: (text) => (doneButton.textContent = text),
    showOrigin,
  };
}

export interface SourceWindow extends OpenWindow {
  show(snapshot: Snapshot): void;
}

export interface SourceWindowActions {
  clearCache(): void;
  refresh(): void;
  closed(): void;
}

export function openSourceWindow(
  tr: Translator,
  snapshot: Snapshot,
  actions: SourceWindowActions,
): SourceWindow {
  const list = h('div', {}, ...renderSources(tr, snapshot, lastError()));
  const status = h('p', {
    class: 'dialog-message',
    attrs: { role: 'status', 'data-testid': 'source-status' },
  });
  openDialog(
    tr,
    {
      title: tr.t('sources.title'),
      testid: 'source-panel',
      shape: 'side',
      onClose: actions.closed,
    },
    [list],
    [
      status,
      h(
        'button',
        {
          class: 'button',
          attrs: {
            type: 'button',
            'data-testid': 'clear-cache',
            'data-tip': tr.t('sources.clear.tip'),
          },
          on: { click: actions.clearCache },
        },
        tr.t('sources.clear'),
      ),
      h(
        'button',
        {
          class: 'button primary',
          attrs: { type: 'button', 'data-testid': 'source-refresh' },
          on: { click: actions.refresh },
        },
        icon('refresh', 16),
        tr.t('tool.refresh'),
      ),
    ],
  );
  return {
    status,
    show: (next) => replaceContent(list, ...renderSources(tr, next, lastError())),
  };
}

export function openCompareWindow(
  tr: Translator,
  trips: Trip[],
  now: Date,
  onClose: () => void,
): void {
  openDialog(
    tr,
    { title: tr.t('compare.title'), testid: 'compare-dialog', shape: 'wide', onClose },
    renderCompare(tr, trips, now),
  );
}
