// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { buildField, type FieldPoint } from '../../../src/domain/snow-field';
import {
  calculateTile,
  heightAt,
  paintTile,
  RAMPS,
  SNOW_STEPS,
  stepOf,
  type HeightSource,
} from '../../../src/map/snow-paint';
import { heightTileOf, tileAt, tileBox, type TileId } from '../../../src/map/tiles';

const HERE = { lat: 47.3, lon: 11.5 };
const points = (depth: (heightM: number) => number): FieldPoint[] =>
  [600, 1000, 1400, 1800, 2200].map((heightM, i) => ({
    lat: HERE.lat + 0.04 * Math.sin(i * 2),
    lon: HERE.lon + 0.06 * Math.cos(i * 2),
    heightM,
    depthCm: depth(heightM),
  }));

/** One ground for all tiles: a function of the place in the world, so tiles must fit together. */
const ground = (height: (x: number, y: number) => number): HeightSource => {
  const made = new Map<string, Float32Array>();
  return ({ x, y }) => {
    const known =
      made.get(`${x}/${y}`) ??
      Float32Array.from({ length: 65_536 }, (_, i) =>
        height(x * 256 + (i % 256), y * 256 + Math.floor(i / 256)),
      );
    made.set(`${x}/${y}`, known);
    return known;
  };
};
const hills = ground((x, y) => 1300 + 500 * Math.sin(x / 19) * Math.cos(y / 23));
const flat = (heightM: number): HeightSource => ground(() => heightM);

const TILE = tileAt(HERE, 11);
const snow = buildField(points((heightM) => heightM / 20));

describe('tiles', () => {
  it('finds the tile of a point and its box', () => {
    expect(tileAt(HERE, 9)).toEqual({ z: 9, x: 272, y: 179 });
    const box = tileBox(TILE);
    expect(box.south).toBeLessThan(HERE.lat);
    expect(box.north).toBeGreaterThan(HERE.lat);
    expect(box.west).toBeLessThan(HERE.lon);
    expect(box.east).toBeGreaterThan(HERE.lon);
  });

  it('takes the heights one zoom step below, and never above step 11', () => {
    expect(heightTileOf({ z: 10, x: 545, y: 359 })).toEqual({ z: 9, x: 272, y: 179 });
    expect(heightTileOf({ z: 14, x: 8 * 5 + 3, y: 8 * 7 + 1 })).toEqual({ z: 11, x: 5, y: 7 });
    expect(heightTileOf({ z: 0, x: 0, y: 0 })).toEqual({ z: 0, x: 0, y: 0 });
  });
});

