// SPDX-License-Identifier: GPL-3.0-or-later
import type { Station } from '../../contract/types';
import type { GetJson } from '../http';
import * as p from '../parse';

export const AVALANCHE_URL = 'https://wiski.tirol.gv.at/lawine/produkte/ogd.geojson';
const PAGE = 'https://www.data.gv.at/katalog/datasets/bb43170b-30fb-48aa-893f-51c60d27056f';

/**
 * The licence (CC BY 4.0) covers the stations of these two services of Tyrol.
 * It excludes the stations of all other operators, so the page does not show them.
 */
const LICENSED = /^(?:LWD|HD) Tirol(?:\/(?:LWD|HD) Tirol)*$/;

export function parseAvalanche(answer: unknown, now: number): Station[] {
  const fetchedAt = new Date(now).toISOString();
  return p.requireList(p.objectOf(answer)['features']).flatMap((item): Station[] => {
    const feature = p.objectOf(item);
    const props = p.objectOf(feature['properties']);
    const [lon, lat, altitude] = p.listOf(p.objectOf(feature['geometry'])['coordinates']);
    const place = p.position(lat, lon);
    const id = p.text(feature['id']);
    const name = p.text(props['name']);
    const operator = p.text(props['operator']);
    if (id === null || name === null || place === null) return [];
    if (operator === null || !LICENSED.test(operator)) return [];
    const depthCm = p.depth(props['HS']);
    return [
      {
        id: `tirol-ogd:${id}`,
        providerId: 'tirol-ogd',
        name,
        operator,
        location: { ...place, elevationM: p.elevation(altitude) },
        depthCm,
        // HSD is the change of the depth. N24 is precipitation, not snow depth.
        change24hCm: p.change(props['HSD24'], depthCm),
        change48hCm: p.change(props['HSD48'], depthCm),
        change72hCm: p.change(props['HSD72'], depthCm),
        temperatureC: p.temperature(props['LT']),
        // Already in km/h, see docs/source-audit.md.
        windKmh: p.wind(props['WG']),
        observedAt: p.instant(props['date'], now),
        fetchedAt,
        kind: 'measured',
        sourceUrl: PAGE,
      },
    ];
  });
}

export async function loadAvalanche(get: GetJson, now: () => number): Promise<Station[]> {
  const answer = await get(AVALANCHE_URL);
  return parseAvalanche(answer, now());
}
