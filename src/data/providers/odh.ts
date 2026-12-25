// SPDX-License-Identifier: GPL-3.0-or-later
// Open Data Hub South Tyrol: snow reports of ski areas and sledding runs.
import type { Destination, Observation, Station, Status } from '../../contract/types';
import { LIMITS } from '../config';
import type { GetJson } from '../http';
import * as p from '../parse';

const API = 'https://tourism.opendatahub.com/v1';
export const ODH_SNOW_URL = `${API}/Weather/Measuringpoint?pagesize=500&active=true&fields=Id,Shortname,Active,SnowHeight,newSnowHeight,Temperature,LastUpdate,GpsInfo`;
export const ODH_SLED_URL = `${API}/ODHActivityPoi?pagesize=500&tagfilter=sledging&active=true&language=de`;

const PORTAL = 'https://www.suedtirol.info/de/de';
/** This many points with the same time stamp were touched by a program. */
const BULK_SIZE = 3;

export function parseOdhSnow(answer: unknown, now: number): Station[] {
  const fetchedAt = new Date(now).toISOString();
  const items = p.requireList(p.objectOf(answer)['Items']).map(p.objectOf);
  const sameStamp = (stamp: unknown) => items.filter((item) => item['LastUpdate'] === stamp).length;
  return items.flatMap((item): Station[] => {
    const gps = p.objectOf(p.listOf(item['GpsInfo'])[0]);
    const place = p.position(gps['Latitude'], gps['Longitude']);
    const id = p.text(item['Id']);
    const name = p.text(item['Shortname']);
    if (id === null || name === null || place === null || item['Active'] !== true) return [];
    // A program wrote the same time on many points. It is not the time of a reading,
    // and a 0 with such a stamp is an empty field, not bare ground.
    const bulk = sameStamp(item['LastUpdate']) >= BULK_SIZE;
    const stamp = p.romeTime(item['LastUpdate'], now);
    const depthCm = p.depth(item['SnowHeight']);
    const contradiction = depthCm === 0 && (p.num(item['newSnowHeight']) ?? 0) > 0;
    const station: Station = {
      id: `odh-snow:${id}`,
      providerId: 'odh-snow',
      name,
      operator: 'Open Data Hub Südtirol',
      location: { ...place, elevationM: p.elevation(gps['Altitude']) },
      depthCm: contradiction || (bulk && depthCm === 0) ? null : depthCm,
      // "newSnowHeight" belongs to the day of the last snowfall, not to the last 24 hours.
      change24hCm: null,
      change48hCm: null,
      change72hCm: null,
      temperatureC: bulk ? null : p.temperature(item['Temperature']),
      windKmh: null,
      observedAt: stamp,
      fetchedAt,
      kind: 'reported',
      sourceUrl: `${API}/Weather/Measuringpoint/${encodeURIComponent(id)}`,
    };
    // The stamp of a program is no reading time, but no reading is newer than it.
    return [{ ...p.dropOldReading(station, now), observedAt: bulk ? null : stamp }];
  });
}

export async function loadOdhSnow(get: GetJson, now: () => number): Promise<Station[]> {
  const answer = await get(ODH_SNOW_URL);
  return parseOdhSnow(answer, now());
}

const RUN_TAG = 'tobbogan run'; // spelled like this in the source
const RAIL_TAGS = ['rail toboggan run', 'alpine bobsled'];

export const STATUS_NOTES = {
  current: {
    de: 'Angabe des Betreibers im Open Data Hub. Die Zeit ist die letzte Änderung des Eintrags. Bitte vor der Fahrt prüfen.',
    en: 'Set by the operator in the Open Data Hub. The time is the last edit of the entry. Please check before you go.',
  },
  old: {
    de: 'Der letzte Eintrag des Betreibers ist zu alt. Bitte beim Betreiber nachfragen.',
    en: 'The last entry of the operator is too old. Please ask the operator.',
  },
};

/** An "open" of last week is not an "open" of today. */
export function expireStatus(destination: Destination, now: number): Destination {
  const { status } = destination;
  if (status.validUntil === null || Date.parse(status.validUntil) >= now) return destination;
  return { ...destination, status: { ...status, value: 'unknown', notes: STATUS_NOTES.old } };
}

