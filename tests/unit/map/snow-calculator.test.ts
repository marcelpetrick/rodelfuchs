// SPDX-License-Identifier: GPL-3.0-or-later
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FieldPoint } from '../../../src/domain/snow-field';
import {
  createCalculator,
  createSnowHost,
  SILENCE_MS,
  type SnowRequest,
  type SnowResponse,
} from '../../../src/map/snow-calculator';
import { MAX_HEIGHT_ZOOM, tileAt, tileKey } from '../../../src/map/tiles';
import { terrariumPng } from '../../fixtures/map/png';

const HERE = { lat: 47.3, lon: 11.5 };
const POINTS: FieldPoint[] = [1000, 1400, 1800, 2200].map((heightM, i) => ({
  lat: HERE.lat + i / 50,
  lon: HERE.lon,
  heightM,
  depthCm: heightM / 20,
}));

class FakeWorker extends EventTarget {
  sent: SnowRequest[] = [];
  terminated = false;
  postMessage(request: SnowRequest): void {
    this.sent.push(request);
  }
  terminate(): void {
    this.terminated = true;
  }
  answer(data: SnowResponse): void {
    this.dispatchEvent(new MessageEvent('message', { data }));
  }
}

describe('snow host', () => {
  it('answers from the field and the heights that it got', async () => {
    const answers: SnowResponse[] = [];
    const handle = createSnowHost((answer) => answers.push(answer));
    const point = { type: 'point', point: HERE } as const;
    await handle({ id: 2, type: 'field', points: POINTS });
    // The others cannot say anything about the lowest and the highest station.
    expect(answers.pop()).toMatchObject({ id: 2, result: { quality: { count: 2 }, leftOut: [] } });
    await handle({ id: 3, ...point });
    expect(answers.pop()).toEqual({ id: 3, result: { heightM: null, value: 'no-height' } });

    const key = tileKey(tileAt(HERE, MAX_HEIGHT_ZOOM));
    const file = terrariumPng(() => 1600).buffer;
    await handle({ id: 4, type: 'heights', key, file });
    expect(answers.pop()).toEqual({ id: 4, result: true });
    await handle({ id: 5, ...point });
    const { result } = answers.pop() as { result: { heightM: number; value: object } };
    expect(result.heightM).toBeCloseTo(1600, 1);
    expect(result.value).toMatchObject({ depthCm: expect.closeTo(80, 0) as number });

    await handle({ id: 6, type: 'paint', tile: tileAt(HERE, 10), size: 256, theme: 'light' });
    expect((answers.pop() as { result: Uint8ClampedArray }).result).toHaveLength(256 * 256 * 4);

    await handle({ id: 7, type: 'forget', key });
    expect(answers.pop()).toEqual({ id: 7, result: true });
    await handle({ id: 8, ...point });
    expect(answers.pop()).toMatchObject({ result: { value: 'no-height' } });
  });

  it('does not believe a station that is extremely far from the others', async () => {
    const answers: SnowResponse[] = [];
    const handle = createSnowHost((answer) => answers.push(answer));
    const points = POINTS.map((point) => ({ ...point, depthCm: 22 }));
    const wrong = { ...HERE, heightM: 1600, depthCm: 400 };
    await handle({ id: 1, type: 'field', points: [wrong, ...points] });
    const key = tileKey(tileAt(HERE, MAX_HEIGHT_ZOOM));
    await handle({ id: 2, type: 'heights', key, file: terrariumPng(() => 1600).buffer });
    await handle({ id: 3, type: 'point', point: HERE });
    const { result } = answers[2] as { result: { value: { depthCm: number } } };
    expect(result.value.depthCm).toBeLessThan(30);
    expect(answers[0]).toMatchObject({ result: { leftOut: [0] } });
  });

  it('says which request failed', async () => {
    const answers: SnowResponse[] = [];
    const handle = createSnowHost((answer) => answers.push(answer));
    await handle({ id: 1, type: 'heights', key: 'a', file: new ArrayBuffer(8) });
    expect(answers).toEqual([{ id: 1, error: 'Error: PNG: not a PNG' }]);
    // A picture of another size is no height tile.
    await handle({ id: 2, type: 'heights', key: 'a', file: terrariumPng(() => 1, 8).buffer });
    expect(answers[1]).toMatchObject({ id: 2, error: expect.stringContaining('size') as string });
  });
});

