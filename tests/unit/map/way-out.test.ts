// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, it } from 'vitest';
import { wayOut } from '../../../src/map/map-view';

const box = (left: number, top: number, width: number, height: number): DOMRect =>
  ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect;
/** A phone: the map above the list, a row of buttons at the top, the zoom at the right. */
const map = box(0, 60, 390, 400);
const row = box(12, 72, 270, 46);
const zoom = box(334, 70, 46, 90);
const credits = box(60, 424, 330, 36);
const lids = [row, zoom, credits];

it.each([
  ['stays where it is free', box(100, 200, 92, 44), [0, 0]],
  ['stays also close to a button', box(100, 120, 92, 44), [0, 0]],
  ['comes out from under the buttons', box(100, 80, 92, 44), [0, 46]],
  ['comes up from behind the credits', box(100, 420, 92, 44), [0, -48]],
  ['goes the shortest way', box(300, 100, 92, 44), [-10, 68]],
  ['comes in from outside', box(-60, 200, 92, 44), [68, 0]],
  ['comes in from the other corner', box(380, 300, 92, 44), [-90, 0]],
] as const)('REQ-055: a marker %s', (_name, marker, [x, y]) => {
  expect(wayOut(marker, map, lids)).toEqual({ x, y });
});

it('REQ-055: a marker stays when no place is free', () => {
  expect(wayOut(box(100, 200, 92, 44), map, [box(0, 60, 390, 400)])).toBeNull();
});
