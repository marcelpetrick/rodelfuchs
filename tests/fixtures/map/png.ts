// SPDX-License-Identifier: GPL-3.0-or-later
// Writes small PNG files for tests, with a chosen filter for each row.
import { crc32, deflateSync } from 'node:zlib';

function chunk(type: string, data: Uint8Array): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const check = Buffer.alloc(4);
  check.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, check]);
}

const paeth = (a: number, b: number, c: number): number => {
  const [pa, pb, pc] = [Math.abs(b - c), Math.abs(a - c), Math.abs(a + b - 2 * c)];
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};

export interface PngOptions {
  channels?: 3 | 4;
  /** Filter type of a row, 0 to 4. */
  filter?: (row: number) => number;
  /** Bytes 8 to 12 of the header: depth, colour type, compression, filter, interlace. */
  header?: number[];
  /** Splits the compressed data into this many IDAT chunks. */
  parts?: number;
}

export function encodePng(
  width: number,
  height: number,
  pixels: Uint8Array,
  options: PngOptions = {},
): Uint8Array<ArrayBuffer> {
  const { channels = 3, filter = () => 0, parts = 1 } = options;
  const stride = width * channels;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let row = 0; row < height; row += 1) {
    const type = filter(row);
    raw[row * (stride + 1)] = type;
    for (let i = 0; i < stride; i += 1) {
      const at = row * stride + i;
      const left = i >= channels ? (pixels[at - channels] ?? 0) : 0;
      const up = row > 0 ? (pixels[at - stride] ?? 0) : 0;
      const corner = row > 0 && i >= channels ? (pixels[at - stride - channels] ?? 0) : 0;
      const guess = [0, left, up, (left + up) >> 1, paeth(left, up, corner)][type] ?? 0;
      raw[row * (stride + 1) + 1 + i] = ((pixels[at] ?? 0) - guess) & 255;
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set(options.header ?? [8, channels === 3 ? 2 : 6, 0, 0, 0], 8);
  const data = deflateSync(raw);
  const size = Math.ceil(data.length / parts);
  const file = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('tEXt', Buffer.from('Comment\0test')),
    ...Array.from({ length: parts }, (_, i) =>
      chunk('IDAT', data.subarray(i * size, (i + 1) * size)),
    ),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  return new Uint8Array(file);
}

/** A tile of 256 x 256 heights in the Terrarium code: height = R * 256 + G + B / 256 - 32768. */
export function terrariumPng(
  height: (x: number, y: number) => number,
  size = 256,
): Uint8Array<ArrayBuffer> {
  const pixels = new Uint8Array(size * size * 3);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const value = Math.round((height(x, y) + 32_768) * 256);
      pixels.set([value >> 16, (value >> 8) & 255, value & 255], (y * size + x) * 3);
    }
  }
  return encodePng(size, size, pixels, { filter: () => 1 });
}
