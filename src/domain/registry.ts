// SPDX-License-Identifier: GPL-3.0-or-later
import registryFile from '../../registry/destinations.json';
import type { Destination } from '../contract/types';

type Fields = Record<string, unknown>;
type Check = (value: unknown) => boolean;

function isObject(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const text: Check = (value) => typeof value === 'string' && value.trim() !== '';
const flag: Check = (value) => typeof value === 'boolean';
const range =
  (min: number, max: number): Check =>
  (value) =>
    typeof value === 'number' && value >= min && value <= max;
const whole =
  (min: number, max: number): Check =>
  (value) =>
    Number.isInteger(value) && range(min, max)(value);
const oneOf =
  (...allowed: string[]): Check =>
  (value) =>
    typeof value === 'string' && allowed.includes(value);
const nullable =
  (check: Check): Check =>
  (value) =>
    value === null || check(value);
const optional =
  (check: Check): Check =>
  (value) =>
    value === undefined || check(value);
const listOf =
  (check: Check): Check =>
  (value) =>
    Array.isArray(value) && value.every(check);
const shape =
  (fields: Record<string, Check>): Check =>
  (value) =>
    isObject(value) &&
    Object.keys(value).every((key) => Object.hasOwn(fields, key)) &&
    Object.entries(fields).every(([key, check]) => check(value[key]));

/** Only links that are safe to open. */
const webUrl: Check = (value) => typeof value === 'string' && /^https?:\/\/\S+$/.test(value);
const isoTime: Check = (value) =>
  typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(value) &&
  !Number.isNaN(Date.parse(value));
/** A day that exists: JavaScript turns 30 February into 2 March. */
const isoDay: Check = (value) =>
  typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(value)) &&
  new Date(value).toISOString().startsWith(value);
const localised = shape({ de: text, en: text });

/** The Alps and the land around them, a little larger than the project region. */
const latitude = range(45.5, 49);
const longitude = range(9, 14.5);
const elevation = nullable(range(200, 4000));
const age = optional(whole(0, 120));
const birthYear = optional(whole(1900, 2100));
const groupSize = optional(whole(1, 20));

const observation = (value: Check): Check =>
  shape({
    value: nullable(value),
    sourceUrl: webUrl,
    // Some sources name only the day of a report.
    observedAt: nullable((time) => isoTime(time) || isoDay(time)),
    fetchedAt: isoTime,
    validUntil: nullable(isoTime),
    evidence: oneOf('direct', 'trail-report', 'station', 'resort', 'model', 'unknown'),
    notes: optional(localised),
  });

const tariffFields = shape({
  product: oneOf('single-ascent', 'day-pass', 'entry', 'parking', 'toll'),
  amountCents: whole(0, 100_000),
  currency: oneOf('EUR'),
  unit: oneOf('person', 'vehicle', 'family'),
  minAge: age,
  maxAge: age,
  minBirthYear: birthYear,
  maxBirthYear: birthYear,
  maxAdults: groupSize,
  maxChildren: groupSize,
  required: flag,
  conditions: optional(localised),
});
/** A family ticket is useless without the size of the group. */
const groupIsKnown: Check = (value) =>
  !isObject(value) ||
  value['unit'] !== 'family' ||
  ('maxAdults' in value && 'maxChildren' in value);

const DESTINATION_CHECKS: Record<keyof Destination, Check> = {
  id: (value) => typeof value === 'string' && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(value),
  name: text,
  region: text,
  country: oneOf('DE', 'AT', 'IT'),
  website: webUrl,
  location: shape({ lat: latitude, lon: longitude, elevationM: elevation }),
  parking: nullable(shape({ lat: latitude, lon: longitude, name: text })),
  kind: oneOf('hill', 'trail'),
  lengthM: nullable(range(10, 20_000)),
  ascentMinutes: nullable(range(1, 400)),
  elevationGainM: nullable(range(1, 2000)),
  access: oneOf('walk', 'lift', 'both', 'unknown'),
  difficulty: oneOf('easy', 'moderate', 'hard', 'unknown'),
  minAge: nullable(whole(0, 18)),
  ownSledAllowed: observation(flag),
  familySuitable: observation(flag),
  snow: observation(shape({ depthCm: range(0, 1000), location: text })),
  status: observation(oneOf('open', 'closed', 'partial', 'scheduled', 'unknown')),
  tariffs: observation(listOf((value) => tariffFields(value) && groupIsKnown(value))),
  webcamUrl: nullable(webUrl),
  openingHours: nullable(localised),
  hints: nullable(localised),
  category: oneOf('official', 'local-tip', 'mapped'),
  smallChildrenUrl: nullable(webUrl),
  recommendations: listOf(shape({ title: text, url: webUrl })),
  origin: oneOf('curated'),
};

/** Names of the fields that are wrong. Empty = the entry is valid. */
export function destinationErrors(entry: unknown): string[] {
  if (!isObject(entry)) return ['entry'];
  const wrong = Object.entries(DESTINATION_CHECKS)
    .filter(([key, check]) => !check(entry[key]))
    .map(([key]) => key);
  const extra = Object.keys(entry).filter((key) => !Object.hasOwn(DESTINATION_CHECKS, key));
  return [...wrong, ...extra];
}

function isDestination(entry: unknown): entry is Destination {
  return destinationErrors(entry).length === 0;
}

/**
 * Reads the content of the registry file.
 * strict = true throws on the first error (tests). strict = false leaves bad entries out.
 */
export function parseRegistry(raw: unknown, strict: boolean): Destination[] {
  const entries = isObject(raw) ? raw['destinations'] : undefined;
  if (!Array.isArray(entries)) {
    if (strict) throw new Error('registry: "destinations" is not a list');
    return [];
  }
  const result = new Map<string, Destination>();
  entries.forEach((entry: unknown, index) => {
    if (isDestination(entry) && !result.has(entry.id)) {
      result.set(entry.id, entry);
    } else if (strict) {
      const fields = destinationErrors(entry).join(', ') || 'duplicate id';
      throw new Error(`registry: entry ${index} is wrong: ${fields}`);
    }
  });
  return [...result.values()];
}

/** Curated registry, validated. */
export function loadRegistry(strict = false): Destination[] {
  return parseRegistry(registryFile, strict);
}
