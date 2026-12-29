// SPDX-License-Identifier: GPL-3.0-or-later
import type { Evidence, Family, LatLon, Status, Trip, Weather } from '../contract/types';
import { munichHour } from '../domain/time';
import type { TextKey, Translator } from '../i18n';
import type { IconName } from './icons';

/** These values do not come from the hill itself, so they carry a "~". */
const ESTIMATED: Record<Evidence, boolean> = {
  direct: false,
  'trail-report': false,
  station: true,
  resort: true,
  model: true,
  unknown: true,
};

export function depthText(tr: Translator, depthCm: number | null, evidence: Evidence): string {
  if (depthCm === null) return '?';
  return `${ESTIMATED[evidence] ? '~' : ''}${tr.number(depthCm)} cm`;
}

/** The words on the link to the page of a place. */
export const WEBSITE_TEXT = {
  official: 'detail.website',
  'local-tip': 'detail.tipPage',
  mapped: 'mapped.page',
} as const;

/** The word for a value that is not fresh. Without a time nobody knows if it is old. */
export function ageKey(observedAt: string | null): 'time.stale' | 'time.unknown' {
  return observedAt === null ? 'time.unknown' : 'time.stale';
}

export const STATUS_ICONS: Record<Status, IconName> = {
  open: 'check',
  closed: 'cross',
  partial: 'half',
  scheduled: 'clock',
  unknown: 'question',
};

export interface StatusView {
  text: string;
  icon: IconName;
  /** Colour class. */
  tone: Status;
}

/**
 * A live source gives only the time of the last edit of its entry. Any edit moves this time, also
 * one of a text, so the badge names the entry and the time and never turns green. Everything else
 * is shown as "last known". An old "closed" keeps its symbol: that is the careful direction.
 */
export function statusView(tr: Translator, trip: Trip): StatusView {
  const { status } = trip;
  if (status === 'unknown') {
    return { text: tr.t('status.unknown'), icon: 'question', tone: 'unknown' };
  }
  const label = tr.t(`status.${status}`);
  const tone = status === 'closed' ? 'closed' : 'unknown';
  if (trip.destination.origin === 'live' && !trip.statusStale) {
    const { observedAt } = trip.destination.status;
    const text =
      observedAt === null
        ? tr.t('status.entry', { status: label })
        : tr.t('status.entryAt', { status: label, time: tr.dateTime(observedAt) });
    return { text, icon: STATUS_ICONS[status], tone };
  }
  return { text: tr.t('status.old', { status: label }), icon: STATUS_ICONS[tone], tone };
}

export function priceText(tr: Translator, trip: Trip): string {
  const { kind, minCents, maxCents } = trip.price;
  if (kind === 'free') {
    // The page behind a tip says that the hill is free, but nothing about parking.
    return tr.t(trip.destination.category === 'local-tip' ? 'price.freeTip' : 'price.free');
  }
  if (kind === 'unknown' || minCents === null) return tr.t('price.unknown');
  if (kind === 'partial') return tr.t('price.partial', { price: tr.euro(minCents) });
  if (maxCents === null || maxCents === minCents) return tr.euro(minCents);
  return `${tr.euro(minCents)} – ${tr.euro(maxCents)}`;
}

export function familyText(tr: Translator, family: Family): string {
  const { adults, childAges } = family;
  const parts = [
    adults === 1 ? tr.t('family.adults.one') : tr.t('family.adults.other', { count: adults }),
  ];
  const ages = childAges.join(', ');
  if (childAges.length === 1) parts.push(tr.t('family.children.one', { ages }));
  if (childAges.length > 1)
    parts.push(tr.t('family.children.other', { count: childAges.length, ages }));
  return parts.join(', ');
}

export function kmText(tr: Translator, km: number): string {
  return tr.number(km, km < 10 ? 1 : 0);
}

