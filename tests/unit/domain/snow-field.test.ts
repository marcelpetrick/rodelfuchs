// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import snapshot from '../../fixtures/domain/stations-2026-12-25.json';
import ground from '../../fixtures/map/heights-2026-12-25.json';
import type { LatLon, Station } from '../../../src/contract/types';
import {
  buildField,
  checkPoints,
  estimateDepth,
  FIELD_CEILING_SHARE,
  FIELD_GROUND_SHARE,
  FIELD_MAX_DISTANCE_KM,
  FIELD_RADIUS_KM,
  fieldReaches,
  fieldStations,
  leaveOneOut,
  type FieldPoint,
} from '../../../src/domain/snow-field';
import { distanceKm } from '../../../src/domain/geo';
import { station } from '../../fixtures/ui/fixture';

const HERE = { lat: 47.3, lon: 11.5 };
/** Stations around HERE, a few km apart, with these heights. */
const around = (heights: number[], depth: (heightM: number) => number): FieldPoint[] =>
  heights.map((heightM, index) => ({
    lat: HERE.lat + 0.05 * Math.sin(index * 2.4),
    lon: HERE.lon + 0.07 * Math.cos(index * 2.4),
    heightM,
    depthCm: depth(heightM),
  }));
const HEIGHTS = [700, 900, 1100, 1300, 1500, 1700, 1900, 2100];
const depthOf = (points: FieldPoint[], heightM: number, at = HERE): number | string => {
  const value = estimateDepth(buildField(points), at, heightM);
  return typeof value === 'string' ? value : value.depthCm;
};

