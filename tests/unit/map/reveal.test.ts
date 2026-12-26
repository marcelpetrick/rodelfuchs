// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, it } from 'vitest';
import { wayInto } from '../../../src/map/map-view';

const box = (left: number, top: number, width: number, height: number): DOMRect =>
  ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect;
/** A phone: the map from 60 to 536, the time slider above it, the credits below. */
const map = box(0, 60, 320, 476);
const key = box(12, 130, 240, 60);
const credits = box(0, 500, 320, 36);

it.each([
  ['stays when all of it is in view', box(20, 220, 250, 200), [0, 0]],
  ['comes out from under the slider', box(20, 100, 250, 200), [0, 98]],
  ['comes up from behind the credits', box(20, 350, 250, 200), [0, -58]],
  ['comes in from the sides', box(-30, 220, 250, 200), [38, 0]],
  ['and from the other one', box(100, 220, 250, 200), [-38, 0]],
  ['shows its start when it is too high', box(20, 100, 250, 400), [0, 98]],
] as const)('a window %s', (_name, window, [x, y]) => {
  expect(wayInto(window, map, key, credits)).toEqual({ x, y });
});

it('a window beside the slider may reach up to the edge of the map', () => {
  const wide = box(380, 64, 1060, 836);
  const right = box(1090, 132, 280, 220);
  const low = box(1100, 880, 330, 20);
  expect(wayInto(box(600, 60, 250, 200), wide, right, low)).toEqual({ x: 0, y: 12 });
  expect(wayInto(box(1000, 60, 250, 200), wide, right, low)).toEqual({ x: 0, y: 300 });
});