/** WMO weather code to a word and an icon. */
export function weatherView(code: number | null): { key: TextKey; icon: IconName } {
  if (code === null) return { key: 'wmo.unknown', icon: 'question' };
  if (code <= 1) return { key: 'wmo.clear', icon: 'sun' };
  if (code <= 3) return { key: 'wmo.cloudy', icon: 'cloud' };
  if (code === 45 || code === 48) return { key: 'wmo.fog', icon: 'fog' };
  if ([56, 57, 66, 67].includes(code)) return { key: 'wmo.freezing', icon: 'rain' };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86)
    return { key: 'wmo.snow', icon: 'snow' };
  if (code >= 95 && code <= 99) return { key: 'wmo.storm', icon: 'storm' };
  if (code >= 51 && code <= 82) return { key: 'wmo.rain', icon: 'rain' };
  return { key: 'wmo.unknown', icon: 'question' };
}

export interface WeatherSlot {
  hour: string;
  temperatureC: number | null;
  snowfallCm: number | null;
  rainMm: number | null;
  weatherCode: number | null;
}

const sum = (values: (number | null)[]): number | null => {
  const known = values.filter((value) => value !== null);
  const total = known.reduce((a, b) => a + b, 0);
  // Zero with a gap is not "dry": the missing hour may have had some.
  return total === 0 && known.length < values.length ? null : total;
};

/** Weakest first. The codes themselves are not in this order: snow is higher than freezing rain. */
const SEVERITY: readonly TextKey[] = [
  'wmo.unknown',
  'wmo.clear',
  'wmo.cloudy',
  'wmo.fog',
  'wmo.rain',
  'wmo.snow',
  'wmo.freezing',
  'wmo.storm',
];
const severity = (code: number): number => SEVERITY.indexOf(weatherView(code).key);

/** The weather that matters most. Inside one kind the higher code is the stronger one. */
function worstCode(codes: (number | null)[]): number | null {
  return codes.reduce<number | null>((worst, code) => {
    if (worst === null || code === null) return worst ?? code;
    return (severity(code) - severity(worst) || code - worst) > 0 ? code : worst;
  }, null);
}

/** The next 24 hours in eight steps of three hours. */
export function nextDay(weather: Weather, now: Date): WeatherSlot[] {
  const start = munichHour(now);
  const hours = weather.hourly.filter((entry) => munichHour(entry.time) >= start).slice(0, 24);
  const slots: WeatherSlot[] = [];
  for (let i = 0; i < hours.length; i += 3) {
    const group = hours.slice(i, i + 3);
    const first = group[0] as Weather['hourly'][number];
    slots.push({
      hour: munichHour(first.time).slice(11, 13),
      temperatureC: first.temperatureC,
      snowfallCm: sum(group.map((entry) => entry.snowfallCm)),
      rainMm: sum(group.map((entry) => entry.rainMm)),
      weatherCode: worstCode(group.map((entry) => entry.weatherCode)),
    });
  }
  return slots;
}

/** The days that the source forecasts after today. */
const MAX_DAYS = 6;

/** The forecast from tomorrow on. The dates of the source are days in Munich. */
export function nextDays(weather: Weather, now: Date): Weather['daily'] {
  const today = munichHour(now).slice(0, 10);
  return weather.daily.filter(({ date }) => date > today).slice(0, MAX_DAYS);
}

/** Opens the navigation of the visitor's choice with a plain web address. */
export function directionsUrl(point: LatLon): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${point.lat.toFixed(6)},${point.lon.toFixed(6)}&travelmode=driving`;
}

/** Opens the place in Google Maps, where visitors leave ratings. We never copy them. */
export function mapsSearchUrl(name: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(name)}`;
}

export const DEPTH_STEPS = [1, 20, 50, 100, 200] as const;

/** Colour step 0 (no snow) to 5 (200 cm and more). */
export function depthStep(depthCm: number): number {
  return DEPTH_STEPS.filter((step) => Math.round(depthCm) >= step).length;
}
