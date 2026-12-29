// SPDX-License-Identifier: GPL-3.0-or-later
import type {
  Destination,
  Lang,
  Observation,
  SnowEstimate,
  Station,
  Trip,
  Weather,
} from '../contract/types';
import { isFresh, isTariffFresh, SNOW_MAX_AGE_HOURS, WEATHER_MAX_AGE_HOURS } from '../domain';
import { dayWarnings, officialWarnings } from '../domain/warnings';
import type { Translator } from '../i18n';
import { externalLink, h, icon, type Child } from './dom';
import {
  WEBSITE_TEXT,
  ageKey,
  depthText,
  directionsUrl,
  familyText,
  kmText,
  mapsSearchUrl,
  nextDay,
  nextDays,
  priceText,
  weatherView,
  type WeatherSlot,
} from './format';
import { reasonChips, starButton, statusBadge, tipBadges } from './list';
import type { Settings } from './settings';

export interface DetailModel {
  tr: Translator;
  settings: Settings;
  trip: Trip;
  originName: string;
  comparing: boolean;
  now: Date;
}

export interface DetailActions {
  back(): void;
  favourite(id: string): void;
  compare(id: string): void;
  measure(id: string): void;
  showOnMap(id: string): void;
}

function sourceLink(tr: Translator, url: string | null): HTMLElement | null {
  return externalLink(url, { class: 'source' }, tr.t('detail.source'), icon('link', 13));
}

/** A remark of a place. English words on a French page are marked for the screen reader. */
function remark(
  tr: Translator,
  texts: Record<Lang, string> | null | undefined,
  tag: 'span' | 'small' = 'span',
  className?: string,
): HTMLElement | null {
  if (!texts) return null;
  const { text, lang } = tr.remark(texts);
  return h(tag, { class: className, attrs: { lang } }, text);
}

/** "Stand 24.12., 21:40 · Quelle" or the day on which a person checked the source. */
function provenance(tr: Translator, value: Observation<unknown>): HTMLElement {
  const time = value.observedAt
    ? tr.t('time.observed', { time: tr.dateTime(value.observedAt) })
    : tr.t('time.checked', { time: tr.day(value.fetchedAt) });
  return h(
    'p',
    { class: 'provenance' },
    remark(tr, value.notes, 'span', 'note'),
    `${time} `,
    sourceLink(tr, value.sourceUrl),
  );
}

function rows(entries: [string, Child][]): HTMLElement {
  return h(
    'dl',
    { class: 'facts' },
    ...entries
      .filter(([, value]) => Boolean(value))
      .map(([name, value]) => h('div', {}, h('dt', {}, name), h('dd', {}, value))),
  );
}

function section(title: string, ...children: Child[]): HTMLElement {
  return h('section', { class: 'block' }, h('h3', {}, title), ...children);
}

/** "veraltet", or "Zeit unbekannt" for a value without a time. */
const staleTag = (tr: Translator, key: ReturnType<typeof ageKey> = 'time.stale'): HTMLElement =>
  h('span', { class: 'stale' }, tr.t(key));

/** Says who drew the run, and that nobody checked it. */
function mappedSection(tr: Translator, { destination }: Trip): HTMLElement | null {
  if (destination.category !== 'mapped') return null;
  return section(
    tr.t('mapped.title'),
    h('p', {}, tr.t('mapped.hint')),
    h(
      'p',
      { class: 'provenance', attrs: { 'data-testid': 'mapped-credit' } },
      externalLink(destination.status.sourceUrl, {}, '© OpenStreetMap contributors (ODbL)'),
    ),
  );
}

function tipSection(tr: Translator, { destination }: Trip): HTMLElement | null {
  const { recommendations, smallChildrenUrl, category } = destination;
  if (recommendations.length === 0) return null;
  return section(
    tr.t('tips.title'),
    h(
      'div',
      { class: 'chips', attrs: { 'data-testid': 'recommendations' } },
      ...recommendations.map(({ title, url }) =>
        externalLink(url, { class: 'chip' }, title, icon('link', 13)),
      ),
    ),
    smallChildrenUrl !== null &&
      h(
        'p',
        { class: 'provenance' },
        `${tr.t('tips.children')}${tr.t('text.colon')}`,
        sourceLink(tr, smallChildrenUrl),
      ),
    category === 'local-tip' && h('p', { class: 'muted' }, tr.t('tips.hint')),
  );
}

