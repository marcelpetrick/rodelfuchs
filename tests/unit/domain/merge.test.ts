// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import type { Status } from '../../../src/contract/types';
import { mergeDestinations } from '../../../src/domain/merge';
import { destination, hoursAgo, observation } from '../../fixtures/domain/builders';

describe('mergeDestinations', () => {
  const at = (id: string, lat: number) =>
    destination({
      id,
      name: 'Rodelbahn Musteralm',
      location: { lat, lon: 11.5, elevationM: 1000 },
    });
  const checked = at('checked', 47.5);
  const near = at('near', 47.501);
  const far = at('far', 47.52);

  it.each([[[far, near]], [[near, far]]])('joins the nearest live run in any order', (live) => {
    const merged = mergeDestinations([checked], live);
    expect(merged.map(({ ids }) => ids)).toEqual([['checked', 'near'], ['far']]);
  });

  describe('status', () => {
    const merged = (
      registry: [Status | null, string | null],
      live: [Status | null, string | null],
    ) => {
      const status = ([value, observedAt]: [Status | null, string | null]) => ({
        status: observation(value, { observedAt }),
      });
      const [entry] = mergeDestinations(
        [{ ...checked, ...status(registry) }],
        [{ ...near, ...status(live), origin: 'live' as const }],
      );
      return [entry?.destination.status.value, entry?.destination.origin];
    };

    it('does not bring back an older status when a newer live one has expired', () => {
      expect(merged(['closed', hoursAgo(72)], ['unknown', hoursAgo(49)])).toEqual([
        'unknown',
        'live',
      ]);
    });
    it('keeps the registry when the live entry is older, equal or has no time', () => {
      expect(merged(['closed', hoursAgo(1)], ['unknown', hoursAgo(49)])[0]).toBe('closed');
      expect(merged(['closed', hoursAgo(1)], ['unknown', hoursAgo(1)])[0]).toBe('closed');
      expect(merged(['closed', null], ['unknown', null])[0]).toBe('closed');
      expect(merged(['closed', hoursAgo(9)], [null, hoursAgo(1)])[0]).toBe('closed');
    });
    it('takes the newer known status, and the live one when equal', () => {
      expect(merged(['closed', hoursAgo(9)], ['open', hoursAgo(1)])).toEqual(['open', 'live']);
      expect(merged(['closed', hoursAgo(1)], ['open', hoursAgo(1)])).toEqual(['open', 'live']);
      expect(merged(['closed', hoursAgo(1)], ['open', hoursAgo(9)])).toEqual(['closed', 'curated']);
      expect(merged([null, null], ['open', hoursAgo(9)])).toEqual(['open', 'live']);
      expect(merged([null, null], ['unknown', hoursAgo(9)])).toEqual([null, 'curated']);
    });
  });
});
