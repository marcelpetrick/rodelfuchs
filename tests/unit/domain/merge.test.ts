// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { mergeDestinations } from '../../../src/domain/merge';
import { destination } from '../../fixtures/domain/builders';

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
});