function snowSection(tr: Translator, trip: Trip): HTMLElement {
  const { snow, destination } = trip;
  const own = destination.snow.value;
  const nearby = snow.nearby;
  const higher = nearby?.elevationDiffM ?? null;
  const height =
    higher === null
      ? null
      : higher === 0
        ? tr.t('detail.sameHeight')
        : tr.t(higher > 0 ? 'detail.higher' : 'detail.lower', {
            m: tr.number(Math.abs(Math.round(higher))),
          });
  // The place name belongs to the hill's own value, not to a station or model value.
  const atHill =
    own !== null &&
    nearby === null &&
    destination.snow.evidence === snow.evidence &&
    own.depthCm === snow.depthCm;
  const place = atHill ? tr.t('snow.at', { place: own.location }) : snow.sourceName;
  return section(
    tr.t('snow.title'),
    h(
      'p',
      { class: 'big' },
      h('strong', {}, depthText(tr, snow.depthCm, snow.evidence)),
      h(
        'span',
        {},
        snow.depthCm === null ? tr.t('snow.unknown') : tr.t(`evidence.${snow.evidence}`),
      ),
      snow.stale && staleTag(tr, ageKey(snow.observedAt)),
    ),
    snow.depthCm !== null &&
      h(
        'p',
        { class: 'provenance' },
        place && `${place} · `,
        snow.observedAt
          ? tr.t('time.observed', { time: tr.dateTime(snow.observedAt) })
          : tr.t('time.unknown'),
        ' ',
        sourceLink(tr, snow.sourceUrl),
      ),
    nearby &&
      h(
        'p',
        { class: 'nearby', attrs: { 'data-testid': 'nearby' } },
        h('strong', {}, `${tr.t('detail.nearby')}${tr.t('text.colon')}`),
        tr.t('detail.nearbyText', {
          name: nearby.station.name,
          depth:
            nearby.station.depthCm === null
              ? tr.t('station.noReading')
              : `${tr.number(nearby.station.depthCm)} cm`,
          km: kmText(tr, nearby.distanceKm),
        }),
        height && `, ${height}`,
      ),
  );
}

function priceSection(tr: Translator, trip: Trip, settings: Settings, now: Date): HTMLElement {
  const { price, destination } = trip;
  return section(
    tr.t('price.title'),
    h(
      'p',
      { class: 'big' },
      h('strong', {}, priceText(tr, trip)),
      h('span', {}, tr.t('price.for', { family: familyText(tr, settings.family) })),
      price.kind !== 'unknown' && !isTariffFresh(destination, now) && staleTag(tr),
    ),
    price.kind === 'partial' && h('p', { class: 'warning' }, tr.t('price.partialNote')),
    price.lines.length > 0 &&
      h(
        'ul',
        { class: 'price-lines' },
        ...price.lines.map((line) =>
          h(
            'li',
            {},
            h(
              'span',
              {},
              `${line.count} × ${tr.t(`price.product.${line.product}`)} (${tr.t(
                line.required
                  ? 'price.required'
                  : line.alternative
                    ? 'price.alternative'
                    : 'price.optional',
              )})`,
              remark(tr, line.conditions, 'small'),
            ),
            h('span', {}, tr.euro(line.amountCents * line.count)),
          ),
        ),
      ),
    h('p', { class: 'muted' }, tr.t('price.rental')),
    provenance(tr, destination.tariffs),
  );
}

/** One line of weather that matters for a sled run, for example strong gusts. */
const weatherNote = (testId: string, text: string): HTMLElement =>
  h('p', { class: 'warning', attrs: { 'data-testid': testId } }, icon('warn', 16), text);

/** "−3°", or "?" when nobody knows. */
const degrees = (tr: Translator, celsius: number | null): string =>
  celsius === null ? '?' : tr.temperature(celsius).replace(' °C', '°');

function weatherIcon(tr: Translator, code: number | null): HTMLElement {
  const look = weatherView(code);
  return h('span', { attrs: { role: 'img', 'aria-label': tr.t(look.key) } }, icon(look.icon, 20));
}

/** One row for each day from tomorrow on. */
function daysList(tr: Translator, weather: Weather, now: Date): Child[] {
  const days = nextDays(weather, now);
  if (days.length === 0) return [];
  return [
    h('h4', { class: 'days-title' }, tr.t('detail.days')),
    h(
      'ul',
      { class: 'days', attrs: { 'data-testid': 'weather-days' } },
      ...days.map(({ date, minC, maxC, snowfallCm, weatherCode }) =>
        h(
          'li',
          {},
          // At noon it is the same day in Munich, also when the clock changes.
          h('b', {}, tr.weekday(`${date}T12:00:00Z`)),
          weatherIcon(tr, weatherCode),
          h(
            'span',
            {},
            tr.t('detail.dayRange', { min: degrees(tr, minC), max: degrees(tr, maxC) }),
          ),
          h(
            'span',
            { class: 'days-snow' },
            tr.t('detail.daySnow', { cm: snowfallCm === null ? '?' : tr.number(snowfallCm, 1) }),
          ),
        ),
      ),
    ),
  ];
}