describe('snow field', () => {
  it('finds a known line of depth and height again', () => {
    const points = around(HEIGHTS, (heightM) => 0.06 * heightM - 30);
    for (const heightM of [800, 1250, 2000]) {
      const error = (depthOf(points, heightM) as number) - (0.06 * heightM - 30);
      expect(Math.abs(error)).toBeLessThan(2);
    }
  });

  it('gives no value far away from the stations, but one near them', () => {
    const points = around(HEIGHTS, () => 50);
    const near = depthOf(points, 1300, { lat: HERE.lat + 0.1, lon: HERE.lon }) as number;
    expect(Math.abs(near - 50)).toBeLessThan(3);
    expect(depthOf(points, 1300, { lat: HERE.lat + 0.3, lon: HERE.lon })).toBe('far');
    expect(depthOf(points, 1300, { lat: 20, lon: 11 })).toBe('far');
    expect(depthOf(points, 1300, { lat: 47, lon: 60 })).toBe('far');
  });

  it('gives no value far above or below the stations', () => {
    const points = around([1000, 1200, 1400, 1600], (heightM) => heightM / 20);
    expect(depthOf(points, 2000)).toBe('high');
    expect(depthOf(points, 600)).toBe('low');
    // Close to them it does, and it never grows above the highest station.
    expect(depthOf(points, 1750)).toBe(depthOf(points, 1600));
    expect(depthOf(points, 900)).toBeLessThan(depthOf(points, 1000) as number);
  });

  it('calls a valley bare when the lowest station above it is bare', () => {
    const points = around([1200, 1400, 1600], () => 0);
    expect(depthOf(points, 500)).toBeLessThan(1);
  });

  it('does not call a valley bare because of one station alone', () => {
    const points = around([900, 1000, 1200], (heightM) => (heightM === 900 ? 0 : 40));
    // Its own reading still counts, also a little below it.
    expect(depthOf(points, 900)).toBeLessThan(40);
    expect(depthOf(points, 750)).toBeLessThan(40);
    // Nobody confirms that the ground is bare, so nobody knows the valley.
    expect(depthOf(points, 500)).toBe('low');
    // A second one without snow, also higher up, confirms it. 5 cm are snow.
    const second = (depthCm: number) => [...points, { ...HERE, heightM: 1100, depthCm }];
    expect(depthOf(second(5), 500)).toBe('low');
    expect(depthOf(second(4), 500)).toBeLessThan(1);
  });

  it('does not depend on the order of two stations at the same height', () => {
    const [low, high] = around([600, 1200], () => 60) as [FieldPoint, FieldPoint];
    const bare = { ...low, lat: low.lat + 0.02, depthCm: 0 };
    for (const list of [
      [low, bare, high],
      [bare, low, high],
    ]) {
      expect(depthOf(list, 250)).toBe('low');
    }
  });

  it('keeps the ground white when the only bare station is far away', () => {
    const near = around([900, 1100, 1300, 1500], (heightM) => (heightM - 850) / 10);
    // Between the limit for near readings and the end of the reach.
    const bare = { lat: HERE.lat + 37 / 111.2, lon: HERE.lon, heightM: 850, depthCm: 0 };
    expect(depthOf([...near, bare], 650)).toBeGreaterThanOrEqual(1.25);
  });

  it('keeps snow where every station has snow', () => {
    const points = [
      [700, 10],
      [1100, 15],
      [1500, 60],
      [1900, 130],
      [2200, 180],
    ].map(([heightM = 0, depthCm = 0], i) => ({
      ...(around(HEIGHTS, () => 0)[i] as FieldPoint),
      heightM,
      depthCm,
    }));
    const lowest = points[0] as FieldPoint;
    for (let heightM = 450; heightM <= 2450; heightM += 50) {
      expect(depthOf(points, heightM, lowest), `${heightM} m`).toBeGreaterThanOrEqual(1);
    }
    // The lowest station has snow, so nobody knows how far down it lies.
    expect(depthOf(points, 350, lowest)).toBe('low');
  });

  it('stays close to the deepest reading near the point', () => {
    const points = around([700, 900, 1100], (heightM) => (heightM - 700) / 5);
    // 35 km away: its height counts, but it says nothing about the slope here.
    points.push({ lat: HERE.lat + 35 / 111.2, lon: HERE.lon, heightM: 3000, depthCm: 120 });
    const value = depthOf(points, 3000);
    expect(value).toBeGreaterThan(60);
    expect(value).toBeLessThanOrEqual(120 * FIELD_CEILING_SHARE);
  });

  it('tells few stations from no station near', () => {
    const pair = around([1000, 1100], () => 40);
    expect(depthOf(pair, 1000)).toBe('few');
    expect(depthOf(pair, 1000, { lat: HERE.lat + 0.4, lon: HERE.lon })).toBe('far');
    const three = around([1000, 1100, 1200], () => 40);
    expect(depthOf(three, 1000, { lat: HERE.lat + 0.21, lon: HERE.lon })).toBe('far');
  });

  it('is never negative, and more height never means less snow', () => {
    const upsideDown = around(HEIGHTS, (heightM) => 100 - heightM / 21);
    expect(depthOf(upsideDown, 2100)).toBeGreaterThanOrEqual(depthOf(upsideDown, 700) as number);
    const steep = around(HEIGHTS, (heightM) => Math.max(0, heightM - 1700));
    expect(depthOf(steep, 700)).toBe(0);
  });

  it('uses the usual slope when all stations have the same height', () => {
    const points = around([1000, 1000, 1000, 1000], () => 40);
    expect(depthOf(points, 1000)).toBeCloseTo(40, 0);
    expect(depthOf(points, 900)).toBeCloseTo(36, 0);
  });

  it('needs three stations', () => {
    expect(
      depthOf(
        around([1000], () => 40),
        1000,
      ),
    ).toBe('few');
    expect(
      depthOf(
        around([1000, 1100], () => 40),
        1000,
      ),
    ).toBe('few');
    expect(
      depthOf(
        around([1000, 1000, 1000], () => 40),
        1000,
      ),
    ).toBeCloseTo(40, 0);
    expect(depthOf([], 1000)).toBe('far');
    expect(checkPoints([])).toEqual({ kept: [], leftOut: [], quality: null });
  });

  it('uses measured, fresh values with a height only', () => {
    const now = new Date('2026-12-25T06:30:00Z');
    const good = station({ id: 'good' });
    const list = [
      good,
      station({ kind: 'reported' }),
      station({ depthCm: null }),
      station({ observedAt: '2026-12-23T06:00:00Z' }),
      station({ observedAt: null }),
      station({ location: { lat: 47, lon: 11, elevationM: null } }),
    ];
    expect(fieldStations(list, now)).toEqual([good]);
    // Bare ground is a value too.
    expect(fieldStations([station({ depthCm: 0 })], now)).toHaveLength(1);
  });

  it('knows in which box a value is possible', () => {
    const box = (south: number) => ({ south, north: south + 0.5, west: 11, east: 12 });
    expect(fieldReaches([HERE], box(47.1))).toBe(true);
    expect(fieldReaches([HERE], box(47.5))).toBe(true);
    expect(fieldReaches([HERE], box(47.6))).toBe(false);
    expect(fieldReaches([], box(47))).toBe(false);
  });
});

