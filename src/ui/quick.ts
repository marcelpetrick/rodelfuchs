// SPDX-License-Identifier: GPL-3.0-or-later
import type { Filters, Trip } from '../contract/types';
import { MIN_RECOMMENDATIONS } from '../domain';
import type { Translator } from '../i18n';
import { h, icon, isSeen } from './dom';
import { countFilters } from './filters';
import type { IconName } from './icons';
import { isByKeyboard } from './input';
import type { Settings } from './settings';

interface QuickFilter {
  id: 'free' | 'paid' | 'official' | 'local-tip' | 'mapped' | 'smallChildren' | 'recommended';
  icon: IconName;
  on: Partial<Filters>;
  off: Partial<Filters>;
  matches(trip: Trip): boolean;
}

/** A visit without paying is possible. An extra such as the lift may cost money. */
export const isFree = ({ price }: Trip): boolean =>
  price.kind === 'free' || (price.kind === 'known' && price.minCents === 0);

const QUICK_FILTERS: readonly QuickFilter[] = [
  {
    id: 'free',
    icon: 'tag',
    on: { cost: 'free' },
    off: { cost: 'all' },
    matches: isFree,
  },
  {
    id: 'smallChildren',
    icon: 'child',
    on: { smallChildren: true },
    off: { smallChildren: false },
    matches: ({ destination }) => destination.smallChildrenUrl !== null,
  },
  {
    id: 'local-tip',
    icon: 'heart',
    on: { category: 'local-tip' },
    off: { category: 'all' },
    matches: ({ destination }) => destination.category === 'local-tip',
  },
  {
    id: 'recommended',
    icon: 'thumb',
    on: { recommended: true },
    off: { recommended: false },
    matches: ({ destination }) => destination.recommendations.length >= MIN_RECOMMENDATIONS,
  },
  {
    id: 'official',
    icon: 'flag',
    on: { category: 'official' },
    off: { category: 'all' },
    matches: ({ destination }) => destination.category === 'official',
  },
  {
    id: 'paid',
    icon: 'euro',
    on: { cost: 'paid' },
    off: { cost: 'all' },
    matches: ({ price }) => price.minCents !== null && price.minCents > 0,
  },
  {
    id: 'mapped',
    icon: 'pin',
    on: { category: 'mapped' },
    off: { category: 'all' },
    matches: ({ destination }) => destination.category === 'mapped',
  },
];

const isOn = (filters: Filters, { on }: QuickFilter): boolean =>
  Object.entries(on).every(([key, value]) => filters[key as keyof Filters] === value);

/** The change that takes back every quick filter that is on. */
export function clearChoice(filters: Filters): Partial<Filters> {
  const active = QUICK_FILTERS.filter((filter) => isOn(filters, filter));
  return Object.assign({}, ...active.map(({ off }) => off)) as Partial<Filters>;
}

/**
 * Says how many places the choice hides, and takes the choice back. "reset" also takes back what
 * the quick filters do not show.
 */
export function renderChoice(
  tr: Translator,
  { filters, onlyFavourites }: Settings,
  hidden: number,
  change: (change: Partial<Filters>) => void,
  reset: () => void,
): HTMLElement | null {
  const active = QUICK_FILTERS.filter((filter) => isOn(filters, filter));
  if (hidden === 0 && active.length === 0) return null;
  const others = onlyFavourites || countFilters({ ...filters, ...clearChoice(filters) }) > 0;
  return h(
    'p',
    { class: 'choice muted' },
    hidden > 0 &&
      h(
        'span',
        { attrs: { 'data-testid': 'list-hidden' } },
        tr.t('list.hidden', { count: hidden }),
      ),
    active.length > 0 &&
      h(
        'button',
        {
          class: 'chip',
          attrs: { type: 'button', 'data-testid': 'quick-clear', 'data-focus': 'quick-clear' },
          on: {
            click: () => change(clearChoice(filters)),
          },
        },
        icon('close', 16),
        tr.t('quick.clear'),
      ),
    hidden > 0 &&
      others &&
      h(
        'button',
        {
          class: 'chip',
          attrs: { type: 'button', 'data-testid': 'list-reset', 'data-focus': 'list-reset' },
          on: { click: reset },
        },
        tr.t('filters.reset'),
      ),
  );
}

/** One tap filters above the list. The number says how many places have the property. */
export function renderQuickFilters(
  tr: Translator,
  filters: Filters,
  trips: Trip[],
  change: (change: Partial<Filters>) => void,
): HTMLElement {
  return h(
    'div',
    {
      class: 'quick',
      attrs: { role: 'group', 'aria-label': tr.t('quick.title'), 'data-testid': 'quick' },
      on: {
        // A browser is content with half a button at the edge of the row.
        focusin: ({ target }) => {
          const chip = target as HTMLElement;
          if (isByKeyboard() && isSeen(chip)) chip.scrollIntoView({ block: 'nearest' });
        },
      },
    },
    ...QUICK_FILTERS.map((filter) => {
      const pressed = isOn(filters, filter);
      return h(
        'button',
        {
          class: `chip quick-${filter.id}`,
          attrs: {
            type: 'button',
            'aria-pressed': String(pressed),
            'data-testid': `quick-${filter.id}`,
            'data-focus': `quick-${filter.id}`,
          },
          on: { click: () => change(pressed ? filter.off : filter.on) },
        },
        icon(filter.icon, 16),
        tr.t(`quick.${filter.id}`),
        h('span', { class: 'count' }, String(trips.filter((trip) => filter.matches(trip)).length)),
      );
    }),
  );
}
