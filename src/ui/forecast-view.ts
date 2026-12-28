// SPDX-License-Identifier: GPL-3.0-or-later
// The short forecast of one point in words: for the window on the map and for a snow station.
import {
  dayOutlook,
  DRY_MM,
  hourAt,
  LINE_ERROR_M,
  snowsDownTo,
  stepsFrom,
  valueAt,
  type ForecastHour,
  type PointForecast,
  type ValueView,
  type WeatherView,
} from '../domain/weather-map';
import { BLOCK_HEIGHTS } from '../domain/block-heights';
import { munichHour } from '../domain/time';
import { fieldAt } from '../domain/weather-grid';
import type { LatLon } from '../contract/types';
import type { TextKey, Translator } from '../i18n';
import type { ForecastError, Outcome } from '../map/weather-source';
import { externalLink, h, type Child } from './dom';

const HOUR_MS = 3_600_000;
/** Heights of a snow line are good to about this much. */
const ROUND_M = 100;
/** The valley of a point outside of the fields: the sea, so only hard frost counts there. */
const NO_VALLEY_M = LINE_ERROR_M;

export const ERROR_TEXTS: Record<ForecastError, TextKey> = {
  limit: 'weathermap.limit',
  offline: 'weathermap.offline',
  failed: 'weathermap.failed',
};

const iso = (time: number): string => new Date(time).toISOString();
const clock = (time: number): number => Number(munichHour(new Date(time)).slice(11));

/** For example "Sa 14 Uhr". */
export const hourText = (tr: Translator, time: number): string =>
  tr.t('weathermap.hour', { day: tr.weekday(iso(time)), hour: clock(time) });

/** For example "Sa 13–14 Uhr": the hours before "time". */
const spanText = (tr: Translator, time: number, hours: number): string => {
  const start = time - hours * HOUR_MS;
  return tr.t('weathermap.span', {
    day: tr.weekday(iso(start)),
    from: clock(start),
    to: clock(time),
  });
};

export const roundedLine = (tr: Translator, heightM: number): string =>
  tr.number(Math.round(heightM / ROUND_M) * ROUND_M);

export const loadedText = (tr: Translator, fetchedAt: number): string =>
  tr.t('weathermap.loaded', { time: tr.dateTime(iso(fetchedAt)) });

interface Amount {
  rainMm: number | null;
  snowCm: number | null;
}

function amountText(tr: Translator, { rainMm, snowCm }: Amount): string {
  const text = (value: number | null): string => (value === null ? '?' : tr.number(value, 1));
  return tr.t('weathermap.amount', { mm: text(rainMm), cm: text(snowCm) });
}

const line = (title: string, text: string): HTMLElement =>
  h('p', {}, h('b', {}, title), h('span', {}, text));

/** Close to the snow line nobody knows if it is rain or snow, whatever the model says. */
function isNearLine({ waterMm, snowLineM }: ForecastHour, heightM: number | null): boolean {
  if (waterMm === null || waterMm < DRY_MM || snowLineM === null || heightM === null) return false;
  return Math.abs(snowLineM - heightM) <= LINE_ERROR_M;
}

function lineText(tr: Translator, snowLineM: number, place: LatLon): string {
  const [valleyM] = BLOCK_HEIGHTS[fieldAt(place) ?? -1] ?? [NO_VALLEY_M];
  return snowsDownTo(valleyM, snowLineM)
    ? tr.t('weathermap.pointValley')
    : tr.t('weathermap.pointLine', { m: roundedLine(tr, snowLineM) });
}

/** The number of a field with its unit. */
export function valueText(tr: Translator, view: ValueView, value: number): string {
  if (view === 'temperature') return tr.temperature(value);
  return `${tr.number(value)} ${view === 'fresh' ? 'cm' : 'km/h'}`;
}

/** "chosen" is the hour of the slider; null = the hour that runs now. */
export function renderForecast(
  tr: Translator,
  outcome: Outcome<PointForecast> | 'wait',
  chosen: number | null,
  now: Date,
  place: LatLon,
  view: WeatherView = 'weather',
): Child[] {
  const model = h('strong', {}, tr.t('weathermap.model'));
  if (outcome === 'wait') return [model, h('p', {}, tr.t('weathermap.loading'))];
  if (!outcome.ok) return [model, h('p', {}, tr.t(ERROR_TEXTS[outcome.error]))];
  const { data, fetchedAt } = outcome;
  const time = chosen ?? stepsFrom(data, now)[0];
  const hour = time === undefined ? undefined : hourAt(data, time);
  if (!hour) return [model, h('p', {}, tr.t('weathermap.failed'))];
  const day = dayOutlook(data, hour.time, now);
  // The first line already names the temperature.
  const extra = view === 'fresh' || view === 'gusts' ? view : null;
  const value = extra && valueAt(data, extra, hour.time, now);
  const { temperatureC, snowLineM } = hour;
  const degrees =
    temperatureC === null ? '' : `, ${tr.temperature(temperatureC).replace(' ', '\u00a0')}`;
  return [
    model,
    line(spanText(tr, hour.time, 1), amountText(tr, hour) + degrees),
    extra &&
      h(
        'p',
        {},
        tr.t(`weathermap.say.${extra}`, {
          range: value === null ? '?' : valueText(tr, extra, value),
        }),
      ),
    day && line(spanText(tr, day.time, 7), amountText(tr, day)),
    snowLineM !== null && h('p', {}, lineText(tr, snowLineM, place)),
    data.elevationM !== null &&
      h('p', {}, tr.t('weathermap.pointHeight', { m: tr.number(data.elevationM) })),
    isNearLine(hour, data.elevationM) && h('p', {}, tr.t('weathermap.near')),
    h(
      'p',
      { class: 'provenance' },
      `${loadedText(tr, fetchedAt)} · `,
      // The licence of the forecast asks for these words and this link next to the data.
      externalLink(
        'https://open-meteo.com/',
        { attrs: { 'data-focus': 'forecast-credit' } },
        'Weather data by Open-Meteo.com',
      ),
    ),
  ];
}