describe('check of the stations', () => {
  const four = around([900, 1100, 1300, 1500], (heightM) => 20 + (heightM - 900) / 120);
  const wrong = { ...HERE, heightM: 1200, depthCm: 400 };

  it('leaves out a station that is extremely far from its neighbours', () => {
    const points = [...four.slice(0, 2), wrong, ...four.slice(2)];
    const { kept, leftOut, quality } = checkPoints(points);
    expect(leftOut).toEqual([2]);
    expect(kept).toEqual(four);
    expect(quality?.meanCm).toBeLessThan(5);
    expect(depthOf(kept, 1200)).toBeLessThan(26);
  });

  it('leaves out more than one, and also one without snow in deep snow', () => {
    const deep = around(HEIGHTS, () => 300);
    const far = { lat: HERE.lat + 0.6, lon: HERE.lon };
    const elsewhere = [...four, wrong].map((point) => ({ ...point, lat: point.lat + 0.6 }));
    const points = [...deep, { ...HERE, heightM: 1200, depthCm: 0 }, ...elsewhere];
    expect(checkPoints(points).leftOut).toEqual([8, 13]);
    expect(depthOf(checkPoints(points).kept, 1200, far)).toBeLessThan(26);
  });

  it('keeps a station that has no other around it', () => {
    const lonely = { ...wrong, lat: HERE.lat + 1 };
    expect(checkPoints([...four, lonely]).leftOut).toEqual([]);
    expect(depthOf([...four, lonely], 1200, lonely)).toBe('few');
  });

  it('finds a lone wrong station as long as it changes the map', () => {
    const at = { lat: 47.3, lon: 11 };
    for (const km of [44, 47.5, 50, 53, 55]) {
      const east = at.lon + km / (111.2 * Math.cos((at.lat * Math.PI) / 180));
      const others = [0, 1, 2].map((i) => ({
        lat: at.lat + i / 100,
        lon: east + i / 200,
        heightM: 1000,
        depthCm: 40,
      }));
      const points = [{ ...at, heightM: 1000, depthCm: 900 }, ...others];
      expect(checkPoints(points).leftOut, `${km} km`).toEqual([0]);
    }
  });

  it('keeps strong but possible differences', () => {
    const points = [...four, { ...wrong, depthCm: 150 }];
    expect(checkPoints(points).leftOut).toEqual([]);
    const cleared = [...around(HEIGHTS, () => 200), { ...wrong, depthCm: 0 }];
    expect(checkPoints(cleared).leftOut).toEqual([]);
  });

  /** A place this many km from HERE, in the direction of the clock. */
  const away = (km: number, hour: number): LatLon => ({
    lat: HERE.lat + (km / 111.2) * Math.cos((hour * Math.PI) / 6),
    lon: HERE.lon + ((km / 111.2) * Math.sin((hour * Math.PI) / 6)) / Math.cos(0.8255),
  });

  it('keeps a high station when all others are 33 to 40 km away', () => {
    const others = [0, 3, 6, 9].map((hour) => ({ ...away(37, hour), heightM: 2200, depthCm: 240 }));
    const high = { ...HERE, heightM: 2400, depthCm: 260 };
    expect(checkPoints([high, ...others]).leftOut).toEqual([]);
    // A little lower than the others it is as possible as a little higher.
    expect(checkPoints([{ ...high, heightM: 2100 }, ...others]).leftOut).toEqual([]);
    expect(checkPoints([{ ...high, depthCm: 1000 }, ...others]).leftOut).toEqual([0]);
  });

  it('does not take the snow of far mountains as a sign that a valley is right', () => {
    const others = [1000, 1400, 1800, 2200].map((heightM, index) => ({
      ...away(37, index * 3),
      heightM,
      depthCm: (heightM - 1000) / 6,
    }));
    const valley = { ...HERE, heightM: 700, depthCm: 300 };
    expect(checkPoints([valley, ...others]).leftOut).toEqual([0]);
  });

  it('tests a station just over 40 km away from all others', () => {
    const points = [
      [46.9491, 11.2399, 780, 900],
      [47.3773, 10.9851, 730, 21],
      [47.5204, 11.7432, 738, 22],
      [47.1573, 11.86, 1233, 41],
      [47.1381, 11.7063, 1127, 37],
      [47.0861, 11.7456, 1691, 60],
    ].map(([lat = 0, lon = 0, heightM = 0, depthCm = 0]) => ({ lat, lon, heightM, depthCm }));
    expect(checkPoints(points).leftOut).toEqual([0]);
  });

  it.each([
    { cm: [40, 50, 900], leftOut: [2] },
    { cm: [900, 50, 40], leftOut: [0] },
    { cm: [40, 900], leftOut: [1] },
    // Two others cannot prove that the ground is not bare here.
    { cm: [0, 380, 400], leftOut: [] },
  ])('leaves out the deeper one of a few stations: $cm cm', ({ cm, leftOut }) => {
    const points = cm.map((depthCm, i) => ({ ...away(3.5, i * 4), heightM: 1000, depthCm }));
    expect(checkPoints(points).leftOut).toEqual(leftOut);
  });

  it('gives the same result when it tests only the stations near the one that went', () => {
    // Three groups, 60 km apart: near enough to share stations, and each with wrong ones.
    const points = [0, 60, 120].flatMap((km, group) =>
      HEIGHTS.map((heightM, i) => {
        const { lat, lon } = away(4 + 3 * i, i * 2.7);
        const isWrong = i === 2 || i === 5 + group;
        return {
          lat: lat + km / 111.2,
          lon,
          heightM,
          depthCm: isWrong ? 500 + 40 * i + group : heightM / 25,
        };
      }),
    );
    const { kept, leftOut, quality } = checkPoints(points);
    // Number 6 is right, but it falls out too: two of its few neighbours are wrong.
    expect(leftOut).toEqual([2, 5, 6, 10, 14, 18, 23]);
    // A new start with the rest calculates everything again.
    expect(checkPoints(kept)).toEqual({ kept, leftOut: [], quality });
  });
});