export function weatherSection(
  tr: Translator,
  weather: Weather,
  snow: SnowEstimate,
  now: Date,
): HTMLElement {
  const { current } = weather;
  const view = weatherView(current.weatherCode);
  const slots = nextDay(weather, now);
  const cm = (value: number | null): string => (value === null ? '?' : `${tr.number(value, 1)} cm`);
  const rain = slots.some((slot) => (slot.rainMm ?? 0) >= 0.5);
  const { day, gustKmh, thaw } = dayWarnings(weather, snow, now);
  return section(
    tr.t('detail.weather'),
    !isFresh(weather.fetchedAt, now, WEATHER_MAX_AGE_HOURS) &&
      h(
        'p',
        { class: 'warning' },
        icon('clock', 16),
        tr.t('weather.old', { time: tr.dateTime(weather.fetchedAt) }),
      ),
    h(
      'p',
      { class: 'weather-now' },
      icon(view.icon, 28),
      h(
        'span',
        {},
        [
          current.temperatureC !== null && tr.temperature(current.temperatureC),
          tr.t(view.key),
          current.feelsLikeC !== null &&
            tr.t('detail.feels', { temp: tr.temperature(current.feelsLikeC) }),
          current.windKmh !== null && tr.t('detail.wind', { kmh: tr.number(current.windKmh) }),
          current.gustKmh !== null && tr.t('detail.gusts', { kmh: tr.number(current.gustKmh) }),
        ]
          .filter(Boolean)
          .join(' · '),
      ),
    ),
    rain && h('p', { class: 'warning' }, icon('warn', 16), tr.t('detail.rain')),
    gustKmh !== null &&
      weatherNote('gust-note', tr.t(`detail.strongGusts.${day}`, { kmh: tr.number(gustKmh) })),
    thaw && weatherNote('thaw-note', tr.t(`detail.thaw.${day}`)),
    slots.length > 0 &&
      h(
        'ol',
        { class: 'strip', attrs: { 'data-testid': 'weather-strip' } },
        ...slots.map((slot) =>
          h(
            'li',
            {},
            h('span', { class: 'strip-hour' }, slot.hour),
            weatherIcon(tr, slot.weatherCode),
            h('b', {}, degrees(tr, slot.temperatureC)),
            h('span', { class: 'strip-water' }, waterText(tr, slot)),
          ),
        ),
      ),
    ...daysList(tr, weather, now),
    h(
      'p',
      { class: 'muted' },
      tr.t('detail.snowSum', {
        a: cm(weather.freshSnow24hCm),
        b: cm(weather.freshSnow48hCm),
        c: cm(weather.freshSnow72hCm),
      }),
    ),
    h(
      'p',
      { class: 'provenance' },
      `${tr.t('detail.weatherModel', { time: tr.dateTime(weather.fetchedAt) })} `,
      // The licence of the forecast asks for these words and this link next to the data.
      externalLink('https://open-meteo.com/', {}, 'Weather data by Open-Meteo.com'),
    ),
  );
}

/** Links to the authorities. The page does not read their warnings, and it says so. */
function officialSection(tr: Translator, destination: Destination): HTMLElement | null {
  const { avalanche, weather } = officialWarnings(destination, tr.lang);
  const links = [
    avalanche &&
      externalLink(
        avalanche.url,
        { class: 'chip', attrs: { 'data-focus': 'warning-avalanche' } },
        tr.t('warnings.avalanche', { name: avalanche.name }),
        icon('link', 13),
      ),
    weather &&
      externalLink(
        weather.url,
        { class: 'chip', attrs: { 'data-focus': 'warning-weather' } },
        tr.t('warnings.weather', { name: weather.name }),
        icon('link', 13),
      ),
  ].filter((link) => link !== null);
  if (links.length === 0) return null;
  return section(
    tr.t('warnings.title'),
    h('div', { class: 'chips', attrs: { 'data-testid': 'official-warnings' } }, ...links),
    h('p', { class: 'muted' }, tr.t('warnings.hint')),
  );
}

function backButton(tr: Translator, onClick: () => void): HTMLElement {
  return h(
    'button',
    {
      class: 'chip',
      attrs: { type: 'button', 'data-testid': 'detail-back', 'data-focus': 'detail-back' },
      on: { click: onClick },
    },
    icon('back', 16),
    tr.t('detail.back'),
  );
}

