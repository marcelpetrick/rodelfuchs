// SPDX-License-Identifier: GPL-3.0-or-later
// Estimates the snow depth between the stations. The result is a calculation, never a measurement:
// it must not reach the ranking, the filters or the snow value of a place (D-116).
//
// Method: depth = a + b * height, fitted near each point of a coarse grid, plus what the near
// stations differ from that line. How well it works: docs/data-quality.md.
import type { LatLon, Station } from '../contract/types';
import { isFresh, SNOW_MAX_AGE_HOURS } from './freshness';

/** One reading, reduced to what the calculation needs. */
export interface FieldPoint extends LatLon {
  heightM: number;
  depthCm: number;
}

/** No value further away from the nearest station. */
export const FIELD_MAX_DISTANCE_KM = 25;
/** Stations up to this distance support a value. */
export const FIELD_RADIUS_KM = 40;
export const FIELD_MIN_STATIONS = 3;
/** No value further above the highest or below the lowest supporting station. */
export const FIELD_HEIGHT_MARGIN_M = 300;
/** Below this strength there is no value: the popup says so and the hatching wins. */
export const FIELD_MIN_STRENGTH = 0.3;

const KM_PER_DEGREE = 111.2;
const CELL_KM = 5;
const LAT_STEP = CELL_KM / KM_PER_DEGREE;
/** The same width in km at the latitude of the Alps south of Munich. */
const LON_STEP = LAT_STEP / Math.cos((47.3 * Math.PI) / 180);
/** Weight of a station in the line: exp(-(distance / REACH_KM)^2). */
const REACH_KM = 16;
/** Pulls the slope to its usual size where all stations lie at about the same height. */
const USUAL_CM_PER_M = 0.04;
const PULL_M2 = 12_000;
/** Reach of the correction by near stations. */
const NEAR_KM = 25;
const NEAR_COUNT = 6;
const NEAR_SOFTEN_KM = 2;
/**
 * The grid knows the distance to the nearest station only at its corners. Between them it can be
 * wrong by half a diagonal, so the value ends this much earlier.
 */
const FADE_END_KM = FIELD_MAX_DISTANCE_KM - (CELL_KM * Math.SQRT2) / 2;
const FADE_START_KM = 14;
/** The value fades over this height before the limit. */
const FADE_HEIGHT_M = 150;
/** Below a lowest station that measured less snow than this, the ground may count as bare. */
const BARE_CM = 5;
/** So many stations must measure less than BARE_CM for that: a single one may be wrong. */
const BARE_STATIONS = 2;
/** Never less than this share of the smallest supporting reading: snow all around is no bare ground. */
const FLOOR_SHARE = 0.25;
/** Never more than this share of the deepest reading near the point: 10 % for a deeper spot. */
export const FIELD_CEILING_SHARE = 1.1;
/** A corner of the grid is up to one diagonal away, so these readings are near the point too. */
const LIMITS_KM = FIELD_RADIUS_KM - CELL_KM * Math.SQRT2;
/**
 * A lone station still gives values together with others that are this far away: a corner of the
 * grid between them reaches both. In a trial this ended at about 57 km.
 */
const LONE_REACH_KM = 58;
/**
 * A station further away changes nothing in the estimate of a place: one diagonal to the corner,
 * NEAR_KM to a station of the correction, FIELD_RADIUS_KM to the end of its line. That makes 72 km;
 * the rest is reserve, because the fast distance is not exact.
 */
const INFLUENCE_KM = 80;
/**
 * A station is left out when it is this far from the estimate of the others, and one of the two is
 * more than OUTLIER_TIMES the other. Two cases get more room: too little snow, because wind and sun
 * really clear a place, and a place where the others alone give no value, such as a high summit.
 */
const TOO_MUCH_CM = 150;
const UNSURE_CM = 250;
const OUTLIER_TIMES = 4;
/** The map knows the ground less well than a station knows its height: 8 % more error at zoom 8. */
export const FIELD_GROUND_SHARE = 1.1;

