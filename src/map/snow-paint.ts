// SPDX-License-Identifier: GPL-3.0-or-later
// Paints one tile of the snow map: coloured steps, lines between them, hatching without a value.
// Runs in the web worker, so nothing here touches the page.
import type { LatLon } from '../contract/types';
import {
  FIELD_MIN_STRENGTH,
  SAMPLE_SIZE,
  sampleDepth,
  sampleField,
  sampleHeight,
  sampleReach,
  type SnowField,
} from '../domain/snow-field';
import {
  heightTileOf,
  latOf,
  lonOf,
  MAX_HEIGHT_ZOOM,
  MIN_SNOW_ZOOM,
  tilePosition,
  type TileId,
} from './tiles';

/** A colour starts at each of these depths in cm. */
export const SNOW_STEPS = [1, 10, 20, 40, 70, 100, 150, 200] as const;

export type SnowTheme = 'light' | 'dark';

/**
 * From ice blue over violet to plum. The stations go from white to dark blue, so nobody takes one
 * for the other. The lightness changes at every step, so the steps differ without any hue.
 */
export const RAMPS: Record<SnowTheme, { steps: string[]; line: string; hatch: string }> = {
  light: {
    steps: ['#dff1f3', '#c5e0ec', '#b0cae7', '#a5b0e0', '#a494d6', '#a275c6', '#a055ae', '#96358c'],
    line: '#35206b',
    hatch: '#5f6f82',
  },
  dark: {
    steps: ['#12303a', '#174352', '#22546e', '#3a628e', '#5c6ca8', '#8072ba', '#a47ac6', '#c784c8'],
    line: '#0a1220',
    hatch: '#9fb0c6',
  },
};

/** The step of a depth, -1 below the first one. */
export function stepOf(depthCm: number): number {
  let step = -1;
  while (step + 1 < SNOW_STEPS.length && depthCm >= (SNOW_STEPS[step + 1] as number)) step += 1;
  return step;
}

/** 256 x 256 heights of a tile, or undefined when they are not there. */
export type HeightSource = (tile: TileId) => Float32Array | undefined;

export interface TileJob {
  tile: TileId;
  /** Points along one side: 256, or more on a sharp screen. */
  size: number;
  theme: SnowTheme;
  field: SnowField;
  heights: HeightSource;
}

const TILE = 256;
const BORDER = 2;
const PADDED = TILE + 2 * BORDER;

/** The heights of a tile with a border of two points from its neighbours. */
function padHeights(tile: TileId, heights: HeightSource): Float32Array | null {
  const own = heights(tile);
  if (!own) return null;
  const padded = new Float32Array(PADDED * PADDED);
  const sides = [-1, 0, 1].map((y) =>
    [-1, 0, 1].map((x) =>
      x === 0 && y === 0 ? own : heights({ z: tile.z, x: tile.x + x, y: tile.y + y }),
    ),
  );
  const clampToTile = (value: number): number => Math.min(TILE - 1, Math.max(0, value));
  for (let row = 0; row < PADDED; row += 1) {
    const y = row - BORDER;
    const inside = y >= 0 && y < TILE;
    if (inside) padded.set(own.subarray(y * TILE, (y + 1) * TILE), row * PADDED + BORDER);
    for (let column = 0; column < PADDED; column += 1) {
      if (inside && column === BORDER) column += TILE;
      const x = column - BORDER;
      const next = sides[Math.floor(y / TILE) + 1]?.[Math.floor(x / TILE) + 1];
      padded[row * PADDED + column] = (
        next
          ? next[((y + TILE) % TILE) * TILE + ((x + TILE) % TILE)]
          : // The neighbour is not there yet: go on with the last own height.
            own[clampToTile(y) * TILE + clampToTile(x)]
      ) as number;
    }
  }
  return padded;
}

/**
 * Weights of three neighbours for a smooth surface (quadratic B-spline). Straight lines between
 * the heights would give the snow lines corners.
 */
function weights(position: number): [first: number, a: number, b: number, c: number] {
  const centre = Math.round(position);
  const t = position - centre;
  return [centre - 1 + BORDER, 0.5 * (0.5 - t) ** 2, 0.75 - t * t, 0.5 * (0.5 + t) ** 2];
}

export interface TileValues {
  /** size + 2: a frame of one point around the tile, for the lines at its edges. */
  stride: number;
  depth: Float32Array;
  strength: Float32Array;
}

/** Depth and strength for each point of a tile. The strength is 0 where no height is good enough. */
export function calculateTile({ tile, size, field, heights }: TileJob): TileValues {
  const stride = size + 2;
  const depth = new Float32Array(stride * stride);
  const strength = new Float32Array(stride * stride);
  const result = { stride, depth, strength };
  const own = heightTileOf(tile);
  const canKnow = field.rows > 0 && tile.z >= MIN_SNOW_ZOOM;
  const padded = canKnow ? padHeights(own, heights) : null;
  if (!padded) return result;

  const scale = 2 ** (own.z - tile.z);
  /** Position of a point in the height tile. The value of a height lies in its centre. */
  const inHeights = (index: number, position: number, origin: number): number =>
    ((position + (index - 0.5) / size) * scale - origin) * TILE - 0.5;
  const columns = Array.from({ length: stride }, (_, i) => weights(inHeights(i, tile.x, own.x)));
  const lons = columns.map((_, i) => lonOf(tile.x + (i - 0.5) / size, tile.z));
  const line = new Float32Array(PADDED);
  const sample = new Float64Array(SAMPLE_SIZE);
  for (let row = 0; row < stride; row += 1) {
    const [top, a, b, c] = weights(inHeights(row, tile.y, own.y));
    for (let i = 0; i < PADDED; i += 1) {
      const at = top * PADDED + i;
      line[i] =
        a * (padded[at] as number) +
        b * (padded[at + PADDED] as number) +
        c * (padded[at + 2 * PADDED] as number);
    }
    const lat = latOf(tile.y + (row - 0.5) / size, tile.z);
    for (let column = 0; column < stride; column += 1) {
      sampleField(field, lat, lons[column] as number, sample);
      const reach = sampleReach(sample);
      if (reach === 0) continue;
      const [first, d, e, f] = columns[column] as [number, number, number, number];
      const heightM =
        d * (line[first] as number) +
        e * (line[first + 1] as number) +
        f * (line[first + 2] as number);
      const at = row * stride + column;
      depth[at] = sampleDepth(sample, heightM);
      strength[at] = reach * sampleHeight(sample, heightM);
    }
  }
  return result;
}

