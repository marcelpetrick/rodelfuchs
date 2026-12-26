// SPDX-License-Identifier: GPL-3.0-or-later
// The heavy part of the snow map. It runs in a web worker, or in the page when there is none.
import type { LatLon } from '../contract/types';
import {
  buildField,
  checkPoints,
  estimateDepth,
  type CheckedPoints,
  type Estimate,
  type FieldPoint,
  type NoValue,
} from '../domain/snow-field';
import { decodePng, terrariumHeights } from './png';
import { heightAt, paintTile, type SnowTheme } from './snow-paint';
import { tileKey, type TileId } from './tiles';

export type SnowQuestion =
  | { type: 'field'; points: FieldPoint[] }
  /** The file of a height tile. */
  | { type: 'heights'; key: string; file: ArrayBuffer }
  | { type: 'forget'; key: string }
  | { type: 'paint'; tile: TileId; size: number; theme: SnowTheme }
  | { type: 'point'; point: LatLon };

/** How good the stations fit together, and the places in the list of those that do not count. */
export type FieldCheck = Omit<CheckedPoints, 'kept'>;

export interface SnowPoint {
  heightM: number | null;
  value: Estimate | NoValue | 'no-height';
}

interface Results {
  field: FieldCheck;
  heights: true;
  forget: true;
  paint: Uint8ClampedArray<ArrayBuffer>;
  point: SnowPoint;
}

export type SnowRequest = SnowQuestion & { id: number };
export type SnowResponse =
  { id: number; result: Results[keyof Results] } | { id: number; error: string };

type Handler = (request: SnowRequest) => Promise<void>;

/** Keeps the field and the heights, and answers questions about them. */
export function createSnowHost(post: (response: SnowResponse) => void): Handler {
  let field = buildField([]);
  const heights = new Map<string, Float32Array>();
  const source = (tile: TileId): Float32Array | undefined => heights.get(tileKey(tile));

  async function answer(question: SnowQuestion): Promise<Results[keyof Results]> {
    switch (question.type) {
      case 'field': {
        const { kept, leftOut, quality } = checkPoints(question.points);
        field = buildField(kept);
        return { leftOut, quality };
      }
      case 'heights': {
        const picture = await decodePng(new Uint8Array(question.file));
        heights.set(question.key, terrariumHeights(picture));
        return true;
      }
      case 'forget':
        heights.delete(question.key);
        return true;
      case 'paint':
        return paintTile({ ...question, field, heights: source });
      case 'point': {
        const { point } = question;
        const heightM = heightAt(point, source);
        const value = heightM === null ? 'no-height' : estimateDepth(field, point, heightM);
        return { heightM, value };
      }
    }
  }

  return async (request) => {
    const { id } = request;
    try {
      post({ id, result: await answer(request) });
    } catch (error) {
      post({ id, error: String(error) });
    }
  };
}

export interface Calculator {
  /** Never settles after dispose(). */
  ask<T extends SnowQuestion>(question: T): Promise<Results[T['type']]>;
  dispose(): void;
}

/** A worker that owes an answer and says nothing for this long counts as broken. */
export const SILENCE_MS = 10_000;
/**
 * The last part of this time has its own timer. After sleep a timer can run before the answer that
 * already waits, and then the page still reads the answer.
 */
const LAST_CHANCE_MS = 2_000;

/**
 * The page side. When the worker breaks or falls silent, the page calculates itself. The field and the heights are
 * lost then, so "restart" has to send them again.
 */
export function createCalculator(createWorker: () => Worker, restart: () => void): Calculator {
  const open = new Map<number, { resolve(result: never): void; reject(error: Error): void }>();
  let nextId = 1;
  let disposed = false;
  let worker: Worker | null = null;

  let silence: ReturnType<typeof setTimeout> | undefined;
  /** Starts the time again. In the page there is no worker to wait for. */
  let listen = (): void => undefined;

  const receive = (response: SnowResponse): void => {
    const waiting = open.get(response.id);
    open.delete(response.id);
    listen();
    if (!waiting) return;
    if ('error' in response) waiting.reject(new Error(response.error));
    else waiting.resolve(response.result as never);
  };
  let send: (request: SnowRequest) => void = createSnowHost(receive);

  try {
    const started = createWorker();
    const inPage = send;
    worker = started;
    send = (request) => started.postMessage(request);
    started.addEventListener('message', ({ data }: MessageEvent<SnowResponse>) => receive(data));
    const goOnInPage = (): void => {
      if (disposed || send === inPage) return;
      started.terminate();
      clearTimeout(silence);
      listen = () => undefined;
      send = inPage;
      const lost = [...open.values()];
      open.clear();
      for (const { reject } of lost) reject(new Error('The snow worker broke'));
      restart();
    };
    listen = () => {
      clearTimeout(silence);
      if (open.size > 0) {
        silence = setTimeout(() => {
          silence = setTimeout(goOnInPage, LAST_CHANCE_MS);
        }, SILENCE_MS - LAST_CHANCE_MS);
      }
    };
    // A worker file that cannot load gives an event, not an exception.
    started.addEventListener('error', goOnInPage);
  } catch {
    // The page does the work.
  }

  return {
    ask: (question) =>
      new Promise((resolve, reject) => {
        const id = nextId;
        nextId += 1;
        open.set(id, { resolve, reject });
        if (open.size === 1) listen();
        send({ ...question, id });
      }),
    dispose() {
      disposed = true;
      clearTimeout(silence);
      open.clear();
      worker?.terminate();
    },
  };
}
