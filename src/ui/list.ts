// SPDX-License-Identifier: GPL-3.0-or-later
import type { Filters, ReasonCode, Trip, Weather } from '../contract/types';
import {
  DEFAULT_FILTERS,
  isExcluded,
  isFresh,
  isTariffFresh,
  MIN_RECOMMENDATIONS,
  WEATHER_MAX_AGE_HOURS,
} from '../domain';
import { dayRain, dayWindow, ENOUGH_SNOW_CM, RAINY_DAY_MM, sortTrips } from '../domain/sort';
import { otherNameFor } from '../domain/place-names';
import { matchesSearch } from '../domain/text';
import { munichHour } from '../domain/time';
import type { Translator } from '../i18n';
import { externalLink, h, hiddenText, icon, type Child } from './dom';
import {
  ageKey,
  WEBSITE_TEXT,
  depthText,
  directionsUrl,
  kmText,
  priceText,
  statusView,
  weatherView,
} from './format';
import { clearChoice, isFree, renderChoice, renderQuickFilters } from './quick';
import { SORT_KEYS, type Settings } from './settings';

/** How many cards are there. It outlives a drawing, so the list keeps its length. */
export interface Paging {
  shown: number;
  /** The control that has the focus, or gets it back. Its card is drawn in any case. */
  keep?: string | undefined;
}

/** What somebody has typed. Without words the list is as if there were no search. */
export interface Search {
  text: string;
  words: string[];
}

export interface ListModel {
  paging: Paging;
  search?: Search;
  /** When the data arrived. Only paper shows it here; the page has it in the toolbar. */
  updated: string;
  tr: Translator;
  settings: Settings;
  trips: Trip[];
  originName: string;
  selectedId: string | null;
  loading: boolean;
  /** True until the first forecast, the first status or the end of the first load. */
  firstLoad?: boolean;
  now: Date;
}

/** The form for a missing place. "About" links to it too. */
const MISSING_PLACE_URL =
  'https://github.com/marcelpetrick/rodelfuchs/issues/new?template=missing-place.yml';
/** An older forecast shows the time when it was loaded. */
const FORECAST_NEW_MS = 3_600_000;
const MAX_ANSWERS = 3;
/** Reasons that a look at the website can settle. */
const TO_CONFIRM: ReadonlySet<ReasonCode> = new Set<ReasonCode>([
  'snow-not-confirmed',
  'status-unknown',
  'status-stale',
  'not-open',
]);
export interface ListActions {
  /** focus = the control that gets the keyboard focus back when the place closes. */
  select(id: string, focus: string): void;
  favourite(id: string): void;
  openFilters(): void;
  /** Opens the choice of the start point. */
  startPoint(): void;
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
    hiddenText(`${tr.t('detail.favourite')}${tr.t('text.colon')}${trip.destination.name}`),
  );
}

/** "geschätzt: Station 11 km entfernt, 202 m höher" */
function evidenceText(tr: Translator, { snow }: Trip): string {
  const { evidence, nearby } = snow;
  if (snow.depthCm === null) return tr.t('snow.unknown');
  if (nearby === null || (evidence !== 'station' && evidence !== 'resort')) {
    return tr.t(`evidence.${evidence}`);
  }
  const from = tr.t(`card.${evidence}`, { km: kmText(tr, nearby.distanceKm) });
  if (nearby.elevationDiffM === null) return from;
  const metres = Math.round(nearby.elevationDiffM);
  const height =
    metres === 0
      ? tr.t('card.sameHeight')
      : tr.t(metres > 0 ? 'card.higher' : 'card.lower', { m: tr.number(Math.abs(metres)) });
  return `${from}, ${height}`;
}

function rainChip(tr: Translator, trip: Trip, now: Date): HTMLElement | null {
  const rain = dayRain(trip.weather, now);
  if (rain === null || rain.mm < RAINY_DAY_MM) return null;
  return h('p', { class: 'rain-chip' }, icon('rain', 14), tr.t(`card.rain.${rain.day}`));
}

/** Only for a forecast from the cache that is older than one hour. */
function forecastTime(tr: Translator, { weather }: Trip, now: Date): HTMLElement | null {
  if (weather === null || now.getTime() - Date.parse(weather.fetchedAt) <= FORECAST_NEW_MS) {
    return null;
  }
  return h(
    'span',
    { class: 'muted' },
    tr.t('card.forecastTime', { time: tr.dateTime(weather.fetchedAt) }),
  );
}