/**
 * The height of the ground at a point, or null without heights. It always comes from the finest
 * tiles, so the value of a place does not change with the zoom of the map.
 */
export function heightAt(point: LatLon, heights: HeightSource): number | null {
  const z = MAX_HEIGHT_ZOOM;
  const { x, y } = tilePosition(point, z);
  const tile = { z, x: Math.floor(x), y: Math.floor(y) };
  const padded = padHeights(tile, heights);
  if (!padded) return null;
  const [left, ...across] = weights((x - tile.x) * TILE - 0.5);
  const [top, ...down] = weights((y - tile.y) * TILE - 0.5);
  let sum = 0;
  down.forEach((byRow, row) =>
    across.forEach((byColumn, column) => {
      sum += byRow * byColumn * (padded[(top + row) * PADDED + left + column] as number);
    }),
  );
  return sum;
}

const clamp = (value: number): number => Math.min(1, Math.max(0, value));
const rgb = (hex: string): [number, number, number] => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];

const AREA_ALPHA = 0.86;
const LINE_ALPHA = 0.8;
const HATCH_ALPHA = 0.32;
/** A grey veil between the hatching: a small gap must not look like ground without snow. */
const VEIL_ALPHA = 0.14;
/** Distance of the hatching lines, a divisor of 256: so the pattern goes on in the next tile. */
const HATCH_GAP = 16;
/** The colour fades in over this much strength, but never looks like nearly no snow. */
const FADE = 0.35;
const FADE_FROM = 0.65;

/** How much of a point the nearest line covers. */
function lineCover(depthCm: number, step: number, slope: number, wide: number): number {
  if (slope === 0) return 0;
  const below = step < 0 ? -Infinity : (SNOW_STEPS[step] as number);
  const above = SNOW_STEPS[step + 1] ?? Infinity;
  const distance = Math.min(depthCm - below, above - depthCm) / slope;
  // On a steep slope the lines come so close that they would cover the colours.
  const room = clamp(((above - below) / slope - 2 * wide) / (5 * wide));
  return clamp(wide / 2 + 0.5 - distance) * room;
}

/** A tile that only says "no data". The page shows it at once, before anything has loaded. */
export function hatchTile(size: number, theme: SnowTheme): Uint8ClampedArray<ArrayBuffer> {
  const colour = rgb(RAMPS[theme].hatch);
  /** Points of the canvas for one point of the page. */
  const sharp = size / TILE;
  const gap = HATCH_GAP * sharp;
  const pixels = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const to = (y * size + x) * 4;
      const place = (x + y) % gap;
      const cover = clamp(sharp / 2 + 0.5 - Math.abs(place - gap / 2) * Math.SQRT1_2);
      pixels.set(colour, to);
      pixels[to + 3] = 255 * (VEIL_ALPHA + (HATCH_ALPHA - VEIL_ALPHA) * cover);
    }
  }
  return pixels;
}

/** The colours of a tile, as red, green, blue and opacity of each point. */
export function paintTile(job: TileJob): Uint8ClampedArray<ArrayBuffer> {
  const { size, theme } = job;
  const { stride, depth, strength } = calculateTile(job);
  const ramp = RAMPS[theme];
  const colours = ramp.steps.map(rgb);
  const lineColour = rgb(ramp.line);
  // Where there is no value, the hatching stays.
  const pixels = hatchTile(size, theme);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const from = (y + 1) * stride + x + 1;
      const to = (y * size + x) * 4;
      const known = strength[from] as number;
      if (known < FIELD_MIN_STRENGTH) continue;
      const value = depth[from] as number;
      const step = stepOf(value);
      const slope = Math.hypot(
        (depth[from + 1] as number) - (depth[from - 1] as number),
        (depth[from + stride] as number) - (depth[from - stride] as number),
      );
      const cover = lineCover(value, step, slope / 2, size / TILE);
      if (step < 0 && cover === 0) {
        pixels[to + 3] = 0;
        continue;
      }
      const colour = colours[Math.max(0, step)] as [number, number, number];
      const area = step < 0 ? 0 : AREA_ALPHA * (1 - cover);
      const alpha = area + LINE_ALPHA * cover;
      const share = (LINE_ALPHA * cover) / alpha;
      for (let i = 0; i < 3; i += 1) {
        pixels[to + i] = (colour[i] as number) * (1 - share) + (lineColour[i] as number) * share;
      }
      const support = clamp((known - FIELD_MIN_STRENGTH) / FADE);
      pixels[to + 3] = 255 * alpha * (FADE_FROM + (1 - FADE_FROM) * support);
    }
  }
  return pixels;
}