/** Places in the list of numbers of one corner. The first one is the depth at height 0. */
const SLOPE = 1;
const NEAREST = 2;
const LOW = 3;
const HIGH = 4;
const FLOOR = 5;
const CEILING = 6;
const BARE = 7;
const SIZE = 8;
/** A sample also has the share of its corners that have a value. */
const SHARE = 8;
/** Length of the list that sampleField() fills. */
export const SAMPLE_SIZE = 9;

export interface SnowField {
  /** Index of the first row and column. Every field uses the same world-wide grid. */
  south: number;
  west: number;
  rows: number;
  columns: number;
  /** SIZE numbers for each corner. The nearest distance is infinite where nothing is known. */
  values: Float64Array;
  /** The stations behind the values. */
  points: FieldPoint[];
}

export interface Estimate {
  depthCm: number;
  /** 1 = well supported, 0 = no value. */
  strength: number;
}

/** Why there is no value: no station near, too few around it, or the point is too high or low. */
export type NoValue = 'far' | 'few' | 'high' | 'low';

/** Leave-one-out: each station is estimated from the others only. */
export interface FieldQuality {
  /** Stations that the others can estimate. */
  count: number;
  meanCm: number;
  /** 8 of 10 stations are not further off than this. */
  mostCm: number;
}

const clamp = (value: number): number => Math.min(1, Math.max(0, value));

/** Fast distance in km. The error is far below one percent inside the region. */
function kmBetween(a: LatLon, b: LatLon): number {
  const x = (a.lon - b.lon) * Math.cos(((a.lat + b.lat) * Math.PI) / 360);
  return Math.hypot(x, a.lat - b.lat) * KM_PER_DEGREE;
}

/** The stations that the calculation may use: measured, not old, with a known height. */
export function fieldStations(stations: Station[], now: Date): Station[] {
  return stations.filter(
    ({ kind, depthCm, observedAt, location }) =>
      // Ski areas report their slopes, often with artificial snow. They made the result worse.
      kind === 'measured' &&
      depthCm !== null &&
      location.elevationM !== null &&
      isFresh(observedAt, now, SNOW_MAX_AGE_HOURS),
  );
}

interface Line {
  a: number;
  b: number;
  nearestKm: number;
  low: number;
  high: number;
  /** The limits for a value, from the smallest and the deepest reading. */
  floor: number;
  ceiling: number;
  /** 1 when the lowest station measured no snow, 0 from BARE_CM on or without a second bare one. */
  bare: number;
}

/** The local line through the stations around a point, or null without enough of them. */
function fitLine(at: LatLon, points: FieldPoint[]): Line | null {
  let [weights, height, depth] = [0, 0, 0];
  let [nearestKm, low, high] = [Infinity, Infinity, -Infinity];
  let [lowestCm, leastCm, mostCm] = [0, Infinity, 0];
  let bareStations = 0;
  const used: [weight: number, point: FieldPoint][] = [];
  for (const point of points) {
    const km = kmBetween(at, point);
    if (km > FIELD_RADIUS_KM) continue;
    const weight = Math.exp(-((km / REACH_KM) ** 2)) + 1e-6;
    used.push([weight, point]);
    weights += weight;
    height += weight * point.heightM;
    depth += weight * point.depthCm;
    nearestKm = Math.min(nearestKm, km);
    // Of two stations at the lowest height the deeper one counts: snow there is no bare ground.
    if (point.heightM < low) lowestCm = point.depthCm;
    else if (point.heightM === low) lowestCm = Math.max(lowestCm, point.depthCm);
    if (point.depthCm < BARE_CM) bareStations += 1;
    if (km <= LIMITS_KM) {
      leastCm = Math.min(leastCm, point.depthCm);
      mostCm = Math.max(mostCm, point.depthCm);
    }
    low = Math.min(low, point.heightM);
    high = Math.max(high, point.heightM);
  }
  if (used.length < FIELD_MIN_STATIONS) return null;
  height /= weights;
  depth /= weights;
  let [spread, both] = [0, 0];
  for (const [weight, point] of used) {
    spread += weight * (point.heightM - height) ** 2;
    both += weight * (point.heightM - height) * (point.depthCm - depth);
  }
  const pull = PULL_M2 * weights;
  // More height never means less snow here: a wrong sign comes from chance or cold air.
  const b = Math.max(0, (both + USUAL_CM_PER_M * pull) / (spread + pull));
  return {
    a: depth - b * height,
    b,
    nearestKm,
    low,
    high,
    // Without a station that near there is no value anyway, but the number must stay finite.
    floor: Math.min(leastCm, mostCm) * FLOOR_SHARE,
    ceiling: mostCm * FIELD_CEILING_SHARE,
    bare: bareStations < BARE_STATIONS ? 0 : clamp(1 - lowestCm / BARE_CM),
  };
}