const isEstimated = ({ snow }: Trip): boolean =>
  snow.evidence !== 'direct' && snow.evidence !== 'trail-report';

/** Confirmed sled and family, enough snow by an estimate, and nothing that speaks against it. */
function worthALook(trip: Trip): boolean {
  const { destination, snow, status, reasons } = trip;
  return (
    destination.category !== 'mapped' &&
    status !== 'closed' &&
    snow.depthCm !== null &&
    Math.round(snow.depthCm) >= ENOUGH_SNOW_CM &&
    !snow.stale &&
    destination.ownSledAllowed.value === true &&
    destination.familySuitable.value === true &&
    reasons.every((reason) => TO_CONFIRM.has(reason))
  );
}

/** The price for the family, or that it is unknown. */
function priceFact(tr: Translator, trip: Trip, now: Date): HTMLElement {
  return h(
    'span',
    { class: 'fact' },
    icon('euro', 16),
    priceText(tr, trip),
    trip.price.kind !== 'unknown' &&
      !isTariffFresh(trip.destination, now) &&
      h('span', { class: 'stale' }, tr.t('time.stale')),
  );
}

/** Says why the search found this place, when the card does not show the searched word. */
function otherNameNote({ tr, search }: ListModel, { destination }: Trip): HTMLElement | null {
  const { country, name, region } = destination;
  const found = otherNameFor(search?.words ?? [], country, name, region);
  return (
    found &&
    h(
      'p',
      { class: 'muted', attrs: { 'data-testid': 'other-name' } },
      tr.t('search.otherName', { name: found.name, other: found.other }),
    )
  );
}

function answerRow(model: ListModel, trip: Trip, actions: ListActions): HTMLElement {
  const { tr, now } = model;
  const { destination, snow, status } = trip;
  const { day } = dayWindow(now);
  const focus = `answer-${destination.id}`;
  const rain = dayRain(trip.weather, now);
  const missing = [
    // "Open" is a word about today.
    (status !== 'open' || day === 'tomorrow') && tr.t(`answer.status.${day}`),
    isEstimated(trip) && tr.t('answer.snow'),
  ].filter(Boolean);
  return h(
    'li',
    { class: 'answer', attrs: { 'data-testid': 'answer', 'data-id': destination.id } },
    h(
      'button',
      {
        class: 'answer-open',
        attrs: { type: 'button', 'data-focus': focus },
        on: { click: () => actions.select(destination.id, focus) },
      },
      destination.name,
    ),
    otherNameNote(model, trip),
    h(
      'p',
      {},
      h('strong', {}, depthText(tr, snow.depthCm, snow.evidence)),
      ` · ${tr.t('distance.result', { km: kmText(tr, trip.distanceKm) })}`,
    ),
    priceFact(tr, trip, now),
    h(
      'p',
      {},
      rain === null
        ? tr.t('answer.rain.unknown')
        : tr.t(`answer.rain.${rain.day}`, { mm: tr.number(rain.mm, 1) }),
      ' ',
      forecastTime(tr, trip, now),
    ),
    status !== 'unknown' && statusBadge(tr, trip),
    missing.length > 0 && h('p', {}, tr.t('answer.missing', { facts: missing.join(', ') })),
    h(
      'div',
      { class: 'answer-links' },
      externalLink(
        destination.website,
        { class: 'button', attrs: { 'data-focus': `answer-site-${destination.id}` } },
        tr.t(WEBSITE_TEXT[destination.category]),
        hiddenText(`${tr.t('text.colon')}${destination.name}`),
      ),
      externalLink(
        directionsUrl(destination.parking ?? destination.location),
        { class: 'button', attrs: { 'data-focus': `answer-route-${destination.id}` } },
        icon('route', 16),
        tr.t('detail.directions'),
        hiddenText(`${tr.t('text.colon')}${destination.name}`),
      ),
    ),
  );
}

/** Nothing passes the strict filter: names a few places to ask, clearly as not confirmed. */
function quickAnswer(model: ListModel, answers: Trip[], actions: ListActions): HTMLElement {
  const { tr } = model;
  const title = (key: 'answer.title' | 'list.emptyTitle' | 'progress.loading'): HTMLElement =>
    h('h3', {}, tr.t(key));
  const change = h(
    'button',
    {
      class: 'text-button',
      attrs: { type: 'button', 'data-testid': 'empty-filters', 'data-focus': 'empty-filters' },
      on: { click: () => actions.openFilters() },
    },
    tr.t('list.emptyAction'),
  );
  const attrs = { 'data-testid': 'empty-pass' };
  // Without a suggestion this is one short row, so that the first card is on the first screen.
  if (answers.length === 0) {
    const key = model.firstLoad ? 'progress.loading' : 'list.emptyTitle';
    return h('section', { class: 'group no-answer', attrs }, title(key), change);
  }
  return h(
    'section',
    { class: 'group', attrs },
    title('answer.title'),
    h('ul', { class: 'answers' }, ...answers.map((trip) => answerRow(model, trip, actions))),
    change,
  );
}

