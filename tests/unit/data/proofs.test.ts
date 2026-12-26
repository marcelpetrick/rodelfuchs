// SPDX-License-Identifier: GPL-3.0-or-later
// REQ-021: no station of a supported list is missing. The fixtures are cut from real answers.
import { describe, expect, it } from 'vitest';
import type { Station } from '../../../src/contract/types';
import { REGION } from '../../../src/data/config';
import { createEngine } from '../../../src/data/engine';
import avalanche from '../../fixtures/data/avalanche.json';
import geosphere from '../../fixtures/data/geosphere.json';
import metadata from '../../fixtures/data/geosphere-metadata.json';
import odhSnow from '../../fixtures/data/odh-snow.json';
import siag from '../../fixtures/data/siag.json';

const NOW = Date.parse('2026-12-24T22:00:00Z');

/** Stations that the page leaves out on purpose, each with its rule. */
const OUTSIDE = 'geosphere:11375'; // Aflenz: east of the region that the page covers
const NO_POSITION = 'odh-snow:9053CC55A4404040A5C119245F1A9497'; // Bergstation: no place on a map

const LISTS = { avalanche, siag, metadata, geosphere, odhSnow };

/** Every station that the page gets when the servers send these lists. */
async function load(lists: { [K in keyof typeof LISTS]: unknown } = LISTS): Promise<Station[]> {
  const answer = (url: string): unknown => {
    if (url.includes('wiski.tirol.gv.at')) return lists.avalanche;
    if (url.includes('siag.it')) return lists.siag;
    if (url.includes('/metadata')) return lists.metadata;
    if (url.includes('geosphere.at')) return lists.geosphere;
    if (url.includes('Measuringpoint')) return lists.odhSnow;
    return { Items: [] };
  };
  let stations: Station[] = [];
  const engine = createEngine(
    {
      fetch: (url) => Promise.resolve(Response.json(answer(url))),
      cache: {
        read: () => Promise.resolve(null),
        write: () => Promise.resolve(),
        clear: () => Promise.resolve(),
      },
      now: () => NOW,
      random: () => 0.5,
      online: () => true,
    },
    (event) => {
      if (event.kind === 'stations') stations = event.stations;
    },
  );
  await engine.load(new AbortController().signal);
  return stations;
}

describe('REQ-021: stations of the supported lists', () => {
  it('shows every station except those that a named rule leaves out', async () => {
    const listed = [
      ...avalanche.features.map(({ id }) => `tirol-ogd:${id}`),
      ...siag.rows.map(({ code }) => `siag:${code}`),
      ...metadata.stations.map(({ id }) => `geosphere:${id}`),
      ...odhSnow.Items.map(({ Id }) => `odh-snow:${Id}`),
    ];
    const expected = listed.filter((id) => id !== OUTSIDE && id !== NO_POSITION);
    expect(expected).toHaveLength(listed.length - 2);
    const shown = (await load()).map(({ id }) => id);
    expect(shown.sort()).toEqual(expected.sort());
  });

  it('leaves out only what really breaks the rule', () => {
    const aflenz = metadata.stations.find(({ id }) => `geosphere:${id}` === OUTSIDE);
    expect(aflenz?.lon).toBeGreaterThan(REGION.east);
    const bergstation = odhSnow.Items.find(({ Id }) => `odh-snow:${Id}` === NO_POSITION);
    expect(bergstation).toMatchObject({ GpsInfo: null });
  });

  it('shows 0 cm as 0 and a missing sensor as unknown, for each list', async () => {
    const [feature] = avalanche.features;
    const [row] = siag.rows;
    const [item] = odhSnow.Items;
    const [first, second] = metadata.stations;
    if (!feature || !row || !item || !first || !second) throw new Error('empty fixture');
    const tyrol = (id: string, HS?: number) => ({
      ...feature,
      id,
      properties: { name: id, operator: 'LWD Tirol', HS },
    });
    const austria = (station: string, value: number | null) => ({
      properties: { station, parameters: { SCHNEE: { data: [value] } } },
    });
    const stations = await load({
      avalanche: { features: [tyrol('zero', 0), tyrol('none')] },
      siag: {
        rows: [
          { ...row, code: 'zero', hs: '0' },
          { ...row, code: 'none', hs: '--' },
        ],
      },
      metadata: {
        stations: [
          { ...first, id: 'zero' },
          { ...second, id: 'none' },
        ],
      },
      geosphere: {
        timestamps: ['2026-12-24T21:50+00:00'],
        features: [austria('zero', 0), austria('none', null)],
      },
      odhSnow: {
        Items: [
          { ...item, Id: 'zero', SnowHeight: '0', newSnowHeight: null },
          { ...item, Id: 'none', SnowHeight: null },
        ],
      },
    });
    const depths = Object.fromEntries(stations.map(({ id, depthCm }) => [id, depthCm]));
    const lists = ['tirol-ogd', 'siag', 'geosphere', 'odh-snow'];
    expect(depths).toEqual(
      Object.fromEntries(
        lists.flatMap((list) => [
          [`${list}:zero`, 0],
          [`${list}:none`, null],
        ]),
      ),
    );
  });
});