type Difference = (index: number) => number;

/**
 * How far each reading lies above its own local line. Calculated once for each station. Low down
 * the line runs below 0. Bare ground fits to that, so it differs only from a line above 0.
 */
function differences(points: FieldPoint[]): Difference {
  const known = new Map<number, number>();
  return (index) => {
    const before = known.get(index);
    if (before !== undefined) return before;
    const point = points[index] as FieldPoint;
    const fitted = fitLine(point, points);
    const onLine = fitted ? fitted.a + fitted.b * point.heightM : point.depthCm;
    const value = point.depthCm - (point.depthCm > 0 ? onLine : Math.max(0, onLine));
    known.set(index, value);
    return value;
  };
}

/** The mean difference of the nearest stations. The nearest one counts most. */
function correction(at: LatLon, points: FieldPoint[], difference: Difference): number {
  const near = points
    .map((point, index) => ({ index, km: kmBetween(at, point) }))
    .filter(({ km }) => km < NEAR_KM)
    .sort((x, y) => x.km - y.km)
    .slice(0, NEAR_COUNT);
  // The small start value lets the correction end softly far away from all stations.
  let [sum, weights] = [0, 0.01];
  for (const { index, km } of near) {
    const weight = (km + NEAR_SOFTEN_KM) ** -2;
    sum += weight * difference(index);
    weights += weight;
  }
  return sum / weights;
}

/** The field for a part of the world-wide grid. */
function fillField(part: Omit<SnowField, 'values' | 'points'>, points: FieldPoint[]): SnowField {
  const difference = differences(points);
  const { south, west, rows, columns } = part;
  const values = new Float64Array(rows * columns * SIZE);
  for (let index = 0; index < rows * columns; index += 1) {
    const at = {
      lat: (south + Math.floor(index / columns)) * LAT_STEP,
      lon: (west + (index % columns)) * LON_STEP,
    };
    const fitted = fitLine(at, points);
    const numbers = fitted
      ? [
          fitted.a + correction(at, points, difference),
          fitted.b,
          fitted.nearestKm,
          fitted.low,
          fitted.high,
          fitted.floor,
          fitted.ceiling,
          fitted.bare,
        ]
      : [0, 0, Infinity, 0, 0, 0, 0, 0];
    values.set(numbers, index * SIZE);
  }
  return { ...part, values, points };
}

/** The field around the points. Without points it is empty. */
export function buildField(points: FieldPoint[]): SnowField {
  if (points.length === 0) return fillField({ south: 0, west: 0, rows: 0, columns: 0 }, []);
  const margin = Math.ceil(FIELD_MAX_DISTANCE_KM / CELL_KM) + 1;
  const range = (values: number[], step: number): [first: number, count: number] => {
    const first = Math.floor(Math.min(...values) / step) - margin;
    return [first, Math.ceil(Math.max(...values) / step) + margin - first + 1];
  };
  const lats = points.map(({ lat }) => lat);
  const lons = points.map(({ lon }) => lon);
  const [south, rows] = range(lats, LAT_STEP);
  const [west, columns] = range(lons, LON_STEP);
  return fillField({ south, west, rows, columns }, points);
}