describe('snow calculator', () => {
  afterEach(() => vi.useRealTimers());

  const paint = { type: 'paint', tile: { z: 1, x: 0, y: 0 }, size: 256, theme: 'dark' } as const;

  it('gives each answer to its question', async () => {
    const worker = new FakeWorker();
    const calculator = createCalculator(() => worker as unknown as Worker, vi.fn());
    const first = calculator.ask({ type: 'forget', key: 'a' });
    const second = calculator.ask(paint);
    expect(worker.sent.map(({ id, type }) => [id, type])).toEqual([
      [1, 'forget'],
      [2, 'paint'],
    ]);
    worker.answer({ id: 2, error: 'broken' });
    worker.answer({ id: 1, result: true });
    // An answer that nobody waits for.
    worker.answer({ id: 9, result: true });
    await expect(first).resolves.toBe(true);
    await expect(second).rejects.toThrow('broken');
    calculator.dispose();
    expect(worker.terminated).toBe(true);
  });

  it('never answers after the end', async () => {
    const worker = new FakeWorker();
    const calculator = createCalculator(() => worker as unknown as Worker, vi.fn());
    const answer = vi.fn();
    void calculator.ask(paint).then(answer, answer);
    calculator.dispose();
    worker.answer({ id: 1, result: true });
    worker.dispatchEvent(new Event('error'));
    await Promise.resolve();
    expect(answer).not.toHaveBeenCalled();
  });

  it('goes on in the page when the worker breaks, and asks for a new start', async () => {
    const worker = new FakeWorker();
    const restart = vi.fn();
    const calculator = createCalculator(() => worker as unknown as Worker, restart);
    const lost = calculator.ask(paint);
    worker.dispatchEvent(new Event('error'));
    await expect(lost).rejects.toThrow('worker');
    expect(restart).toHaveBeenCalledOnce();
    expect(worker.terminated).toBe(true);
    await expect(calculator.ask({ type: 'forget', key: 'a' })).resolves.toBe(true);
    calculator.dispose();
  });

  it('does not wait for ever for a worker that says nothing', async () => {
    vi.useFakeTimers();
    const worker = new FakeWorker();
    const restart = vi.fn();
    const calculator = createCalculator(() => worker as unknown as Worker, restart);
    // A worker that owes nothing may be silent.
    vi.advanceTimersByTime(2 * SILENCE_MS);
    const [first, second] = [calculator.ask(paint), calculator.ask(paint)];
    second.catch(() => undefined);
    vi.advanceTimersByTime(SILENCE_MS - 1);
    // Slow is not silent: each answer starts the time again.
    worker.answer({ id: 1, result: true });
    await first;
    vi.advanceTimersByTime(SILENCE_MS - 1);
    expect(restart).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(restart).toHaveBeenCalledOnce();
    expect(worker.terminated).toBe(true);
    await expect(second).rejects.toThrow('worker');
    // Now the page answers, and nothing is left to run out.
    await expect(calculator.ask({ type: 'forget', key: 'a' })).resolves.toBe(true);
    worker.dispatchEvent(new Event('error'));
    vi.advanceTimersByTime(2 * SILENCE_MS);
    expect(restart).toHaveBeenCalledOnce();
    calculator.dispose();
  });

  it('reads the answer that waited while the computer slept', async () => {
    vi.useFakeTimers();
    const worker = new FakeWorker();
    const restart = vi.fn();
    const calculator = createCalculator(() => worker as unknown as Worker, restart);
    const asked = calculator.ask(paint);
    // The timer runs first, only then the page gets the message.
    vi.advanceTimersToNextTimer();
    expect(restart).not.toHaveBeenCalled();
    worker.answer({ id: 1, result: true });
    await expect(asked).resolves.toBe(true);
    vi.advanceTimersByTime(2 * SILENCE_MS);
    expect(restart).not.toHaveBeenCalled();
    expect(worker.terminated).toBe(false);
    calculator.dispose();
  });

  it('works without web workers', async () => {
    const restart = vi.fn();
    const calculator = createCalculator(() => {
      throw new Error('no workers');
    }, restart);
    await expect(calculator.ask({ type: 'forget', key: 'a' })).resolves.toBe(true);
    expect(restart).not.toHaveBeenCalled();
  });
});

describe('snow worker', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('connects the host with the messages of the page', async () => {
    const page = Object.assign(new EventTarget(), { postMessage: vi.fn() });
    vi.stubGlobal('self', page);
    await import('../../../src/map/snow-worker');
    const ask = (data: SnowRequest): boolean =>
      page.dispatchEvent(new MessageEvent('message', { data }));
    ask({ id: 1, type: 'forget', key: 'a' });
    await vi.waitFor(() =>
      expect(page.postMessage).toHaveBeenCalledWith({ id: 1, result: true }, { transfer: [] }),
    );
    // The picture moves to the page instead of being copied.
    ask({ id: 2, type: 'paint', tile: { z: 1, x: 0, y: 0 }, size: 256, theme: 'dark' });
    await vi.waitFor(() => expect(page.postMessage).toHaveBeenCalledTimes(2));
    const [answer, options] = page.postMessage.mock.calls[1] as [
      { result: Uint8ClampedArray },
      { transfer: ArrayBuffer[] },
    ];
    expect(options.transfer).toEqual([answer.result.buffer]);
  });
});