/** All stations with a depth of 2026-12-25, 17:34 UTC. */
const REAL: Station[] = snapshot.rows.map(
  ([lat, lon, elevationM, depthCm, kind, observedAt], index) =>
    station({
      id: `real:${index}`,
      location: { lat, lon, elevationM } as Station['location'],
      depthCm: depthCm as number,
      kind: kind as Station['kind'],
      observedAt: observedAt as string | null,
    }),
);

describe('snow field with the stations of 2026-12-25', () => {
  const used = fieldStations(REAL, new Date(snapshot.takenAt));
  const points = used.map(({ location: { lat, lon, elevationM }, depthCm }) => ({
    lat,
    lon,
    heightM: elevationM as number,
    depthCm: depthCm as number,
  }));

  it('is much better than the distance alone', () => {
    const errors = points.map((point) => {
      const near = points
        .filter((other) => other !== point)
        .map((other) => ({ other, km: distanceKm(point, other) }))
        .sort((a, b) => a.km - b.km)
        .slice(0, 8);
      const weights = near.map(({ km }) => (km + 1) ** -2);
      const sum = near.reduce((all, { other }, i) => all + other.depthCm * (weights[i] ?? 0), 0);
      return Math.abs(sum / weights.reduce((a, b) => a + b) - point.depthCm);
    });
    const distanceOnly = errors.reduce((a, b) => a + b) / errors.length;
    const { quality } = checkPoints(points);
    expect(points).toHaveLength(215);
    expect(quality?.count).toBeGreaterThan(195);
    expect(quality?.meanCm).toBeLessThan(18.5);
    expect(quality?.mostCm).toBeLessThan(30);
    expect(quality?.meanCm).toBeLessThan(distanceOnly * 0.55);
    // The numbers in docs/data-quality.md.
    expect(quality?.count).toBe(202);
    expect(quality?.meanCm).toBeCloseTo(18, 0);
    expect(quality?.mostCm).toBeCloseTo(28, 0);
    expect(distanceOnly).toBeCloseTo(38, 0);
  });

  it('never gives a value beyond the limit of the distance', () => {
    const field = buildField(points);
    let seen = 0;
    let furthest = 0;
    for (let lat = 46; lat < 48.8; lat += 0.037) {
      for (let lon = 9; lon < 14.3; lon += 0.053) {
        // The height of the nearest station, so that only the distance counts.
        const near = points
          .map((point) => ({ point, km: distanceKm({ lat, lon }, point) }))
          .reduce((a, b) => (b.km < a.km ? b : a));
        const value = estimateDepth(field, { lat, lon }, near.point.heightM);
        if (typeof value === 'string') continue;
        seen += 1;
        furthest = Math.max(furthest, near.km);
        if (value.depthCm < 0) throw new Error('negative');
      }
    }
    expect(seen).toBeGreaterThan(1000);
    expect(furthest).toBeLessThanOrEqual(FIELD_MAX_DISTANCE_KM);
  });

  /** Every place of the region with every height, so that no mountain is missing. */
  function sweep(list: FieldPoint[], check: (depthCm: number, at: LatLon) => boolean): string[] {
    const field = buildField(list);
    const wrong: string[] = [];
    let seen = 0;
    for (let lat = 46.02; lat < 48.8; lat += 0.071) {
      for (let lon = 9; lon < 14.3; lon += 0.103) {
        for (let heightM = 300; heightM <= 3500; heightM += 100) {
          const value = estimateDepth(field, { lat, lon }, heightM);
          if (typeof value === 'string') continue;
          seen += 1;
          if (!check(value.depthCm, { lat, lon })) {
            wrong.push(`${lat.toFixed(3)}, ${lon.toFixed(3)}, ${heightM} m: ${value.depthCm} cm`);
          }
        }
      }
    }
    expect(seen).toBeGreaterThan(5000);
    return wrong;
  }

  it.each([5, 10])('shows snow everywhere when each station has %i cm more', (more) => {
    const list = points.map((point) => ({ ...point, depthCm: point.depthCm + more }));
    expect(sweep(list, (depthCm) => depthCm >= 1)).toEqual([]);
  });

  it('never goes far above the deepest reading near the point', () => {
    const deepest = new Map<string, number>();
    const near = (at: LatLon): number => {
      const key = `${at.lat}/${at.lon}`;
      const known =
        deepest.get(key) ??
        Math.max(
          ...points
            .filter((point) => distanceKm(point, at) <= FIELD_RADIUS_KM)
            .map(({ depthCm }) => depthCm),
        );
      deepest.set(key, known);
      return known;
    };
    expect(
      sweep(points, (depthCm, at) => depthCm <= near(at) * FIELD_CEILING_SHARE + 0.01),
    ).toEqual([]);
  });

  it('leaves out no station, also in a winter with much more snow', () => {
    for (const times of [1, 2, 3]) {
      const list = points.map((point) => ({ ...point, depthCm: point.depthCm * times }));
      expect(checkPoints(list).leftOut, `${times} times the snow`).toEqual([]);
    }
  });

  it('finds a wrong station also where the others alone give no value', () => {
    const shown = new Set(leaveOneOut(points).map(({ point }) => point));
    const valleys = points.filter((point) => !shown.has(point) && point.heightM < 800);
    expect(valleys.length).toBeGreaterThan(5);
    for (const valley of valleys) {
      const index = points.indexOf(valley);
      const list = points.with(index, { ...valley, depthCm: 300 });
      expect(checkPoints(list).leftOut, `${valley.heightM} m`).toContain(index);
    }
  });

  it('says an error that also holds for the heights of the map at each zoom', () => {
    const own = checkPoints(points).quality?.meanCm ?? 0;
    ground.zooms.forEach((zoom, index) => {
      const heights = ground.stations.map((all) => all[index] ?? NaN);
      const errors = leaveOneOut(points, heights).map(({ point, estimateCm }) =>
        Math.abs(estimateCm - point.depthCm),
      );
      expect(errors.length).toBeGreaterThan(195);
      const mean = errors.reduce((a, b) => a + b) / errors.length;
      expect(mean, `zoom ${zoom}`).toBeLessThan(own * FIELD_GROUND_SHARE);
      // The numbers in docs/data-quality.md.
      expect(mean, `zoom ${zoom}`).toBeCloseTo([19.5, 18.5, 18, 18][index] ?? NaN, 1);
    });
  });

  it('gives a valley town nearly the same value at each zoom', () => {
    const field = buildField(points);
    for (const [name, { lat, lon, heightsM }] of Object.entries(ground.towns)) {
      const values = heightsM.map((heightM) => {
        const value = estimateDepth(field, { lat, lon }, heightM);
        return typeof value === 'string' ? NaN : value.depthCm;
      });
      expect(Math.max(...values) - Math.min(...values), name).toBeLessThan(5);
      expect(Math.max(...values), name).toBeLessThan(12);
      // Snow at the stations higher up must not reach down to a bare town.
      if (name === 'Innsbruck') expect(Math.max(...values)).toBeLessThan(1);
    }
  });
});
