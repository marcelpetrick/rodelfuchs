// SPDX-License-Identifier: GPL-3.0-or-later
import type { Filters, ReasonCode, Trip } from '../contract/types';
import { isExcluded, MIN_RECOMMENDATIONS } from '../domain';
import type { Translator } from '../i18n';
import { h, hiddenText, icon, type Child } from './dom';
import { depthText, kmText, priceText, statusView, weatherView } from './format';
import { renderChoice, renderQuickFilters } from './quick';
import { SORT_KEYS, type Settings } from './settings';

export interface ListModel {
  tr: Translator;
  settings: Settings;
  trips: Trip[];
  originName: string;
  selectedId: string | null;
  loading: boolean;
}

export interface ListActions {
  select(id: string): void;
  favourite(id: string): void;
  openFilters(): void;
  filters(change: Partial<Filters>): void;
  sort(key: string): void;
  onlyFavourites(on: boolean): void;
}

export function statusBadge(tr: Translator, trip: Trip): HTMLElement {
  const view = statusView(tr, trip);
  return h('span', { class: `status tone-${view.tone}` }, icon(view.icon, 14), view.text);
}

export function reasonChips(tr: Translator, reasons: ReasonCode[]): HTMLElement {
  return h(
    'ul',
    { class: 'reasons' },
    ...reasons.map((reason) => h('li', {}, tr.t(`reason.${reason}`))),
  );
}

/** Coloured labels: local tip, good for small children, recommended more than once. */
export function tipBadges(tr: Translator, { destination }: Trip): HTMLElement | null {
  const { category, smallChildrenUrl, recommendations } = destination;
  const badges = [
    category === 'local-tip' &&
      h('li', { class: 'tip-local' }, icon('heart', 13), tr.t('quick.local-tip')),
    category === 'mapped' &&
      h('li', { class: 'tip-mapped' }, icon('pin', 13), tr.t('mapped.badge')),
    smallChildrenUrl !== null &&
      h('li', { class: 'tip-children' }, icon('child', 13), tr.t('quick.smallChildren')),
    recommendations.length >= MIN_RECOMMENDATIONS &&
      h(
        'li',
        { class: 'tip-count' },
        icon('thumb', 13),
        tr.t('tips.badge', { count: recommendations.length }),
      ),
  ].filter((badge) => badge !== false);
  return badges.length === 0 ? null : h('ul', { class: 'tips' }, ...badges);
}

export function starButton(
  tr: Translator,
  trip: Trip,
  settings: Settings,
  onClick: () => void,
): HTMLElement {
  return h(
    'button',
    {
      class: 'icon-button star',
      attrs: {
        type: 'button',
        'aria-pressed': String(settings.favourites.includes(trip.destination.id)),
        'data-tip': tr.t('detail.favourite'),
        'data-focus': `star-${trip.destination.id}`,
      },
      on: { click: onClick },
    },
    icon('star'),
    hiddenText(`${tr.t('detail.favourite')}: ${trip.destination.name}`),
  );
}

function weatherLine(tr: Translator, trip: Trip): Child[] {
  const { weather } = trip;
  if (!weather) return [tr.t('card.noWeather')];
  const view = weatherView(weather.current.weatherCode);
  const temperature = weather.current.temperatureC;
  const fresh = weather.freshSnow24hCm;
  return [
    icon(view.icon, 16),
    [
      temperature === null ? null : tr.temperature(temperature),
      weather.snowingNow ? tr.t('card.snowing') : tr.t(view.key),
      fresh !== null && fresh >= 1 && tr.t('card.fresh', { cm: tr.number(fresh) }),
    ]
      .filter(Boolean)
      .join(' · '),
  ];
}

function card(model: ListModel, trip: Trip, actions: ListActions): HTMLElement {
  const { tr } = model;
  const { destination, snow } = trip;
  return h(
    'li',
    {
      class: `card${destination.id === model.selectedId ? ' is-selected' : ''}`,
      attrs: { 'data-testid': 'card', 'data-id': destination.id },
    },
    h(
      'div',
      { class: 'card-head' },
      h(
        'div',
        { class: 'card-name' },
        h(
          'h4',
          {},
          h(
            'button',
            {
              class: 'card-open',
              attrs: { type: 'button', 'data-focus': `card-${destination.id}` },
              on: { click: () => actions.select(destination.id) },
            },
            destination.name,
          ),
        ),
        h(
          'p',
          { class: 'muted' },
          `${destination.region} · ${tr.t('card.beeline', {
            km: kmText(tr, trip.distanceKm),
            origin: model.originName,
          })}`,
        ),
      ),
      starButton(tr, trip, model.settings, () => actions.favourite(destination.id)),
    ),
    tipBadges(tr, trip),
    h(
      'div',
      { class: 'card-body' },
      h(
        'p',
        { class: 'card-snow' },
        h('strong', {}, depthText(tr, snow.depthCm, snow.evidence)),
        h(
          'span',
          {},
          snow.depthCm === null ? tr.t('snow.unknown') : tr.t(`evidence.${snow.evidence}`),
          snow.stale && ` · ${tr.t('time.stale')}`,
        ),
      ),
      h(
        'div',
        { class: 'card-facts' },
        statusBadge(tr, trip),
        h('span', { class: 'fact' }, icon('euro', 16), priceText(tr, trip)),
        h('span', { class: 'fact' }, ...weatherLine(tr, trip)),
      ),
    ),
    trip.reasons.length > 0 && reasonChips(tr, trip.reasons),
  );
}