describe('snow colours', () => {
  /** Lightness L* of a colour. */
  const lightness = (hex: string): number => {
    const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => {
      const value = parseInt(hex.slice(at, at + 2), 16) / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return 116 * Math.cbrt(0.2126 * r + 0.7152 * g + 0.0722 * b) - 16;
  };

  it('have one colour for each step, and more snow is always darker or always lighter', () => {
    for (const [theme, sign] of [
      ['light', -1],
      ['dark', 1],
    ] as const) {
      const values = RAMPS[theme].steps.map(lightness);
      expect(values).toHaveLength(SNOW_STEPS.length);
      // The difference in lightness alone tells two steps apart, for every kind of eye.
      values.slice(1).forEach((value, i) => {
        expect((value - (values[i] ?? 0)) * sign, `${theme} ${i}`).toBeGreaterThan(4.5);
      });
    }
  });

  it('put a depth into its step', () => {
    expect([0, 0.9, 1, 9.9, 10, 45, 199, 200, 900].map(stepOf)).toEqual([
      -1, -1, 0, 0, 1, 3, 6, 7, 7,
    ]);
  });
});

/** Colour and opacity in the middle of a tile. */
function middle(pixels: Uint8ClampedArray, size: number): number[] {
  const at = ((size / 2) * size + size / 2) * 4;
  return [...pixels.slice(at, at + 4)];
}
const paint = (heights: HeightSource, field = snow, tile: TileId = TILE, size = 256) =>
  paintTile({ tile, size, theme: 'light', field, heights });
const drawn = (pixels: Uint8ClampedArray): number =>
  pixels.filter((_, i) => i % 4 === 3).reduce((sum: number, alpha) => sum + Number(alpha > 0), 0);

describe('snow tile', () => {
  it('has the colour of its depth, and nothing where the ground is bare', () => {
    const [r, g, b, alpha] = middle(paint(flat(1500)), 256);
    // About 75 cm.
    const hex = `#${[r, g, b].map((v) => (v ?? 0).toString(16).padStart(2, '0')).join('')}`;
    expect(hex).toBe(RAMPS.light.steps[4]);
    expect(alpha).toBeGreaterThan(150);
    expect(drawn(paint(flat(1500), buildField(points(() => 0))))).toBe(0);
  });

  it('hatches a place without a value, in one pattern over all tiles', () => {
    const none = buildField([]);
    const pixels = paint(flat(1500), none);
    const alphas = [...pixels.filter((_, i) => i % 4 === 3)];
    // A veil everywhere, so a small gap does not look like bare ground, and stronger lines on it.
    const [veil = 0, strongest = 0] = [...new Set(alphas)]
      .sort((a, b) => a - b)
      .filter((_, i, all) => i === 0 || i === all.length - 1);
    expect(veil).toBeGreaterThan(20);
    expect(strongest).toBeGreaterThan(2 * veil);
    expect(alphas.filter((alpha) => alpha > veil).length).toBeLessThan(256 ** 2 / 4);
    // The same without any heights: a failed download is "no data" too.
    expect(paint(() => undefined)).toEqual(pixels);
    // Too high for the stations.
    expect(paint(flat(3500))).toEqual(pixels);
  });

  it('never has a value below zoom 8, where the ground is too coarse', () => {
    const look = (zoom: number): Uint8ClampedArray =>
      paint(flat(1500), snow, tileAt(HERE, zoom), 256);
    expect(look(7)).toEqual(paint(flat(1500), buildField([])));
    expect(look(8)).not.toEqual(look(7));
  });

  it('keeps a strong colour up to the hatching', () => {
    const pixels = paint(flat(1400), buildField(points(() => 100)), tileAt(HERE, 8));
    const step = RAMPS.light.steps[5] ?? '';
    const colour = [1, 3, 5].map((at) => parseInt(step.slice(at, at + 2), 16));
    let [least, most] = [255, 0];
    for (let at = 0; at < pixels.length; at += 4) {
      if (!colour.every((value, i) => pixels[at + i] === value)) continue;
      least = Math.min(least, pixels[at + 3] ?? 0);
      most = Math.max(most, pixels[at + 3] ?? 0);
    }
    expect(most).toBeGreaterThan(210);
    // It still fades a little, but deep snow never looks like nearly none.
    expect(least).toBeLessThan(most);
    expect(least).toBeGreaterThan(0.6 * most);
  });

  it('draws a dark line where the depth passes a step', () => {
    // From west to east the ground rises through several steps.
    const start = heightTileOf(TILE).x * 256;
    const slope = ground((x) => 700 + (x - start) * 5);
    const pixels = paint(slope, snow, TILE, 256);
    const { depth, stride } = calculateTile({
      tile: TILE,
      size: 256,
      theme: 'light',
      field: snow,
      heights: slope,
    });
    /** Brightness of the points on a line, and of the coloured points between the lines. */
    const [lines, areas]: [number[], number[]] = [[], []];
    for (let x = 2; x < 254; x += 1) {
      const value = depth[129 * stride + x + 1] ?? 0;
      const at = (128 * 256 + x) * 4;
      const bright = (pixels[at] ?? 0) + (pixels[at + 1] ?? 0) + (pixels[at + 2] ?? 0);
      const off = Math.min(...SNOW_STEPS.map((step) => Math.abs(step - value)));
      if (off < 0.05) lines.push(bright);
      else if (off > 1 && value > SNOW_STEPS[0]) areas.push(bright);
    }
    expect(lines.length).toBeGreaterThan(0);
    expect(Math.max(...lines)).toBeLessThan(Math.min(...areas));
  });

  it('goes from bare ground to the last colour', () => {
    const start = heightTileOf(TILE).x * 256;
    const deep = buildField(points((heightM) => Math.max(0, (heightM - 1000) / 4)));
    const pixels = paint(
      ground((x) => 500 + (x - start - 128) * 14),
      deep,
    );
    const row = Array.from({ length: 256 }, (_, x) => {
      const at = (128 * 256 + x) * 4;
      return [...pixels.slice(at, at + 4)];
    });
    expect(row.some(([, , , alpha]) => alpha === 0)).toBe(true);
    const last = RAMPS.light.steps.at(-1) ?? '';
    const channels = [1, 3, 5].map((at) => parseInt(last.slice(at, at + 2), 16));
    expect(row.some((point) => channels.every((value, i) => point[i] === value))).toBe(true);
  });

  it.each([8, 11, 13])('fits to its neighbours at zoom %i', (zoom) => {
    const tile = tileAt(HERE, zoom);
    // One of the edges is also an edge between two height tiles.
    for (const first of [tile, { ...tile, x: tile.x | 1 }, { ...tile, x: tile.x | 7 }]) {
      const size = 256;
      const job = { size, theme: 'light', field: snow, heights: hills } as const;
      const left = calculateTile({ ...job, tile: first });
      const right = calculateTile({ ...job, tile: { ...first, x: first.x + 1 } });
      const below = calculateTile({ ...job, tile: { ...first, y: first.y + 1 } });
      const { stride } = left;
      for (let i = 1; i <= size; i += 15) {
        // The frame around a tile holds the first pixels of the next one.
        expect(left.depth[i * stride + size + 1]).toBeCloseTo(
          right.depth[i * stride + 1] ?? NaN,
          3,
        );
        expect(left.depth[(size + 1) * stride + i]).toBeCloseTo(below.depth[stride + i] ?? NaN, 3);
      }
    }
  });

  it('uses its own edge until the next heights are there', () => {
    const own = heightTileOf(TILE);
    const alone: HeightSource = (tile) =>
      tile.x === own.x && tile.y === own.y ? flat(1500)(tile) : undefined;
    expect(middle(paint(alone), 256)).toEqual(middle(paint(flat(1500)), 256));
  });

  it('knows the height of a point', () => {
    expect(heightAt(HERE, flat(1234))).toBeCloseTo(1234, 1);
    expect(heightAt(HERE, () => undefined)).toBeNull();
  });
});
