// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it, vi } from 'vitest';
import { readLimited, TooLargeError } from '../../../src/contract/download';

const text = (bytes: Uint8Array): string => new TextDecoder().decode(bytes);

describe('download with a limit', () => {
  it('joins the parts of an answer, up to exactly the limit', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        // The two bytes of "ü" arrive in different parts.
        for (const part of [[0x61, 0xc3], [0xbc], [0x62]]) {
          controller.enqueue(new Uint8Array(part));
        }
        controller.close();
      },
    });
    expect(text(await readLimited(new Response(body), 4))).toBe('aüb');
  });

  it('stops an answer without an end', async () => {
    const cancel = vi.fn();
    let parts = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        parts += 1;
        controller.enqueue(new Uint8Array(10));
      },
      cancel,
    });
    await expect(readLimited(new Response(body), 25)).rejects.toBeInstanceOf(TooLargeError);
    expect(cancel).toHaveBeenCalledOnce();
    expect(parts).toBeLessThan(6);
  });

  it('names the size as the reason, also when the connection cannot be closed', async () => {
    const body = new ReadableStream<Uint8Array>({
      start: (controller) => controller.enqueue(new Uint8Array(10)),
      cancel: () => Promise.reject(new Error('broken')),
    });
    await expect(readLimited(new Response(body), 5)).rejects.toBeInstanceOf(TooLargeError);
  });

  it('checks the size also without a stream', async () => {
    const plain = { body: null, arrayBuffer: () => Promise.resolve(new ArrayBuffer(5)) };
    const response = plain as unknown as Response;
    expect(await readLimited(response, 5)).toHaveLength(5);
    await expect(readLimited(response, 4)).rejects.toBeInstanceOf(TooLargeError);
  });
});
