// SPDX-License-Identifier: GPL-3.0-or-later
// Which tile lies where: the usual Web Mercator tiles of 256 x 256 points.
import type { LatLon } from '../contract/types';

export interface TileId {
  z: number;
  x: number;
  y: number;
}

/** Finer heights would only cost more data: the snow does not change within 50 m. */
export const MAX_HEIGHT_ZOOM = 11;

/** Below this zoom of the map the heights are so coarse that a valley gets the snow of its mountains. */
export const MIN_SNOW_ZOOM = 8;

export const tileKey = ({ z, x, y }: TileId): string => `${z}/${x}/${y}`;

/** The place of a point in units of tiles, with fractions. */
export function tilePosition({ lat, lon }: LatLon, zoom: number): { x: number; y: number } {
  const size = 2 ** zoom;
  const angle = (lat * Math.PI) / 180;
  return {
    x: ((lon + 180) / 360) * size,
    y: ((1 - Math.asinh(Math.tan(angle)) / Math.PI) / 2) * size,
  };
}

export function tileAt(point: LatLon, zoom: number): TileId {
  const { x, y } = tilePosition(point, zoom);
  return { z: zoom, x: Math.floor(x), y: Math.floor(y) };
}

export const lonOf = (x: number, zoom: number): number => (x / 2 ** zoom) * 360 - 180;

export const latOf = (y: number, zoom: number): number =>
  (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** zoom))) * 180) / Math.PI;

export function tileBox({ z, x, y }: TileId) {
  return { north: latOf(y, z), south: latOf(y + 1, z), west: lonOf(x, z), east: lonOf(x + 1, z) };
}

/** One zoom step below the map. */
export const heightZoom = (zoom: number): number =>
  Math.min(MAX_HEIGHT_ZOOM, Math.max(0, zoom - 1));

/** The height tile that covers a tile of the map. */
export function heightTileOf({ z, x, y }: TileId): TileId {
  const zoom = heightZoom(z);
  const size = 2 ** (z - zoom);
  return { z: zoom, x: Math.floor(x / size), y: Math.floor(y / size) };
}
