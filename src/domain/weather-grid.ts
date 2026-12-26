// SPDX-License-Identifier: GPL-3.0-or-later
// The 120 fields of the weather on the map. No other code in here: scripts/block-heights.ts also
// reads this file, without the build.
import type { LatLon } from '../contract/types';

/** The same region as for the data sources. 120 points are the most that one download may ask for. */
export const GRID = { south: 46.3, north: 48.5, west: 9.4, east: 13.9, columns: 12, rows: 10 };

const LAT_STEP = (GRID.north - GRID.south) / GRID.rows;
const LON_STEP = (GRID.east - GRID.west) / GRID.columns;

/** The corners of a field. The first one lies in the south-west. */
export function gridBox(index: number) {
  const south = GRID.south + Math.floor(index / GRID.columns) * LAT_STEP;
  const west = GRID.west + (index % GRID.columns) * LON_STEP;
  return { south, west, north: south + LAT_STEP, east: west + LON_STEP };
}

export function gridPoints(): LatLon[] {
  return Array.from({ length: GRID.columns * GRID.rows }, (_, index) => {
    const { south, west } = gridBox(index);
    return { lat: south + LAT_STEP / 2, lon: west + LON_STEP / 2 };
  });
}

/** The number of the field with this point, or null outside of the region. */
export function fieldAt({ lat, lon }: LatLon): number | null {
  const row = Math.floor((lat - GRID.south) / LAT_STEP);
  const column = Math.floor((lon - GRID.west) / LON_STEP);
  const isInside = row >= 0 && row < GRID.rows && column >= 0 && column < GRID.columns;
  return isInside ? row * GRID.columns + column : null;
}