/** The same values as in the row of this day in the detail. */
function tomorrowLine(tr: Translator, weather: Weather, now: Date): Child[] {
  // The date comes from the window that also counts for the rain and the title.
  const date = munichHour(new Date(dayWindow(now).end)).slice(0, 10);
  const day = weather.daily.find((entry) => entry.date === date);
  if (!day) return [tr.t('card.noWeather')];
  const { minC, maxC, snowfallCm, weatherCode } = day;
  const view = weatherView(weatherCode);
  const parts = [
    minC !== null &&
      maxC !== null &&
      tr.t('detail.dayRange', { min: tr.temperature(minC), max: tr.temperature(maxC) }),
    tr.t(view.key),
    snowfallCm !== null &&
      snowfallCm >= 1 &&
      tr.t('detail.daySnow', { cm: tr.number(snowfallCm, 1) }),
  ];
  return [
    icon(view.icon, 16),
    tr.t('card.tomorrow', { weather: parts.filter(Boolean).join(' · ') }),
  ];
}

function weatherLine(tr: Translator, trip: Trip, now: Date): Child[] {
  const { weather } = trip;
  if (!weather) return [tr.t('card.noWeather')];
  if (dayWindow(now).day === 'tomorrow') return tomorrowLine(tr, weather, now);
  const view = weatherView(weather.current.weatherCode);
  const temperature = weather.current.temperatureC;
  const fresh = weather.freshSnow24hCm;
  // The same rule as in the filter "snowing now" (D-126).
  const isSnowing = weather.snowingNow && isFresh(weather.fetchedAt, now, WEATHER_MAX_AGE_HOURS);
  return [
    icon(view.icon, 16),
    [
      temperature === null ? null : tr.temperature(temperature),
      isSnowing ? tr.t('card.snowing') : tr.t(view.key),
      fresh !== null && fresh >= 1 && tr.t('card.fresh', { cm: tr.number(fresh) }),
    ]
      .filter(Boolean)
      .join(' · '),
  ];
}

/** said = reasons that the text above the cards already names. */
function card(
  model: ListModel,
  trip: Trip,
  said: ReadonlySet<ReasonCode>,
  actions: ListActions,
): HTMLElement {
  const { tr } = model;
  const { destination, snow } = trip;
  const reasons = trip.reasons.filter(
    (reason) =>
      !said.has(reason) &&
      // The status on the card says it already.
      !(reason === 'status-unknown' && trip.status === 'unknown'),
  );
  const focus = `card-${destination.id}`;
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
              attrs: { type: 'button', 'data-focus': focus },
              on: { click: () => actions.select(destination.id, focus) },
            },
            destination.name,
          ),
        ),
        h(
          'p',
          { class: 'muted' },
          `${destination.region} · ${tr.t('distance.result', { km: kmText(tr, trip.distanceKm) })}`,
        ),
        otherNameNote(model, trip),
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
        h('span', {}, evidenceText(tr, trip), snow.stale && ` · ${tr.t(ageKey(snow.observedAt))}`),
      ),
      h(
        'div',
        { class: 'card-facts' },
        statusBadge(tr, trip),
        priceFact(tr, trip, model.now),
        h('span', { class: 'fact' }, ...weatherLine(tr, trip, model.now)),
        forecastTime(tr, trip, model.now),
      ),
    ),
    rainChip(tr, trip, model.now),
    reasons.length > 0 && reasonChips(tr, reasons),
  );
}

function mascot(text: string, link: HTMLElement | null): HTMLElement {
  return h(
    'div',
    { class: 'empty' },
    h('img', { attrs: { src: './mascot.svg', alt: '', width: 96, height: 96 } }),
    h('p', {}, text),
    link,
  );
}

/** One drawing builds this many cards. The others follow when somebody scrolls to the end. */
export const CARDS_PER_STEP = 30;

let endOfList: IntersectionObserver | null = null;

