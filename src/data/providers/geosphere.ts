// SPDX-License-Identifier: GPL-3.0-or-later
import type { Station } from '../../contract/types';
import type { GetJson } from '../http';
import * as p from '../parse';

export const GEOSPHERE_URL =
  'https://dataset.api.hub.geosphere.at/v1/station/current/tawes-v1-10min';
export const GEOSPHERE_META_URL = `${GEOSPHERE_URL}/metadata`;
const PAGE = 'https://data.hub.geosphere.at/dataset/tawes-v1-10min';
/** Keeps the URL below about 900 characters. */
const IDS_PER_REQUEST = 100;

/**
 * Pitztaler Gletscher sent 402 cm on 2026-12-24. Another station 164 m away
 * measured 218 cm. The value is not shown until somebody has explained it.
 */
const DOUBTFUL_SNOW = ['11316'];

interface Site {
  id: string;
  name: string;
  lat: number;
  lon: number;
  elevationM: number | null;
}

/** The source writes names in capitals only. */
export function readableName(name: string): string {
  return name
    .toLocaleLowerCase('de')
    .replace(/(?<![\p{L}\p{M}])\p{L}/gu, (letter) => letter.toLocaleUpperCase('de'));
}

export function parseSites(answer: unknown): Site[] {
  return p.requireList(p.objectOf(answer)['stations']).flatMap((item): Site[] => {
    const site = p.objectOf(item);
    const id = p.text(site['id']);
    const name = p.text(site['name']);
    const place = p.position(site['lat'], site['lon']);
    if (id === null || !/^\w+$/.test(id) || name === null || place === null) return [];
    if (site['is_active'] === false) return [];
    return [{ id, name: readableName(name), ...place, elevationM: p.elevation(site['altitude']) }];
  });
}

/**
 * One answer can hold several time steps while the newest one is filling up.
 * Takes the newest step that has the value, together with its own time.
 */
function newest(parameter: unknown): { value: number; index: number } | null {
  const data = p.listOf(p.objectOf(parameter)['data']);
  for (let index = data.length - 1; index >= 0; index -= 1) {
    const value = p.num(data[index]);
    if (value !== null) return { value, index };
  }
  return null;
}

export function parseGeosphere(answer: unknown, sites: Site[], now: number): Station[] {
  const fetchedAt = new Date(now).toISOString();
  const body = p.objectOf(answer);
  const times = p.requireList(body['timestamps']);
  const byId = new Map(sites.map((site) => [site.id, site]));
  return p.requireList(body['features']).flatMap((item): Station[] => {
    const props = p.objectOf(p.objectOf(item)['properties']);
    const site = byId.get(String(props['station']));
    if (!site) return [];
    const parameters = p.objectOf(props['parameters']);
    const snow = DOUBTFUL_SNOW.includes(site.id) ? null : newest(parameters['SCHNEE']);
    const air = newest(parameters['TL']);
    const step = snow ?? air;
    return [
      {
        id: `geosphere:${site.id}`,
        providerId: 'geosphere',
        name: site.name,
        operator: 'GeoSphere Austria',
        location: { lat: site.lat, lon: site.lon, elevationM: site.elevationM },
        depthCm: p.depth(snow?.value),
        change24hCm: null,
        change48hCm: null,
        change72hCm: null,
        temperatureC: p.temperature(air?.value),
        windKmh: null,
        observedAt: step === null ? null : p.instant(times[step.index], now),
        fetchedAt,
        kind: 'measured',
        sourceUrl: PAGE,
      },
    ];
  });
}

export async function loadGeosphere(get: GetJson, now: () => number): Promise<Station[]> {
  const sites = parseSites(await get(GEOSPHERE_META_URL));
  const urls: string[] = [];
  for (let i = 0; i < sites.length; i += IDS_PER_REQUEST) {
    const ids = sites.slice(i, i + IDS_PER_REQUEST).map((site) => site.id);
    urls.push(`${GEOSPHERE_URL}?parameters=SCHNEE,TL&station_ids=${ids.join(',')}`);
  }
  const answers = await Promise.all(urls.map((url) => get(url)));
  return answers.flatMap((answer) => parseGeosphere(answer, sites, now()));
}