function mascot(text: string): HTMLElement {
  return h(
    'div',
    { class: 'empty' },
    h('img', { attrs: { src: './mascot.svg', alt: '', width: 96, height: 96 } }),
    h('p', {}, text),
  );
}

export function renderList(model: ListModel, actions: ListActions): HTMLElement[] {
  const { tr, settings } = model;
  const chosen = settings.onlyFavourites
    ? model.trips.filter((trip) => settings.favourites.includes(trip.destination.id))
    : model.trips;
  const trips = chosen.filter((trip) => !isExcluded(trip));
  const hidden = chosen.length - trips.length;
  const pass = trips.filter((trip) => trip.reasons.length === 0);
  const check = trips.filter((trip) => trip.reasons.length > 0);

  const head = h(
    'div',
    { class: 'list-head' },
    h('h2', { attrs: { id: 'list-title', tabindex: -1 } }, tr.t('list.title')),
    h(
      'p',
      { class: 'muted', attrs: { 'data-testid': 'list-count' } },
      tr.t('list.count', { pass: pass.length, check: check.length }),
    ),
    h(
      'div',
      { class: 'list-tools' },
      h(
        'label',
        {},
        h('span', {}, tr.t('list.sort')),
        h(
          'select',
          {
            attrs: { 'data-testid': 'sort', 'data-focus': 'sort' },
            on: { change: (event) => actions.sort((event.target as HTMLSelectElement).value) },
          },
          ...SORT_KEYS.map((key) =>
            h(
              'option',
              { attrs: { value: key, selected: key === settings.sort } },
              tr.t(`sort.${key}`),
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
            'aria-pressed': String(settings.onlyFavourites),
            'data-testid': 'only-favourites',
            'data-focus': 'only-favourites',
          },
          on: { click: () => actions.onlyFavourites(!settings.onlyFavourites) },
        },
        icon('star', 16),
        tr.t('list.favourites'),
      ),
    ),
    renderQuickFilters(tr, settings.filters, model.trips, (change) => actions.filters(change)),
    renderChoice(tr, settings.filters, hidden, (change) => actions.filters(change)),
  );

  if (trips.length === 0) {
    const text =
      hidden > 0
        ? 'list.noMatch'
        : settings.onlyFavourites
          ? 'list.noFavourites'
          : model.loading
            ? 'welcome.loading'
            : 'list.none';
    return [head, mascot(tr.t(text))];
  }

  const group = (title: string, items: Trip[], testid: string, ...intro: Child[]): HTMLElement =>
    h(
      'section',
      { class: 'group', attrs: { 'data-testid': testid } },
      h('h3', {}, title, h('span', { class: 'count' }, String(items.length))),
      ...intro,
      h('ul', { class: 'cards' }, ...items.map((trip) => card(model, trip, actions))),
    );

  const empty = h(
    'div',
    { class: 'notice', attrs: { 'data-testid': 'empty-pass' } },
    h('img', { attrs: { src: './mascot.svg', alt: '', width: 48, height: 48 } }),
    h(
      'div',
      {},
      h('strong', {}, tr.t('list.emptyTitle')),
      h('p', {}, tr.t('list.emptyBody')),
      h(
        'button',
        {
          class: 'button',
          attrs: { type: 'button', 'data-focus': 'empty-filters' },
          on: { click: () => actions.openFilters() },
        },
        tr.t('list.emptyAction'),
      ),
    ),
  );

  return [
    head,
    group(tr.t('list.pass'), pass, 'group-pass', pass.length === 0 && empty),
    check.length > 0 &&
      group(
        tr.t('list.check'),
        check,
        'group-check',
        h('p', { class: 'muted' }, tr.t('list.checkHint')),
      ),
  ].filter((part) => part !== false);
}
