// SPDX-License-Identifier: GPL-3.0-or-later
import type { Station } from '../../contract/types';
import type { GetJson } from '../http';
import * as p from '../parse';

export const SIAG_URL =
  'https://api-weather.services.siag.it/api/v2/station?categoryId=3&lang=de&format=json';
const PAGE = 'https://wetter.provinz.bz.it/';

export function parseSiag(answer: unknown, now: number): Station[] {
  const fetchedAt = new Date(now).toISOString();
  return p.requireList(p.objectOf(answer)['rows']).flatMap((item): Station[] => {
    const row = p.objectOf(item);
    const place = p.position(row['latitude'], row['longitude']);
    const code = p.text(row['code']);
    const name = p.text(row['name']);
    if (code === null || name === null || place === null) return [];
    return [
      {
        id: `siag:${code}`,
        providerId: 'siag',
        name,
        operator: 'Landeswetterdienst Südtirol',
        location: { ...place, elevationM: p.elevation(row['altitude']) },
        depthCm: p.depth(row['hs']),
        // The source gives no change of the depth. "n" is not one.
        change24hCm: null,
        change48hCm: null,
        change72hCm: null,
        temperatureC: p.temperature(row['t']),
        windKmh: p.wind(row['ff']),
        observedAt: p.romeTime(row['lastUpdated'], now),
        fetchedAt,
        kind: 'measured',
        sourceUrl: PAGE,
      },
    ];
  });
}

export async function loadSiag(get: GetJson, now: () => number): Promise<Station[]> {
  const answer = await get(SIAG_URL);
  return parseSiag(answer, now());
}
