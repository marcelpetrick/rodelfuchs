// SPDX-License-Identifier: GPL-3.0-or-later
import { afterEach, describe, expect, it, vi } from 'vitest';
import { decodePng, terrariumHeights } from '../../../src/map/png';
import { encodePng, terrariumPng, type PngOptions } from '../../fixtures/map/png';

/** Pixels without a pattern that a filter could hide. */
const noise = (length: number): Uint8Array =>
  Uint8Array.from({ length }, (_, i) => (i * 7919 + ((i * i) >> 3) * 31) & 255);

describe('PNG decoder', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([0, 1, 2, 3, 4])('reads rows with filter %i', async (type) => {
    for (const channels of [3, 4] as const) {
      const pixels = noise(9 * 7 * channels);
      const file = encodePng(9, 7, pixels, { channels, filter: () => type });
      const image = await decodePng(file, 9, 7);
      expect(image).toMatchObject({ width: 9, height: 7, channels });
      expect([...image.data]).toEqual([...pixels]);
    }
  });

  it('reads mixed filters and data in several parts', async () => {
    const pixels = noise(20 * 20 * 3);
    const file = encodePng(20, 20, pixels, { filter: (row) => row % 5, parts: 4 });
    expect([...(await decodePng(file, 20, 20)).data]).toEqual([...pixels]);
  });

  it('refuses what it cannot read exactly', async () => {
    const broken = (options: PngOptions): Uint8Array<ArrayBuffer> =>
      encodePng(4, 4, noise(48), options);
    await expect(decodePng(new Uint8Array(50))).rejects.toThrow('not a PNG');
    await expect(decodePng(new Uint8Array(3))).rejects.toThrow('not a PNG');
    await expect(decodePng(broken({ header: [16, 2, 0, 0, 0] }))).rejects.toThrow('kind');
    await expect(decodePng(broken({ header: [8, 3, 0, 0, 0] }))).rejects.toThrow('kind');
    await expect(decodePng(broken({ header: [8, 2, 0, 0, 1] }))).rejects.toThrow('kind');
    await expect(decodePng(broken({ filter: () => 5 }), 4, 4)).rejects.toThrow('filter');
    // The header promises four channels, the data has three.
    await expect(decodePng(broken({ header: [8, 6, 0, 0, 0] }), 4, 4)).rejects.toThrow('size');
    await expect(decodePng(broken({}).slice(0, 80), 4, 4)).rejects.toThrow();
    const change = (at: number, value: number): Uint8Array<ArrayBuffer> => {
      const file = broken({});
      file[at] = value;
      return file;
    };
    // The first part is no header.
    await expect(decodePng(change(12, 0))).rejects.toThrow('not a PNG');
    // The data has more rows than the header says.
    await expect(decodePng(change(23, 2), 4, 2)).rejects.toThrow('size');
  });

  it('checks the size before it unpacks anything', async () => {
    const unpack = vi.fn();
    vi.stubGlobal('DecompressionStream', unpack);
    const claim = encodePng(4, 4, noise(48));
    new DataView(claim.buffer).setUint32(16, 60_000);
    new DataView(claim.buffer).setUint32(20, 60_000);
    await expect(decodePng(claim)).rejects.toThrow('size');
    // As many points as a height tile, but not its shape.
    await expect(decodePng(encodePng(512, 128, noise(512 * 128 * 3)))).rejects.toThrow('size');
    expect(unpack).not.toHaveBeenCalled();
  });

  it('gives heights to a fraction of a metre', async () => {
    const height = (x: number, y: number): number => x * 12.5 - y * 3.25 - 20;
    const heights = terrariumHeights(await decodePng(terrariumPng(height, 16), 16, 16));
    expect(heights).toHaveLength(256);
    expect(heights[0]).toBe(-20);
    expect(heights[5 * 16 + 3]).toBe(height(3, 5));
  });
});
