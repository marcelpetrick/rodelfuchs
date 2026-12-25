// SPDX-License-Identifier: GPL-3.0-or-later
// Reads the height tiles exactly. A canvas is no way to do that: some browsers change the pixels
// that a page reads back, as a protection against tracking, and one wrong bit is up to 256 m.

export interface PngImage {
  width: number;
  height: number;
  channels: 3 | 4;
  data: Uint8Array;
}

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const IHDR = 0x49484452;
const IDAT = 0x49444154;

/** Unpacks zlib data with the browser's own code. */
async function inflate(parts: Uint8Array<ArrayBuffer>[], size: number): Promise<Uint8Array> {
  const { readable, writable } = new DecompressionStream('deflate');
  const writer = writable.getWriter();
  // Broken data also makes the reader fail, and that error is the one that counts.
  for (const part of parts) writer.write(part).catch(() => undefined);
  writer.close().catch(() => undefined);
  const reader = readable.getReader();
  const result = new Uint8Array(size);
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (length + value.length > size) throw new Error('PNG: wrong size');
    result.set(value, length);
    length += value.length;
  }
  if (length !== size) throw new Error('PNG: wrong size');
  return result;
}

/** The neighbour that is closest to left + up - corner. */
function paeth(left: number, up: number, corner: number): number {
  const byLeft = Math.abs(up - corner);
  const byUp = Math.abs(left - corner);
  const byCorner = Math.abs(left + up - 2 * corner);
  if (byLeft <= byUp && byLeft <= byCorner) return left;
  return byUp <= byCorner ? up : corner;
}

/** Turns the differences to the neighbours back into the bytes of the picture. */
function unfilter(raw: Uint8Array, stride: number, rows: number, channels: number): Uint8Array {
  const data = new Uint8Array(rows * stride);
  for (let row = 0; row < rows; row += 1) {
    const from = row * (stride + 1);
    const to = row * stride;
    const type = raw[from] as number;
    if (type > 4) throw new Error('PNG: unknown filter');
    for (let i = 0; i < stride; i += 1) {
      const left = i >= channels ? (data[to + i - channels] as number) : 0;
      const up = row > 0 ? (data[to + i - stride] as number) : 0;
      let guess = 0;
      if (type === 1) guess = left;
      else if (type === 2) guess = up;
      else if (type === 3) guess = (left + up) >> 1;
      else if (type === 4) {
        const corner = row > 0 && i >= channels ? (data[to + i - stride - channels] as number) : 0;
        guess = paeth(left, up, corner);
      }
      // A byte keeps only the last 8 bits, as the format wants it.
      data[to + i] = (raw[from + 1 + i] as number) + guess;
    }
  }
  return data;
}

/**
 * Reads a PNG of the expected size with 8 bits for each of 3 or 4 colours, not interlaced. Throws
 * for all others, before it takes any memory for the picture.
 */
export async function decodePng(
  file: Uint8Array<ArrayBuffer>,
  width = 256,
  height = 256,
): Promise<PngImage> {
  if (file.length < 33 || SIGNATURE.some((byte, i) => file[i] !== byte)) {
    throw new Error('PNG: not a PNG');
  }
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  if (view.getUint32(12) !== IHDR) throw new Error('PNG: not a PNG');
  const [bits, colours, interlaced] = [file[24], file[25], file[28]];
  if (bits !== 8 || (colours !== 2 && colours !== 6) || interlaced !== 0) {
    throw new Error('PNG: this kind is not supported');
  }
  if (view.getUint32(16) !== width || view.getUint32(20) !== height) {
    throw new Error('PNG: wrong size');
  }
  const channels = colours === 2 ? 3 : 4;
  const parts: Uint8Array<ArrayBuffer>[] = [];
  for (let at = 8; at + 12 <= file.length; at += 12 + view.getUint32(at)) {
    if (view.getUint32(at + 4) !== IDAT) continue;
    parts.push(file.subarray(at + 8, at + 8 + view.getUint32(at)));
  }
  const stride = width * channels;
  const raw = await inflate(parts, height * (stride + 1));
  return { width, height, channels, data: unfilter(raw, stride, height, channels) };
}

/** Heights in metres from the Terrarium code: R * 256 + G + B / 256 - 32768. */
export function terrariumHeights({ data, channels }: PngImage): Float32Array {
  const heights = new Float32Array(data.length / channels);
  for (let i = 0; i < heights.length; i += 1) {
    const at = i * channels;
    const [red, green, blue] = [data[at], data[at + 1], data[at + 2]] as [number, number, number];
    heights[i] = red * 256 + green + blue / 256 - 32_768;
  }
  return heights;
}