export function parseOdhSled(answer: unknown, now: number): Destination[] {
  const fetchedAt = new Date(now).toISOString();
  return p.requireList(p.objectOf(answer)['Items']).flatMap((entry): Destination[] => {
    const item = p.objectOf(entry);
    const id = p.text(item['Id']);
    const detail = p.objectOf(p.objectOf(item['Detail'])['de']);
    const name = p.text(detail['Title']) ?? p.text(item['Shortname']);
    const tags = p.listOf(item['TagIds']);
    if (id === null || name === null || item['Active'] !== true) return [];
    if (!tags.includes(RUN_TAG) || RAIL_TAGS.some((tag) => tags.includes(tag))) return [];

    const points = new Map(
      p.listOf(item['GpsInfo']).map((value) => {
        const point = p.objectOf(value);
        return [point['Gpstype'], point] as const;
      }),
    );
    const start = points.get('startingpoint') ?? points.get('position') ?? {};
    const place = p.position(start['Latitude'], start['Longitude']);
    if (place === null) return [];
    const top = p.elevation(start['Altitude']);
    const bottom = p.elevation(points.get('arrivalpoint')?.['Altitude']);
    const car = points.get('carparking') ?? {};
    const carPlace = p.position(car['Latitude'], car['Longitude']);

    const contact = p.objectOf(p.objectOf(item['ContactInfos'])['de']);
    const website = p.webUrl(contact['Url']);
    // The source writes "Italien" on every run, also on the ones in Switzerland.
    if (website !== null && new URL(website).hostname.endsWith('.ch')) return [];

    const location = p.objectOf(item['LocationInfo']);
    const town = p.objectOf(p.objectOf(p.objectOf(location['TvInfo'])['Name']))['de'];
    const feet = item['FeetClimb'] === true;
    const lift = item['LiftAvailable'] === true;
    const age = p.numIn(item['AgeFrom'], 1, 17);
    const length = p.numIn(item['DistanceLength'], 1, 30_000);
    const record = `${API}/ODHActivityPoi/${encodeURIComponent(id)}`;
    const isOpen = item['IsOpen'];
    // An edit of an entry without the flag is no report about the run.
    const observedAt = typeof isOpen === 'boolean' ? p.instant(item['LastChange'], now) : null;
    const status: Status = observedAt === null ? 'unknown' : isOpen === true ? 'open' : 'closed';
    const unknown: Observation<never> = {
      value: null,
      sourceUrl: record,
      observedAt: null,
      fetchedAt,
      validUntil: null,
      evidence: 'unknown',
    };
    const destination: Destination = {
      id: `odh:${id}`,
      name,
      region: p.text(town) ?? 'Südtirol',
      country: 'IT',
      website: website ?? PORTAL,
      location: { ...place, elevationM: top },
      parking: carPlace === null ? null : { ...carPlace, name: 'Parkplatz' },
      kind: 'trail',
      lengthM: length,
      ascentMinutes: null,
      elevationGainM: top !== null && bottom !== null && top > bottom ? top - bottom : null,
      access: feet && lift ? 'both' : feet ? 'walk' : lift ? 'lift' : 'unknown',
      difficulty: 'unknown',
      minAge: age,
      ownSledAllowed: unknown,
      familySuitable: unknown,
      snow: unknown,
      status: {
        value: status,
        sourceUrl: record,
        observedAt,
        fetchedAt,
        validUntil:
          observedAt === null
            ? null
            : new Date(Date.parse(observedAt) + LIMITS.statusValidMs).toISOString(),
        evidence: 'trail-report',
        notes: STATUS_NOTES.current,
      },
      tariffs: unknown,
      webcamUrl: null,
      openingHours: null,
      hints: null,
      category: 'official',
      smallChildrenUrl: null,
      recommendations: [],
      origin: 'live',
    };
    return [expireStatus(destination, now)];
  });
}

export async function loadOdhSled(get: GetJson, now: () => number): Promise<Destination[]> {
  const answer = await get(ODH_SLED_URL);
  return parseOdhSled(answer, now());
}
