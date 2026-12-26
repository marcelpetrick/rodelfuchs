// SPDX-License-Identifier: GPL-3.0-or-later
import type { Family, Filters } from '../contract/types';
import { DEFAULT_FILTERS } from '../domain';
import type { Translator } from '../i18n';
import { h, hiddenText, icon, type Child } from './dom';
import { COUNTRIES, MAX_ADULTS, MAX_AGE, MAX_CHILDREN, type Settings } from './settings';

export interface FilterActions {
  filters(change: Partial<Filters>): void;
  family(family: Family): void;
}

const PRICES = [0, 1000, 2000, 4000, 6000, 10000];
const DISTANCES = [40, 60, 80, 100, 150];

/** How many filters differ from the start. The family is no filter. */
export function countFilters(filters: Filters): number {
  // The order of the countries does not matter.
  const plain = (value: unknown): string => String([value].flat().sort());
  return (Object.keys(DEFAULT_FILTERS) as (keyof Filters)[]).filter(
    (key) => plain(filters[key]) !== plain(DEFAULT_FILTERS[key]),
  ).length;
}

function radios<T extends string>(
  name: string,
  legend: string,
  options: [T, string][],
  current: T,
  onChange: (value: T) => void,
): HTMLElement {
  return h(
    'fieldset',
    { class: 'segments', attrs: { 'data-testid': `filter-${name}` } },
    h('legend', {}, legend),
    h(
      'div',
      {},
      ...options.map(([value, label]) =>
        h(
          'label',
          {},
          h('input', {
            attrs: { type: 'radio', name, value, checked: value === current },
            on: { change: () => onChange(value) },
          }),
          h('span', {}, label),
        ),
      ),
    ),
  );
}

export function toggle(
  label: string,
  checked: boolean,
  testid: string,
  onChange: (checked: boolean) => void,
  tip?: string,
): HTMLElement {
  return h(
    'label',
    { class: 'toggle' },
    h('input', {
      attrs: { type: 'checkbox', checked, 'data-testid': testid, 'data-tip': tip, role: 'switch' },
      on: { change: (event) => onChange((event.target as HTMLInputElement).checked) },
    }),
    h('span', {}, label),
  );
}

function limits(
  tr: Translator,
  testid: string,
  label: string,
  options: number[],
  current: number | null,
  text: (value: number) => string,
  onChange: (value: number | null) => void,
): HTMLElement {
  // A shared address can hold a value that is not in the list.
  const values = [...new Set(current === null ? options : [...options, current])].sort(
    (a, b) => a - b,
  );
  return h(
    'label',
    { class: 'field' },
    h('span', {}, label),
    h(
      'select',
      {
        attrs: { 'data-testid': testid },
        on: {
          change: (event) => {
            const { value } = event.target as HTMLSelectElement;
            onChange(value === '' ? null : Number(value));
          },
        },
      },
      h('option', { attrs: { value: '', selected: current === null } }, tr.t('filters.any')),
      ...values.map((value) =>
        h('option', { attrs: { value, selected: value === current } }, text(value)),
      ),
    ),
  );
}

function familyFields(
  tr: Translator,
  family: Family,
  change: (family: Family, focus: string) => void,
): HTMLElement {
  const { adults, childAges } = family;
  const step = (name: 'less' | 'more', delta: number, disabled: boolean): HTMLElement =>
    h(
      'button',
      {
        class: 'icon-button step',
        attrs: { type: 'button', disabled, 'data-testid': `adults-${name}`, 'data-focus': name },
        on: { click: () => change({ adults: adults + delta, childAges }, name) },
      },
      delta < 0 ? '−' : '+',
      hiddenText(tr.t(`filters.${name}`)),
    );
  return h(
    'fieldset',
    { class: 'family', attrs: { 'data-testid': 'family' } },
    h('legend', {}, tr.t('filters.family')),
    h(
      'div',
      { class: 'field' },
      h('span', {}, tr.t('filters.adults')),
      h(
        'span',
        { class: 'stepper' },
        step('less', -1, adults <= 1),
        h('output', { attrs: { 'data-testid': 'adults' } }, String(adults)),
        step('more', 1, adults >= MAX_ADULTS),
      ),
    ),
    ...childAges.map((age, index) =>
      h(
        'div',
        { class: 'field' },
        h(
          'label',
          { attrs: { for: `child-${index}` } },
          tr.t('filters.childAge', { n: index + 1 }),
        ),
        h(
          'span',
          { class: 'stepper' },
          h(
            'select',
            {
              attrs: {
                id: `child-${index}`,
                'data-testid': 'child-age',
                'data-focus': `child-${index}`,
              },
              on: {
                change: (event) => {
                  const next = [...childAges];
                  next[index] = Number((event.target as HTMLSelectElement).value);
                  change({ adults, childAges: next }, `child-${index}`);
                },
              },
            },
            ...Array.from({ length: MAX_AGE + 1 }, (_, value) =>
              h('option', { attrs: { value, selected: value === age } }, String(value)),
            ),
          ),
          h(
            'button',
            {
              class: 'icon-button step',
              attrs: { type: 'button', 'data-testid': 'remove-child' },
              on: {
                click: () =>
                  change({ adults, childAges: childAges.toSpliced(index, 1) }, 'add-child'),
              },
            },
            icon('close', 16),
            hiddenText(tr.t('filters.removeChild', { n: index + 1 })),
          ),
        ),
      ),
    ),
    h(
      'button',
      {
        class: 'chip',
        attrs: {
          type: 'button',
          disabled: childAges.length >= MAX_CHILDREN,
          'data-testid': 'add-child',
          'data-focus': 'add-child',
        },
        on: { click: () => change({ adults, childAges: [...childAges, 6] }, 'add-child') },
      },
      `+ ${tr.t('filters.addChild')}`,
    ),
  );
}

