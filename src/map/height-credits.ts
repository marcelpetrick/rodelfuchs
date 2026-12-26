// SPDX-License-Identifier: GPL-3.0-or-later
// The words that the sources of the heights ask for: docs/licences.md.
interface Credit {
  text: string;
  url?: string;
}

/** The map shows these while the snow map is on: their licences ask for it. */
export const HEIGHT_CREDITS: readonly Credit[] = [
  {
    text: 'Terrain Tiles (Mapzen)',
    url: 'https://github.com/tilezen/joerd/blob/master/docs/attribution.md',
  },
  {
    text: 'Europe terrain data produced using Copernicus data and information funded by the European Union - EU-DEM layers',
  },
  {
    text: 'Austria terrain data © offene Daten Österreichs – Digitales Geländemodell (DGM) Österreich',
  },
  { text: 'CC BY 3.0 AT', url: 'https://creativecommons.org/licenses/by/3.0/at/deed.de' },
];

/**
 * "About" always shows all. The last two are in the public domain and take no room on the map. The
 * weather uses heights from SRTM and GMTED2010 too (src/domain/block-heights.ts).
 */
export const ALL_HEIGHT_CREDITS: readonly Credit[] = [
  ...HEIGHT_CREDITS,
  { text: 'SRTM and GMTED2010 terrain data courtesy of the U.S. Geological Survey' },
  { text: 'Global ETOPO1 terrain data U.S. National Oceanic and Atmospheric Administration' },
];
