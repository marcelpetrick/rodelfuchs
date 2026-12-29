// SPDX-License-Identifier: GPL-3.0-or-later
// The bar at the top: brand, state of the sources, tools, and the menu that holds them on a phone.
import type { Filters, Snapshot, UiLang } from '../contract/types';
import type { TextKey, Translator } from '../i18n';
import { h, icon, redraw } from './dom';
import { countFilters } from './filters';
import type { IconName } from './icons';
import { isLanguageMenuOpen, renderLanguageMenu } from './language-menu';
import { closeMenu, isMenuOpen, setMenu, toggleMenu } from './menu';
import type { ThemeChoice } from './settings';

export interface ToolbarState {
  tr: Translator;
  snapshot: Snapshot;
  filters: Filters;
  theme: ThemeChoice;
  snowing: boolean;
  measuring: boolean;
  /** When the data was loaded, in words. */
  updated: string;
  /** How many sources do not work. */
  failed: number;
}

/** What the tools do. The page owns the state, the bar only asks. */
export interface ToolbarActions {
  help(): void;
  language(lang: UiLang): void;
  refresh(): void;
  theme(next: ThemeChoice): void;
  fit(): void;
  home(): void;
  share(): void;
  about(): void;
  filters(): void;
  sources(): void;
  measure(): void;
  snowfall(): void;
}

const THEMES: Record<ThemeChoice, { next: ThemeChoice; icon: IconName }> = {
  system: { next: 'light', icon: 'auto' },
  light: { next: 'dark', icon: 'sun' },
  dark: { next: 'system', icon: 'moon' },
};

function toolButton(
  tr: Translator,
  name: IconName,
  label: string,
  tip: TextKey,
  testid: string,
  onClick: () => void,
  attrs: Record<string, string> = {},
  className = '',
): HTMLElement {
  return h(
    'button',
    {
      class: `tool ${className}`,
      attrs: {
        type: 'button',
        'data-testid': testid,
        'data-focus': testid,
        'data-tip': tr.t(tip),
        ...attrs,
      },
      on: { click: onClick },
    },
    icon(name),
    h('span', {}, label),
  );
}

type Rest = Parameters<typeof toolButton> extends [Translator, ...infer R] ? R : never;

export function renderToolbar(
  header: HTMLElement,
  { tr, snapshot, filters, theme, snowing, measuring, updated, failed }: ToolbarState,
  actions: ToolbarActions,
): void {
  const tool = (...args: Rest): HTMLElement => toolButton(tr, ...args);
  const ok = snapshot.sources.filter((source) => source.status === 'ok').length;
  const total = snapshot.sources.length;
  const progress =
    total > 0 ? tr.t('progress.sources', { ok, total, count: total }) : tr.t('progress.loading');
  // Everything is there: now the age of the data says more than the number of sources.
  const loadedAt = total > 0 && ok === total && !snapshot.loading && snapshot.lastSuccessAt;
  const count = { attrs: { 'data-testid': 'progress' } };
  const failure = failed > 0 && tr.t('progress.failed', { count: failed });
  const trouble = snapshot.online ? failure : tr.t('progress.offline');
  const loaded = loadedAt && [
    tr.t('progress.loaded'),
    ' ',
    h('span', { class: 'time' }, tr.dateTime(loadedAt)),
  ];
  // The sign stands inside the words: a phone has no room for one beside them.
  const news = trouble ? [icon('warn', 13), trouble] : loaded;
  const chip = news
    ? [h('b', {}, ...news), h('small', count, progress)]
    : [h('b', count, progress), h('small', {}, updated)];
  const active = countFilters(filters);
  const look = THEMES[theme];
  /** The map shows the answer, so the menu must not lie on it. */
  const onMap = (action: () => void) => (): void => {
    closeMenu(header);
    action();
  };
  const wasOpen = isMenuOpen(header.querySelector<HTMLElement>('.more'));
  const more = h(
    'div',
    { class: 'more', attrs: { id: 'more', popover: 'auto', 'data-testid': 'more' } },
    tool('help', tr.t('tool.help'), 'tool.help.tip', 'help', actions.help),
    renderLanguageMenu(tr, isLanguageMenuOpen(header), actions.language),
    tool('refresh', tr.t('tool.refresh'), 'tool.refresh.tip', 'refresh', actions.refresh),
    tool(
      look.icon,
      tr.t('tool.theme', { name: tr.t(`theme.${theme}`) }),
      'tool.theme.tip',
      'theme-switch',
      () => actions.theme(look.next),
      { 'data-theme-choice': theme },
    ),
    tool('fit', tr.t('tool.fit'), 'tool.fit.tip', 'fit', onMap(actions.fit)),
    tool('home', tr.t('tool.home'), 'tool.home.tip', 'home', onMap(actions.home)),
    tool('share', tr.t('tool.share'), 'tool.share.tip', 'share', actions.share),
    tool('print', tr.t('tool.print'), 'tool.print.tip', 'print', () => window.print()),
    tool('info', tr.t('tool.about'), 'tool.about.tip', 'about', actions.about),
    // The last one, because it is only decoration (D-006) and no tool for the snow.
    tool('flake', tr.t('tool.snowfall'), 'tool.snowfall.tip', 'snowfall-switch', actions.snowfall, {
      role: 'switch',
      'aria-checked': String(snowing),
    }),
  );
  const filterTool = tool(
    'filter',
    tr.t('tool.filters'),
    'tool.filters.tip',
    'filters-open',
    actions.filters,
    {},
    'is-main',
  );
  if (active > 0) {
    filterTool.append(h('b', { class: 'filter-count' }, String(active)));
    filterTool.setAttribute(
      'aria-label',
      `${tr.t('tool.filters')}, ${tr.t('filters.active', { count: active })}`,
    );
  }
  const children = [
    h(
      'div',
      { class: 'brand' },
      h('img', { attrs: { src: './favicon.svg', alt: '', width: 40, height: 40 } }),
      h(
        'div',
        {},
        h('h1', {}, tr.t('app.title')),
        h('p', { class: 'tagline' }, tr.t('app.tagline')),
      ),
    ),
    h(
      'button',
      {
        class: `progress${snapshot.loading ? ' is-loading' : ''}${trouble ? ' has-failed' : ''}`,
        attrs: {
          type: 'button',
          'data-testid': 'sources',
          'data-focus': 'sources',
          'data-tip': tr.t('tool.sources.tip'),
        },
        on: { click: actions.sources },
      },
      !trouble && icon('database', 16),
      h('span', {}, ...chip),
    ),
    h(
      'nav',
      { class: 'tools', attrs: { 'aria-label': tr.t('tool.menu') } },
      filterTool,
      tool(
        'ruler',
        tr.t('tool.distance'),
        'tool.distance.tip',
        'distance-tool',
        actions.measure,
        { 'aria-pressed': String(measuring) },
        'is-main',
      ),
      tool(
        'menu',
        tr.t('tool.menu'),
        'tool.menu.tip',
        'menu',
        () => toggleMenu(more),
        { popovertarget: 'more' },
        'menu-button',
      ),
      more,
    ),
  ];
  // The menu opens first: a control in a closed menu takes no focus.
  redraw(header, children, () => {
    if (wasOpen) setMenu(more, true);
  });
}