/**
 * The form writes each change at once, so the list and the map follow live.
 * start = the field for the start point. It stands beside the distance.
 */
export function renderFilters(
  tr: Translator,
  settings: Settings,
  actions: FilterActions,
  start: Child = null,
): Child[] {
  const { filters } = settings;
  const snowText = (cm: number): string => tr.t('filters.minSnow', { cm });
  const snowLabel = h('span', { attrs: { id: 'min-snow-label' } }, snowText(filters.minSnowCm));
  const familyBox = h('div', {});
  const drawFamily = (family: Family, focus?: string): void => {
    familyBox.replaceChildren(
      familyFields(tr, family, (next, key) => {
        actions.family(next);
        drawFamily(next, key);
      }),
    );
    if (!focus) return;
    // A button at its limit is inactive and takes no focus.
    const active = 'button:enabled, select:enabled';
    const same = [...familyBox.querySelectorAll<HTMLElement>(active)];
    (same.find((element) => element.dataset['focus'] === focus) ?? same[0])?.focus();
  };
  drawFamily(settings.family);
  let countries = filters.countries;

  return [
    familyBox,
    h(
      'label',
      { class: 'range' },
      snowLabel,
      h('input', {
        attrs: {
          type: 'range',
          min: 0,
          max: 100,
          step: 5,
          value: Math.min(100, filters.minSnowCm),
          'data-testid': 'filter-snow',
        },
        on: {
          input: (event) => {
            const minSnowCm = Number((event.target as HTMLInputElement).value);
            snowLabel.textContent = snowText(minSnowCm);
            actions.filters({ minSnowCm });
          },
        },
      }),
    ),
    radios(
      'snow-mode',
      tr.t('filters.snowMode'),
      [
        ['strict', tr.t('filters.strict')],
        ['estimated', tr.t('filters.estimated')],
      ],
      filters.snowMode,
      (snowMode) => actions.filters({ snowMode }),
    ),
    h(
      'div',
      { class: 'toggles' },
      ...(['openOnly', 'ownSledOnly', 'familyOnly', 'snowingNow', 'freshSnow'] as const).map(
        (key) =>
          toggle(tr.t(`filters.${key}`), filters[key], `filter-${key}`, (checked) =>
            actions.filters({ [key]: checked }),
          ),
      ),
    ),
    limits(
      tr,
      'filter-price',
      tr.t('filters.maxPrice'),
      PRICES,
      filters.maxPriceCents,
      (value) => (value === 0 ? tr.t('price.free') : tr.euro(value)),
      (maxPriceCents) => actions.filters({ maxPriceCents }),
    ),
    limits(
      tr,
      'filter-distance',
      tr.t('filters.maxDistance'),
      DISTANCES,
      filters.maxDistanceKm,
      (value) => `${tr.number(value)} km`,
      (maxDistanceKm) => actions.filters({ maxDistanceKm }),
    ),
    start,
    h(
      'fieldset',
      { class: 'toggles', attrs: { 'data-testid': 'filter-countries' } },
      h('legend', {}, tr.t('filters.countries')),
      ...COUNTRIES.map((country) =>
        toggle(
          tr.t(`country.${country}`),
          countries.includes(country),
          `filter-country-${country}`,
          (checked) => {
            countries = COUNTRIES.filter((entry) =>
              entry === country ? checked : countries.includes(entry),
            );
            actions.filters({ countries });
          },
        ),
      ),
    ),
    radios(
      'cost',
      tr.t('filters.cost'),
      [
        ['all', tr.t('filters.all')],
        ['free', tr.t('quick.free')],
        ['paid', tr.t('quick.paid')],
      ],
      filters.cost,
      (cost) => actions.filters({ cost }),
    ),
    radios(
      'category',
      tr.t('filters.category'),
      [
        ['all', tr.t('filters.all')],
        ['official', tr.t('quick.official')],
        ['local-tip', tr.t('quick.local-tip')],
        ['mapped', tr.t('quick.mapped')],
      ],
      filters.category,
      (category) => actions.filters({ category }),
    ),
    h(
      'div',
      { class: 'toggles' },
      ...(['smallChildren', 'recommended'] as const).map((key) =>
        toggle(tr.t(`quick.${key}`), filters[key], `filter-${key}`, (checked) =>
          actions.filters({ [key]: checked }),
        ),
      ),
    ),
    radios(
      'kind',
      tr.t('filters.kind'),
      (['all', 'hill', 'trail'] as const).map((kind) => [kind, tr.t(`kind.${kind}`)]),
      filters.kind,
      (kind) => actions.filters({ kind }),
    ),
    radios(
      'access',
      tr.t('filters.access'),
      (['all', 'walk', 'lift'] as const).map((access) => [
        access,
        tr.t(`filters.access.${access}`),
      ]),
      filters.access,
      (access) => actions.filters({ access }),
    ),
  ];
}