/** Reads the field between its corners into "out". A corner without a value lowers the share. */
export function sampleField(field: SnowField, lat: number, lon: number, out: Float64Array): void {
  const { values, rows, columns } = field;
  const y = lat / LAT_STEP - field.south;
  const x = lon / LON_STEP - field.west;
  const row = Math.floor(y);
  const column = Math.floor(x);
  out.fill(0);
  if (row < 0 || column < 0 || row > rows - 2 || column > columns - 2) return;
  let share = 0;
  for (let corner = 0; corner < 4; corner += 1) {
    const up = corner >> 1;
    const right = corner & 1;
    const offset = ((row + up) * columns + column + right) * SIZE;
    if (values[offset + NEAREST] === Infinity) continue;
    const weight = (up ? y - row : 1 - y + row) * (right ? x - column : 1 - x + column);
    share += weight;
    for (let index = 0; index < SIZE; index += 1) {
      out[index] = (out[index] as number) + weight * (values[offset + index] as number);
    }
  }
  if (share === 0) return;
  for (let index = 0; index < SIZE; index += 1) out[index] = (out[index] as number) / share;
  out[SHARE] = share;
}

const reachAt = (km: number): number => clamp((FADE_END_KM - km) / (FADE_END_KM - FADE_START_KM));

/** 1 near a station, 0 where the distance or the number of stations rules a value out. */
export const sampleReach = (sample: Float64Array): number =>
  (sample[SHARE] as number) * reachAt(sample[NEAREST] as number);

/**
 * Above the highest station the depth no longer grows: nobody has measured that. The readings
 * around also limit it: a line through a few stations can run far above or below all of them.
 */
export function sampleDepth(sample: Float64Array, heightM: number): number {
  const height = Math.min(heightM, sample[HIGH] as number);
  const onLine = (sample[0] as number) + (sample[SLOPE] as number) * height;
  return Math.min(sample[CEILING] as number, Math.max(sample[FLOOR] as number, onLine));
}

/**
 * 1 between the heights of the stations, 0 from 300 m outside of them. One case has no lower
 * limit: when the lowest station measured bare ground and a second one confirms it, the valley below
 * is bare too.
 */
export function sampleHeight(sample: Float64Array, heightM: number): number {
  const low = sample[LOW] as number;
  const outside = Math.max(low - heightM, heightM - (sample[HIGH] as number));
  const strength = clamp((FIELD_HEIGHT_MARGIN_M - outside) / FADE_HEIGHT_M);
  return heightM < low ? Math.max(strength, sample[BARE] as number) : strength;
}

/** The value at one point, or the reason why there is none. */
export function estimateDepth(
  field: SnowField,
  { lat, lon }: LatLon,
  heightM: number,
): Estimate | NoValue {
  const sample = new Float64Array(SAMPLE_SIZE);
  sampleField(field, lat, lon, sample);
  const reach = sampleReach(sample);
  if (reach < FIELD_MIN_STRENGTH) {
    const isNear = field.points.some(
      (point) => reachAt(kmBetween({ lat, lon }, point)) >= FIELD_MIN_STRENGTH,
    );
    return isNear && (sample[SHARE] as number) < 1 ? 'few' : 'far';
  }
  const strength = reach * sampleHeight(sample, heightM);
  if (strength < FIELD_MIN_STRENGTH) return heightM > (sample[HIGH] as number) ? 'high' : 'low';
  return { depthCm: sampleDepth(sample, heightM), strength };
}

interface Comparison {
  point: FieldPoint;
  /**
   * What the others say about this place. Where they are unsure and the reading is deeper, the most
   * that is possible.
   */
  estimateCm: number;
  /** The map would show this value. Otherwise the place is too far, too high or too low for it. */
  isShown: boolean;
}

/**
 * Estimates a station from the others, through the same grid that the map uses. The answer is null
 * for a station without any other around it. "points" may contain the station itself.
 */