/** The button at the end of the list. It adds the next cards without a new drawing. */
function moreButton(
  tr: Translator,
  waiting: (() => HTMLElement)[],
  paging: Paging,
): HTMLElement | null {
  endOfList?.disconnect();
  endOfList = null;
  if (waiting.length === 0) return null;
  const label = (): string => tr.t('list.more', { count: waiting.length });
  const button = h(
    'button',
    {
      class: 'button list-more',
      attrs: { type: 'button', 'data-testid': 'list-more', 'data-focus': 'list-more' },
      // The keyboard goes on at the first new card.
      on: { click: () => add()?.querySelector('button')?.focus() },
    },
    label(),
  );
  const add = (): HTMLElement | undefined => {
    const [first] = waiting.splice(0, CARDS_PER_STEP).map((append) => append());
    paging.shown += CARDS_PER_STEP;
    button.textContent = label();
    if (waiting.length === 0) button.remove();
    return first;
  };
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        // New cards would push the button with the focus far out of view.
        if (document.activeElement === button) return;
        add();
        // Watching again gives a new answer when the button is still in view.
        observer.unobserve(button);
        if (button.isConnected) observer.observe(button);
      },
      { scrollMargin: '600px' } as IntersectionObserverInit,
    );
    observer.observe(button);
    button.addEventListener('blur', () => {
      observer.unobserve(button);
      observer.observe(button);
    });
    endOfList = observer;
  }
  return button;
}

export interface SearchField {
  /** It stays the same element for the whole visit, so a drawing never disturbs the typing. */
  box: HTMLElement;
  text(): string;
  /** Tells a screen reader the result. */
  say(text: string): void;
  said(): string;
  /** Empties the field without a call of "type". */
  empty(): void;
  /** Shows the words of this language. */
  label(tr: Translator): void;
}

/** The search field. "type" gets now = true when somebody clears it: nobody types on then. */
export function createSearch(actions: { type(now: boolean): void; focus(): void }): SearchField {
  const name = h('label', { class: 'sr-only', attrs: { for: 'search-field' } });
  const status = h('span', {
    class: 'sr-only',
    attrs: { role: 'status', 'data-testid': 'search-status' },
  });
  const input = h('input', {
    attrs: {
      id: 'search-field',
      type: 'search',
      autocomplete: 'off',
      autocapitalize: 'none',
      spellcheck: 'false',
      'data-testid': 'search',
      'data-focus': 'search',
    },
    on: {
      input: () => typed(),
      // A browser may end a composition without a last "input".
      compositionend: () => typed(),
      focus: () => actions.focus(),
      keydown: (event) => {
        // During a composition, Escape belongs to the input method.
        if (event.key !== 'Escape' || event.isComposing || input.value === '') return;
        event.preventDefault();
        clear();
      },
    },
  });
  const clearName = hiddenText('');
  const button = h(
    'button',
    {
      class: 'icon-button',
      attrs: { type: 'button', hidden: true, 'data-testid': 'search-clear' },
      on: {
        click: () => {
          clear();
          input.focus();
        },
      },
    },
    icon('close', 18),
    clearName,
  );
  const update = (): void => {
    button.hidden = input.value === '';
    status.textContent = '';
  };
  const typed = (): void => {
    update();
    actions.type(false);
  };
  const empty = (): void => {
    input.value = '';
    update();
  };
  const clear = (): void => {
    empty();
    actions.type(true);
  };
  return {
    box: h('div', { class: 'search', attrs: { role: 'search' } }, name, input, button, status),
    text: () => input.value.trim(),
    say: (text) => (status.textContent = text),
    said: () => status.textContent,
    empty,
    label(tr) {
      name.textContent = input.placeholder = tr.t('search.label');
      clearName.textContent = tr.t('search.clear');
    },
  };
}

const isFound = ({ destination }: Trip, words: string[]): boolean =>
  words.length === 0 ||
  matchesSearch(words, destination.name, destination.region) ||
  otherNameFor(words, destination.country, destination.name, destination.region) !== null;

/** The places of the list and of the map, and how many the choice of the visitor hides. */
export function chooseTrips(
  all: Trip[],
  { onlyFavourites, favourites }: Settings,
  words: string[],
): { trips: Trip[]; hidden: number } {
  const found = all.filter((trip) => isFound(trip, words));
  const chosen = onlyFavourites
    ? found.filter((trip) => favourites.includes(trip.destination.id))
    : found;
  const trips = chosen.filter((trip) => !isExcluded(trip));
  // Who searches a name also wants to know that it is there, but no favourite.
  return { trips, hidden: (words.length > 0 ? found : chosen).length - trips.length };
}

