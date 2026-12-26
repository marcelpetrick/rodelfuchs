// SPDX-License-Identifier: GPL-3.0-or-later
// Makes src/domain/block-heights.ts: the low and the high ground of each field of the weather on
// the map. It reads the height tiles that the snow map uses too. The page never does this.
//
//   node scripts/block-heights.ts            writes the table
//   node scripts/block-heights.ts --zoom 9   the same with finer tiles, to compare
//
// Behind a proxy, set NODE_USE_ENV_PROXY=1. Run it again only when the grid changes.
import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { HEIGHT_TILES } from '../config/csp.ts';
import { fieldAt, GRID } from '../src/domain/weather-grid.ts';
import { decodePng, terrariumHeights } from '../src/map/png.ts';
import { latOf, lonOf, tileAt, tileKey } from '../src/map/tiles.ts';

const TARGET = 'src/domain/block-heights.ts';
const SIZE = 256;
/** 5 % of a field lie below "low" and 5 % above "high": single gorges and peaks do not count. */
const SHARE = 0.05;
const { values: options } = parseArgs({ options: { zoom: { type: 'string', default: '8' } } });
const zoom = Number(options.zoom);

const first = tileAt({ lat: GRID.north, lon: GRID.west }, zoom);
const last = tileAt({ lat: GRID.south, lon: GRID.east }, zoom);
const fields: number[][] = Array.from({ length: GRID.columns * GRID.rows }, () => []);
const sources = new Set<string>();
let count = 0;

for (let y = first.y; y <= last.y; y += 1) {
  for (let x = first.x; x <= last.x; x += 1) {
    const url = `${HEIGHT_TILES}${tileKey({ z: zoom, x, y })}.png`;
    const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
    const names = response.headers.get('x-amz-meta-x-imagery-sources') ?? 'unknown';
    // For example "srtm/N47E011.tif": the folder names the source.
    for (const name of names.split(',')) sources.add(name.trim().split('/')[0] ?? name);
    const heights = terrariumHeights(await decodePng(new Uint8Array(await response.arrayBuffer())));
    count += 1;
    heights.forEach((height, index) => {
      const lat = latOf(y + (Math.floor(index / SIZE) + 0.5) / SIZE, zoom);
      const lon = lonOf(x + ((index % SIZE) + 0.5) / SIZE, zoom);
      const field = fieldAt({ lat, lon });
      if (field !== null) fields[field]?.push(height);
    });
  }
}

const rounded = (value: number): number => Math.round(value / 10) * 10;
const table = fields.map((heights) => {
  heights.sort((a, b) => a - b);
  const at = (share: number): number =>
    rounded(heights[Math.floor(share * (heights.length - 1))] as number);
  return [at(SHARE), at(1 - SHARE)];
});
const rows = Array.from({ length: GRID.rows }, (_, row) =>
  table
    .slice(row * GRID.columns, (row + 1) * GRID.columns)
    .map(([low, high]) => `[${low}, ${high}]`)
    .join(', '),
);

writeFileSync(
  TARGET,
  `// SPDX-License-Identifier: GPL-3.0-or-later
// Made by scripts/block-heights.ts. Do not change it by hand: run "node scripts/block-heights.ts".
// Low and high ground of each field in metres: 5 % of its ground lie below, 5 % above.
// Calculated from Terrain Tiles (Mapzen), zoom ${zoom}. Credits: docs/licences.md.

/** In the order of gridPoints: from the south-west to the east, then the next row to the north. */
// prettier-ignore
export const BLOCK_HEIGHTS: readonly (readonly [low: number, high: number])[] = [
${rows.map((row) => `  ${row},`).join('\n')}
];
`,
  'utf8',
);
console.log(`${TARGET}: ${table.length} fields from ${count} tiles at zoom ${zoom}`);
console.log(`Points in a field: ${Math.min(...fields.map(({ length }) => length))} or more`);
console.log(`Sources of the heights: ${[...sources].sort().join(', ')}`);
