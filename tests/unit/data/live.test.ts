// SPDX-License-Identifier: GPL-3.0-or-later
// Runs the real parsers once against the real servers and prints a report.
// Off by default: a foreign server must not break the build. Run it with
//   LIVE=1 npx vitest run tests/unit/data/live.test.ts
import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadLive } from './live';

const output = process.env['LIVE_OUTPUT'];

describe.runIf(process.env['LIVE'] === '1')('live servers', () => {
  it('answers with records from every source', async () => {
    const result = await loadLive();
    if (output) writeFileSync(output, JSON.stringify(result));
    for (const source of result.sources) {
      const own = result.stations.filter(({ providerId }) => providerId === source.id);
      const depths = own.flatMap(({ depthCm }) => (depthCm === null ? [] : [depthCm]));
      const times = own
        .filter(({ depthCm }) => depthCm !== null)
        .flatMap(({ observedAt }) => (observedAt === null ? [] : [observedAt]))
        .sort();
      console.info(
        source.id,
        source.status,
        source.error,
        `records=${String(source.recordCount)} shown=${String(own.length)} withDepth=${String(depths.length)}`,
        `min=${String(Math.min(...depths))} max=${String(Math.max(...depths))}`,
        `oldest=${String(times[0])} newest=${String(times.at(-1))}`,
      );
    }
    console.info(
      'sledding',
      result.destinations
        .map(({ status }) => status.value)
        .sort()
        .join(' '),
    );
    expect(result.sources.map(({ status }) => status)).toEqual(result.sources.map(() => 'ok'));
  }, 120_000);
});