/** Why the list and the map show no place, and what helps. */
export function whyEmpty({
  tr,
  settings,
  trips,
  loading,
  search: { text, words },
}: Pick<ListModel, 'tr' | 'settings' | 'trips' | 'loading'> & { search: Search }): string {
  if (chooseTrips(trips, settings, words).hidden > 0) return tr.t('list.noMatch');
  // An empty registry has its own words below.
  if (words.length > 0 && trips.length > 0) {
    const nothing = tr.t('search.nothing', { text });
    // Places from live sources may still come.
    return loading ? `${nothing} ${tr.t('welcome.loading')}` : nothing;
  }
  if (settings.onlyFavourites)
    return tr.t(settings.favourites.length > 0 ? 'list.favouritesNotLoaded' : 'list.noFavourites');
  return tr.t(loading ? 'welcome.loading' : 'list.none');
}

/** How many places are in the list. It names only what is there, so it never starts with a zero. */
function countText(tr: Translator, trips: Trip[], onlyFree: boolean): string {
  const sure = trips.filter(onlyFree ? isFree : ({ reasons }) => reasons.length === 0).length;
  const open = trips.length - sure;
  const toCheck = sure > 0 ? 'list.countCheck' : 'list.countOnlyCheck';
  return [
    sure > 0 && tr.t(onlyFree ? 'list.countFree' : 'list.countPass', { count: sure }),
    open > 0 && tr.t(onlyFree ? 'list.countNoPrice' : toCheck, { count: open }),
  ]
    .filter(Boolean)
    .join(', ');
}