export function renderDetail(model: DetailModel, actions: DetailActions): HTMLElement[] {
  const { tr, trip, settings } = model;
  const d = trip.destination;
  const yesNo = (value: boolean | null): string =>
    tr.t(value === null ? 'detail.unknown' : value ? 'detail.yes' : 'detail.no');
  const checked = (value: Observation<boolean>): HTMLElement =>
    h('span', {}, yesNo(value.value), provenance(tr, value));
  const metres = (value: number | null): string | null =>
    value === null ? null : `${tr.number(value)} m`;
  const button = (
    label: string,
    name: Parameters<typeof icon>[0],
    onClick: () => void,
    attrs: Record<string, string> = {},
  ): HTMLElement =>
    h(
      'button',
      { class: 'chip', attrs: { type: 'button', ...attrs }, on: { click: onClick } },
      icon(name, 16),
      label,
    );

  return [
    h(
      'div',
      { class: 'detail-head' },
      backButton(tr, () => actions.back()),
      starButton(tr, trip, settings, () => actions.favourite(d.id)),
    ),
    h('h2', { attrs: { id: 'list-title', tabindex: -1, 'data-focus': 'detail-title' } }, d.name),
    h('p', { class: 'muted' }, `${d.region} · ${tr.t(`country.${d.country}`)}`),
    h(
      'p',
      { class: 'detail-status' },
      statusBadge(tr, trip),
      trip.statusStale && trip.status !== 'unknown' && staleTag(tr),
      h(
        'span',
        { class: 'muted' },
        tr.t(d.category === 'mapped' ? 'mapped.origin' : `detail.origin.${d.origin}`),
      ),
    ),
    tipBadges(tr, trip),
    provenance(tr, d.status),
    // The lines and the source of the price follow below. This is the answer for the family.
    h(
      'p',
      { class: 'big detail-price', attrs: { 'data-testid': 'detail-price' } },
      h('strong', {}, priceText(tr, trip)),
      h('span', {}, tr.t('price.for', { family: familyText(tr, settings.family) })),
      trip.price.kind !== 'unknown' && !isTariffFresh(d, model.now) && staleTag(tr),
    ),
    // Above the buttons: nobody plans the route without passing it.
    trip.reasons.length > 0 &&
      h(
        'div',
        { class: 'check-box', attrs: { 'data-testid': 'detail-reasons' } },
        h('strong', {}, icon('warn', 16), tr.t('detail.reasons')),
        reasonChips(tr, trip.reasons),
      ),
    h(
      'div',
      { class: 'links' },
      externalLink(
        d.website,
        { class: 'button primary', attrs: { 'data-testid': 'website', 'data-focus': 'website' } },
        tr.t(WEBSITE_TEXT[d.category]),
        icon('link', 16),
      ),
      externalLink(
        directionsUrl(d.parking ?? d.location),
        { class: 'button', attrs: { 'data-testid': 'directions', 'data-focus': 'directions' } },
        icon('route', 16),
        tr.t('detail.directions'),
      ),
      button(tr.t('detail.showOnMap'), 'pin', () => actions.showOnMap(d.id), {
        'data-focus': 'show-on-map',
      }),
      button(tr.t('detail.compare'), 'compare', () => actions.compare(d.id), {
        'aria-pressed': String(model.comparing),
        'data-testid': 'compare-toggle',
        'data-focus': 'compare',
      }),
      externalLink(
        mapsSearchUrl(d.name),
        { class: 'button', attrs: { 'data-testid': 'ratings', 'data-focus': 'ratings' } },
        icon('star', 16),
        tr.t('detail.ratings'),
      ),
      externalLink(
        d.webcamUrl,
        { class: 'button', attrs: { 'data-testid': 'webcam', 'data-focus': 'webcam' } },
        icon('camera', 16),
        tr.t('detail.webcam'),
      ),
    ),
    // It says what nobody has checked, so it stays near the top.
    mappedSection(tr, trip),
    snowSection(tr, trip),
    trip.weather
      ? weatherSection(tr, trip.weather, trip.snow, model.now)
      : section(tr.t('detail.weather'), h('p', {}, tr.t('card.noWeather'))),
    officialSection(tr, d),
    priceSection(tr, trip, settings, model.now),
    section(
      tr.t('detail.facts'),
      h(
        'p',
        {},
        tr.t('card.beeline', { km: kmText(tr, trip.distanceKm), origin: model.originName }),
        ' · ',
        h('span', { class: 'muted' }, tr.t('detail.notDriving')),
      ),
      h(
        'div',
        { class: 'chips' },
        button(tr.t('tool.distance'), 'ruler', () => actions.measure(d.id), {
          'data-focus': 'measure',
          'data-tip': tr.t('tool.distance.tip'),
        }),
      ),
      rows([
        [tr.t('detail.ownSled'), checked(d.ownSledAllowed)],
        [tr.t('detail.family'), checked(d.familySuitable)],
        [tr.t('detail.kind'), tr.t(`kind.${d.kind}`)],
        [tr.t('detail.length'), metres(d.lengthM)],
        [
          tr.t('detail.ascent'),
          d.ascentMinutes === null ? null : tr.t('detail.minutes', { min: d.ascentMinutes }),
        ],
        [tr.t('detail.access'), tr.t(`access.${d.access}`)],
        [tr.t('detail.gain'), metres(d.elevationGainM)],
        [tr.t('detail.elevation'), metres(d.location.elevationM)],
        [tr.t('detail.difficulty'), tr.t(`difficulty.${d.difficulty}`)],
        [tr.t('detail.minAge'), d.minAge === null ? null : tr.t('detail.years', { age: d.minAge })],
        [tr.t('detail.parking'), d.parking?.name],
        [tr.t('detail.hours'), remark(tr, d.openingHours)],
        [tr.t('detail.hints'), remark(tr, d.hints)],
      ]),
    ),
    tipSection(tr, trip),
    h('p', { class: 'warning' }, icon('warn', 16), tr.t('detail.safety')),
  ].filter((part) => part instanceof HTMLElement);
}

