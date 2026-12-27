// SPDX-License-Identifier: GPL-3.0-or-later
/** Map region that the page covers. Records outside are dropped. */
export const REGION = { south: 46.3, north: 48.5, west: 9.4, east: 13.9 };

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export const LIMITS = {
  timeoutMs: 15_000,
  /** The largest real answer (sledding places, 2026-12-27) has 1 MB. */
  maxAnswerBytes: 8_000_000,
  retries: 2,
  backoffMs: 1_000,
  maxParallel: 4,
  refreshMs: 15 * MINUTE,
  cooldownMs: 60_000,
  /** The weather service counts by the minute. After "limit reached" the page waits this long. */
  limitPauseMs: MINUTE,
  /** Up to this much more, by chance: two phones in one home must not ask together. */
  limitSpreadMs: 15_000,
  /** The worker must report "ready" in this time, or the main thread takes over. */
  workerReadyMs: 5_000,
  /**
   * A request without an answer after this time means a dead worker. A slow run is much shorter:
   * even 40 downloads with every retry, four at a time, end within 9 minutes.
   */
  requestMs: 10 * MINUTE,
  /** After this time the page goes on without the local storage. */
  storageMs: 2_000,
  weatherFreshMs: HOUR,
  /** Shorter than "fresh", so that a new forecast is there before the old one counts as old. */
  weatherReloadMs: 45 * MINUTE,
  /** Older cached forecasts are not shown at all. */
  weatherMaxAgeMs: 12 * HOUR,
  weatherBatch: 40,
  /** An older snow depth says nothing about today: it becomes "no reading". */
  maxReadingAgeMs: 14 * 24 * HOUR,
  /** Clocks of stations may run a little ahead. */
  maxClockSkewMs: 15 * MINUTE,
  /** An "open" or "closed" flag counts for this time after its last edit. */
  statusValidMs: 48 * HOUR,
  /** Sensor noise on bare ground: -5 cm up to 0 cm means no snow. */
  noiseCm: -5,
  maxDepthCm: 1_000,
} as const;