/** The first element is the head. The search field belongs directly after it. */
export function renderList(model: ListModel, actions: ListActions): HTMLElement[] {
  const { tr, settings } = model;
  const { text: searched = '', words = [] } = model.search ?? {};
  const isSearch = words.length > 0;
  const { trips, hidden } = chooseTrips(model.trips, settings, words);
  const pass = trips.filter((trip) => trip.reasons.length === 0);
  const check = trips.filter((trip) => trip.reasons.length > 0);
  const onlyFree = settings.filters.cost === 'free';

  // The order concerns the cards. Without a match it stands below the quick answer, so that the
  // first suggestion is on the first screen of a phone.
  const tools = h(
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
  );
  const head = h(
    'div',
    { class: 'list-head' },
    h(
      'h2',
      { attrs: { id: 'list-title', tabindex: -1 } },
      tr.t(`list.title.${dayWindow(model.now).day}`),
    ),
    h(
      'div',
      { class: 'list-state muted' },
      // Without a place the text below says why.
      trips.length > 0 &&
        h('p', { attrs: { 'data-testid': 'list-count' } }, countText(tr, trips, onlyFree)),
      h(
        'button',
        {
          class: 'text-button',
          attrs: { type: 'button', 'data-testid': 'list-start', 'data-focus': 'list-start' },
          on: { click: () => actions.startPoint() },
        },
        tr.t('list.start', { origin: model.originName }),
        hiddenText(`${tr.t('text.colon')}${tr.t('list.startChange')}`),
      ),
    ),
    h('p', { class: 'print-only' }, model.updated),
    isSearch && h('p', { class: 'print-only' }, tr.t('search.paper', { text: searched })),
    pass.length > 0 && tools,
    renderQuickFilters(tr, settings.filters, model.trips, (change) => actions.filters(change)),
    renderChoice(
      tr,
      settings,
      hidden,
      // The search stays.
      () => {
        actions.filters(structuredClone(DEFAULT_FILTERS));
        if (settings.onlyFavourites) actions.onlyFavourites(false);
      },
    ),
  );

  if (trips.length === 0) {
    const isMissing = isSearch && hidden === 0 && model.trips.length > 0 && !model.loading;
    const why = whyEmpty({ ...model, search: { text: searched, words } });
    const attrs = { 'data-testid': 'search-missing', 'data-focus': 'search-missing' };
    const link = isMissing
      ? externalLink(MISSING_PLACE_URL, { class: 'button', attrs }, tr.t('about.missingPlace'))
      : null;
    return [head, tools, mascot(why, link)];
  }

  let room = 0;
  const waiting: (() => HTMLElement)[] = [];
  const cards = (items: Trip[], said: ReadonlySet<ReasonCode>): HTMLElement => {
    const list = h('ul', { class: 'cards' });
    for (const trip of items) {
      const append = (): HTMLElement => list.appendChild(card(model, trip, said, actions));
      if (room > 0) append();
      else waiting.push(append);
      room -= 1;
    }
    return list;
  };
  const group = (
    title: string,
    items: Trip[],
    testid: string,
    said: ReadonlySet<ReasonCode>,
    ...intro: Child[]
  ): HTMLElement =>
    h(
      'section',
      { class: 'group', attrs: { 'data-testid': testid } },
      h('h3', {}, title, h('span', { class: 'count' }, String(items.length))),
      ...intro,
      cards(items, said),
    );

  // A sentence that is true for every card stands once above the cards, not on each of them.
  const known = trips.filter((trip) => trip.snow.depthCm !== null);
  const allEstimated =
    known.length > 1 &&
    known.every(isEstimated) &&
    check.some((trip) => trip.reasons.includes('snow-not-confirmed'));
  const checkGroup = (
    title: string,
    items: Trip[],
    testid: string,
    ...intro: Child[]
  ): HTMLElement | null => {
    const [first, ...others] = items;
    if (!first) return null;
    const shared = first.reasons.filter(
      (reason) =>
        others.length > 0 &&
        !(allEstimated && reason === 'snow-not-confirmed') &&
        others.every((trip) => trip.reasons.includes(reason)),
    );
    const said = new Set<ReasonCode>(shared);
    if (allEstimated) said.add('snow-not-confirmed');
    return group(
      title,
      items,
      testid,
      said,
      ...intro,
      shared.length > 0 &&
        h(
          'p',
          { class: 'muted' },
          tr.t('list.forAll', {
            reasons: shared.map((reason) => tr.t(`reason.${reason}`)).join(', '),
          }),
        ),
    );
  };

  const answers =
    pass.length > 0
      ? []
      : sortTrips(trips.filter(worthALook), 'recommended', model.now).slice(0, MAX_ANSWERS);
  const explain = pass.length > 0 || answers.length > 0;
  const hint = h(
    'p',
    { class: 'muted' },
    [explain && tr.t('list.checkHint'), allEstimated && tr.t('list.allEstimated')]
      .filter(Boolean)
      .join(' '),
  );
  const free = onlyFree ? check.filter(isFree) : [];
  const rest = check.filter((trip) => !free.includes(trip));
  const { paging } = model;
  const kept = [...pass, ...free, ...rest].findIndex(({ destination: { id } }) =>
    [`card-${id}`, `star-${id}`].includes(paging.keep ?? ''),
  );
  paging.shown = Math.max(paging.shown, kept + 1);
  room = paging.shown;
  const lowSnow =
    settings.filters.smallChildren &&
    trips.every(
      ({ snow: { depthCm } }) => depthCm !== null && Math.round(depthCm) < ENOUGH_SNOW_CM,
    ) &&
    // The text promises more snow elsewhere, so it must be there.
    model.trips.some(
      ({ snow: { depthCm, stale } }) => !stale && Math.round(depthCm ?? 0) >= ENOUGH_SNOW_CM,
    );

  const parts = [
    head,
    lowSnow &&
      h(
        'div',
        { class: 'notice', attrs: { 'data-testid': 'low-snow' } },
        h(
          'div',
          {},
          h('p', {}, tr.t('list.lowSnow')),
          h(
            'button',
            {
              class: 'button',
              attrs: {
                type: 'button',
                'data-testid': 'low-snow-clear',
                'data-focus': 'low-snow-clear',
              },
              on: { click: () => actions.filters(clearChoice(settings.filters)) },
            },
            tr.t('list.lowSnowAction'),
          ),
        ),
      ),
    pass.length > 0
      ? group(
          tr.t('list.pass'),
          pass,
          'group-pass',
          new Set(),
          // The status on a card is the last report. It says nothing about tomorrow.
          dayWindow(model.now).day === 'tomorrow' &&
            h(
              'p',
              { class: 'muted' },
              tr.t('answer.missing', { facts: tr.t('answer.status.tomorrow') }),
            ),
        )
      : (!lowSnow || answers.length > 0) && quickAnswer(model, answers, actions),
    pass.length === 0 && tools,
    checkGroup(tr.t('list.free'), free, 'group-free', hint),
    onlyFree
      ? checkGroup(
          tr.t('list.priceUnknown'),
          rest,
          'group-price-unknown',
          free.length === 0 && hint,
        )
      : checkGroup(tr.t('list.check'), rest, 'group-check', hint),
  ];
  return [...parts, moreButton(tr, waiting, paging)].filter((part) => part instanceof HTMLElement);
}