function compare(point: FieldPoint, points: FieldPoint[], heightM: number): Comparison | null {
  const others = points
    .filter((other) => other !== point)
    .map((other) => ({ other, km: kmBetween(point, other) }))
    .filter(({ km }) => km <= INFLUENCE_KM);
  const south = Math.floor(point.lat / LAT_STEP);
  const west = Math.floor(point.lon / LON_STEP);
  const field = fillField(
    { south, west, rows: 2, columns: 2 },
    others.map(({ other }) => other),
  );
  const sample = new Float64Array(SAMPLE_SIZE);
  sampleField(field, point.lat, point.lon, sample);
  const hasLine = sample[SHARE] !== 0;
  const estimateCm = hasLine ? sampleDepth(sample, heightM) : 0;
  if (hasLine && typeof estimateDepth(field, point, heightM) === 'object') {
    return { point, estimateCm, isShown: true };
  }
  if (hasLine && estimateCm >= point.depthCm) return { point, estimateCm, isShown: false };
  const within = (limitKm: number): number[] =>
    others.filter(({ km }) => km <= limitKm).map(({ other }) => other.depthCm);
  const near = within(FIELD_RADIUS_KM);
  const deepestCm = Math.max(...(near.length > 0 ? near : within(LONE_REACH_KM)));
  if (deepestCm === -Infinity) return null;
  // Too few others for a line: their deepest reading still shows whether this one is possible. It
  // says nothing about too little snow, so of two stations only the deeper one can look wrong.
  let possibleCm = deepestCm;
  if (hasLine) {
    // The limit of the map knows only the readings up to LIMITS_KM. Here all of them count.
    sample[CEILING] = Math.max(sample[CEILING] as number, deepestCm);
    possibleCm = sampleDepth(sample, heightM);
  }
  return { point, estimateCm: Math.min(point.depthCm, possibleCm), isShown: false };
}

/**
 * The stations whose place gets a value from the others. "heights" can replace the heights of the
 * stations by those that the map has at their places.
 */
export const leaveOneOut = (
  points: FieldPoint[],
  heights = points.map(({ heightM }) => heightM),
): Comparison[] =>
  points.flatMap((point, index) => {
    const result = compare(point, points, heights[index] as number);
    return result?.isShown ? [result] : [];
  });

export interface CheckedPoints {
  /** The stations that the map may use. */
  kept: FieldPoint[];
  /** Places in the list of those that are extremely far from what the others say. */
  leftOut: number[];
  quality: FieldQuality | null;
}

/**
 * Leaves out the worst station and tests the others again, until all fit. One wrong station also
 * makes its neighbours look wrong, so they must not go in the same step.
 */
export function checkPoints(points: FieldPoint[]): CheckedPoints {
  let kept = points;
  /** Only the stations near the one that went need a new comparison. */
  const known = new Map<FieldPoint, Comparison | null>();
  for (;;) {
    const errors: number[] = [];
    let worst: { point: FieldPoint; error: number } | null = null;
    for (const point of kept) {
      let result = known.get(point);
      if (result === undefined) {
        result = compare(point, kept, point.heightM);
        known.set(point, result);
      }
      if (!result) continue;
      const { estimateCm, isShown } = result;
      const error = Math.abs(estimateCm - point.depthCm);
      // A wrong station spoils the map also where the others alone would give no value.
      if (isShown) errors.push(error);
      const isExtreme =
        estimateCm < point.depthCm
          ? error > (isShown ? TOO_MUCH_CM : UNSURE_CM) &&
            point.depthCm > OUTLIER_TIMES * estimateCm
          : error > UNSURE_CM && estimateCm > OUTLIER_TIMES * point.depthCm;
      if (isExtreme && error > (worst?.error ?? 0)) worst = { point, error };
    }
    if (worst) {
      const { point } = worst;
      kept = kept.filter((other) => other !== point);
      for (const other of kept) {
        if (kmBetween(point, other) <= INFLUENCE_KM) known.delete(other);
      }
      continue;
    }
    const leftOut = points.flatMap((point, index) => (kept.includes(point) ? [] : [index]));
    return { kept, leftOut, quality: qualityOf(errors) };
  }
}

function qualityOf(errors: number[]): FieldQuality | null {
  if (errors.length === 0) return null;
  errors.sort((a, b) => a - b);
  return {
    count: errors.length,
    meanCm: errors.reduce((sum, error) => sum + error, 0) / errors.length,
    mostCm: errors[Math.ceil(errors.length * 0.8) - 1] as number,
  };
}

/** True when a value is possible somewhere in this box. Elsewhere nobody needs the heights. */
export function fieldReaches(
  points: LatLon[],
  box: { south: number; west: number; north: number; east: number },
): boolean {
  return points.some((point) => {
    const lat = Math.min(box.north, Math.max(box.south, point.lat));
    const lon = Math.min(box.east, Math.max(box.west, point.lon));
    return kmBetween(point, { lat, lon }) <= FIELD_MAX_DISTANCE_KM;
  });
}
