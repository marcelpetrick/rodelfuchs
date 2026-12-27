// SPDX-License-Identifier: GPL-3.0-or-later

/** The answer is larger than any real one. */
export class TooLargeError extends Error {}

/**
 * Reads an answer, but never more than "maxBytes". A broken or hostile server could otherwise
 * fill the memory of the tab. It counts the unpacked bytes.
 */
export async function readLimited(
  response: Response,
  maxBytes: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const reader = response.body?.getReader();
  if (!reader) {
    const all = new Uint8Array(await response.arrayBuffer());
    if (all.length > maxBytes) throw new TooLargeError();
    return all;
  }
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > maxBytes) {
      // Nobody waits for the end of the connection, and its error would hide the reason.
      reader.cancel().catch(() => undefined);
      throw new TooLargeError();
    }
    parts.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}