/** Snow and rain of one step. "·" is dry for sure, "?" is not known. */
function waterText(tr: Translator, { snowfallCm, rainMm }: WeatherSlot): string {
  const amounts = [
    ...(snowfallCm ? [`${tr.number(snowfallCm, 1)} cm`] : []),
    ...(rainMm ? [`${tr.number(rainMm, 1)} mm`] : []),
  ];
  if (amounts.length > 0) return amounts.join(' + ');
  return snowfallCm === null || rainMm === null ? '?' : '·';
}

/** Everything about one snow station. */
export function renderStation(
  tr: Translator,
  station: Station,
  back: () => void,
  now = new Date(),
  /** The forecast for the station, which loads by itself. */
  forecast: Child = null,
  /** How the measured depth changed. */
  history: Child = null,
): Child[] {
  const change = [station.change24hCm, station.change48hCm, station.change72hCm];
  const signed = (value: number | null): string => {
    if (value === null) return '?';
    // "+ 0" turns the "-0" of a small loss into 0.
    const whole = Math.round(value) + 0;
    return `${whole > 0 ? '+' : ''}${tr.number(whole)}`.replace('-', '−');
  };
  return [
    h('div', { class: 'detail-head' }, backButton(tr, back)),
    h('p', { class: 'muted' }, `${tr.t('station.title')} · ${tr.t(`station.${station.kind}`)}`),
    h(
      'h2',
      { attrs: { id: 'list-title', tabindex: -1, 'data-focus': 'detail-title' } },
      station.name,
    ),
    h(
      'div',
      { class: 'block' },
      h(
        'p',
        { class: 'big' },
        h(
          'strong',
          {},
          station.depthCm === null ? tr.t('station.noReading') : `${tr.number(station.depthCm)} cm`,
        ),
        station.depthCm !== null &&
          !isFresh(station.observedAt, now, SNOW_MAX_AGE_HOURS) &&
          staleTag(tr, ageKey(station.observedAt)),
      ),
      rows([
        [
          tr.t('station.time'),
          station.observedAt ? tr.dateTime(station.observedAt) : tr.t('time.unknown'),
        ],
        [
          tr.t('station.elevation'),
          station.location.elevationM === null
            ? null
            : `${tr.number(station.location.elevationM)} m`,
        ],
        [
          tr.t('station.change'),
          change.some((value) => value !== null) ? `${change.map(signed).join(' / ')} cm` : null,
        ],
        [
          tr.t('station.temperature'),
          station.temperatureC === null ? null : tr.temperature(station.temperatureC),
        ],
        [
          tr.t('station.wind'),
          station.windKmh === null ? null : `${tr.number(station.windKmh)} km/h`,
        ],
        [tr.t('station.operator'), station.operator],
      ]),
      h('p', { class: 'muted' }, tr.t('station.hint')),
      externalLink(
        station.sourceUrl,
        { class: 'button' },
        tr.t('station.original'),
        icon('link', 14),
      ),
    ),
    history,
    forecast,
  ];
}
