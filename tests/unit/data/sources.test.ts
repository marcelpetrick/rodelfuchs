// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import registry from '../../../registry/sources.json';

describe('list of sources', () => {
  it('rejects no address that the page uses', () => {
    const used = registry.active.flatMap(({ endpoints }) => endpoints);
    const rejected = registry.rejected.flatMap(({ endpoints }) => endpoints);
    expect(rejected.filter((endpoint) => used.includes(endpoint))).toEqual([]);
  });

  it('names the address and the terms of avalanche.report', () => {
    const entry = registry.rejected.find(({ name }) => name === 'avalanche.report');
    expect(entry?.endpoints).toEqual([
      'https://static.avalanche.report/weather_stations/stations.geojson',
    ]);
    // The audit names a licence, so "no licence was found" is wrong.
    expect(entry?.reason).toContain('exclude stations of other operators');
  });
});
