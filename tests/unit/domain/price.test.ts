// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import type { Family, Tariff } from '../../../src/contract/types';
import { DEFAULT_FAMILY, priceFor } from '../../../src/domain';
import { NOW, destination, observation, tariff } from '../../fixtures/domain/builders';

const FREE_PARKING = tariff('parking', 0);
const ADULT = tariff('single-ascent', 10, { minAge: 16 });
const CHILD = tariff('single-ascent', 6, { minAge: 6, maxAge: 15 });

function price(tariffs: Tariff[] | null, family: Family = DEFAULT_FAMILY, date = NOW) {
  return priceFor(destination({ tariffs: observation(tariffs) }), family, date);
}

describe('priceFor', () => {
  it('keeps unknown and free apart', () => {
    expect(price(null)).toEqual({ kind: 'unknown', minCents: null, maxCents: null, lines: [] });
    expect(price([])).toEqual({ kind: 'free', minCents: 0, maxCents: 0, lines: [] });
    expect(price([FREE_PARKING])).toMatchObject({ kind: 'free', minCents: 0, maxCents: 0 });
  });

  it('counts parking and toll once and treats parking times as alternatives', () => {
    const result = price([tariff('parking', 8), tariff('parking', 11), tariff('toll', 5)]);
    expect(result).toMatchObject({ kind: 'known', minCents: 1300, maxCents: 1600 });
    expect(result.lines.map(({ amountCents, required }) => [amountCents, required])).toEqual([
      [800, true],
      [500, true],
      [1100, false],
    ]);
  });

  it('adds one ticket for each person', () => {
    const result = price([FREE_PARKING, ADULT, CHILD]);
    expect(result).toMatchObject({ kind: 'known', minCents: 3200, maxCents: 3200 });
    expect(result.lines.map(({ amountCents, count }) => [amountCents, count])).toEqual([
      [1000, 2],
      [600, 2],
      [0, 1],
    ]);
  });

  it('includes the ages at both borders', () => {
    const at = (age: number) =>
      price([FREE_PARKING, ADULT, CHILD], { adults: 0, childAges: [age] });
    expect(at(6).minCents).toBe(600);
    expect(at(15).minCents).toBe(600);
    expect(at(16).minCents).toBe(1000);
    expect(at(5)).toMatchObject({ kind: 'partial', minCents: 0, maxCents: null });
  });

  it('is partial when somebody has no ticket price or parking is open', () => {
    const noToddler = price([tariff('parking', 4), ADULT, CHILD], { adults: 2, childAges: [5] });
    expect(noToddler).toMatchObject({ kind: 'partial', minCents: 400, maxCents: null });
    expect(price([ADULT, CHILD])).toMatchObject({
      kind: 'partial',
      minCents: 3200,
      maxCents: null,
    });
  });

  it('takes the day pass as the upper end, not as an addition', () => {
    const result = price([FREE_PARKING, ADULT, CHILD, tariff('day-pass', 20)]);
    expect(result).toMatchObject({ minCents: 3200, maxCents: 8000 });
    expect(result.lines.filter((line) => line.product === 'day-pass')).toEqual([
      { product: 'day-pass', amountCents: 2000, count: 4, required: false, alternative: true },
    ]);
  });

  it('also names the dearer offer of an optional need', () => {
    const lift = { ...tariff('single-ascent', 5), required: false };
    const pass = { ...tariff('day-pass', 9), required: false };
    const { maxCents, lines } = price([FREE_PARKING, lift, pass]);
    expect(maxCents).toBe(3600);
    expect(lines.filter((line) => !line.required)).toEqual([
      { product: 'single-ascent', amountCents: 500, count: 4, required: false },
      { product: 'day-pass', amountCents: 900, count: 4, required: false, alternative: true },
    ]);
  });

  it('keeps an optional lift out of the lower end', () => {
    const lift = { ...tariff('single-ascent', 5), required: false };
    expect(price([FREE_PARKING, lift])).toMatchObject({
      kind: 'known',
      minCents: 0,
      maxCents: 2000,
    });
    expect(price([lift])).toMatchObject({ kind: 'unknown', minCents: null });
    // Nobody in this family can buy the optional ticket. That does not make the visit unknown.
    expect(price([FREE_PARKING, { ...lift, minAge: 90 }]).kind).toBe('free');
  });

  it('keeps the conditions of a ticket', () => {
    const conditions = { de: 'online', en: 'online' };
    expect(price([tariff('parking', 3, { conditions })]).lines[0]?.conditions).toEqual(conditions);
  });

  describe('family tickets', () => {
    const ticket = (
      euro: number,
      maxAdults: number,
      maxChildren: number,
      more: Partial<Tariff> = {},
    ) => tariff('single-ascent', euro, { unit: 'family', maxAdults, maxChildren, ...more });

    it('wins only when it is cheaper', () => {
      expect(price([FREE_PARKING, ADULT, CHILD, ticket(28, 2, 2)]).minCents).toBe(2800);
      expect(price([FREE_PARKING, ADULT, CHILD, ticket(40, 2, 2)]).minCents).toBe(3200);
    });
    it('is filled up with single tickets', () => {
      const family = { adults: 3, childAges: [6, 9, 12] };
      expect(price([FREE_PARKING, ADULT, CHILD, ticket(25, 2, 2)], family).minCents).toBe(4100);
    });
    it('covers the child who pays most and gives the other a single ticket', () => {
      const teen = tariff('single-ascent', 9, { minAge: 10, maxAge: 15 });
      const child = tariff('single-ascent', 2, { maxAge: 9 });
      const tickets = [FREE_PARKING, ADULT, teen, child, ticket(12, 1, 1)];
      expect(price(tickets, { adults: 1, childAges: [4, 14] }).minCents).toBe(1400);
    });
    it('can be bought twice', () => {
      const family = { adults: 2, childAges: [6, 7, 8, 9] };
      expect(price([FREE_PARKING, ADULT, CHILD, ticket(15, 1, 2)], family).minCents).toBe(3000);
    });
    it('respects the age limit of the ticket', () => {
      const tickets = [FREE_PARKING, ADULT, CHILD, ticket(1, 2, 2, { maxAge: 14 })];
      expect(price(tickets, { adults: 1, childAges: [15] }).minCents).toBe(1600);
    });
    it('works without single tickets, but not without its limits', () => {
      expect(price([FREE_PARKING, ticket(30, 2, 2)]).minCents).toBe(3000);
      // One parent takes one child each: two tickets.
      expect(price([FREE_PARKING, ticket(30, 2, 1)]).minCents).toBe(6000);
      const alone = { adults: 1, childAges: [6, 9] };
      expect(price([FREE_PARKING, ticket(30, 2, 1)], alone).kind).toBe('partial');
      const open = tariff('single-ascent', 30, { unit: 'family' });
      expect(price([FREE_PARKING, open]).kind).toBe('partial');
    });
  });

  describe('birth years', () => {
    const tickets = [
      FREE_PARKING,
      tariff('single-ascent', 12, { minBirthYear: 2012, maxBirthYear: 2018 }),
      tariff('single-ascent', 0, { minBirthYear: 2019 }),
    ];
    const child = (age: number, date = NOW) =>
      price(tickets, { adults: 0, childAges: [age] }, date);
    it('gives both prices when the age allows two birth years', () => {
      expect(child(8)).toMatchObject({ minCents: 1200, maxCents: 1200 });
      expect(child(7)).toMatchObject({ minCents: 0, maxCents: 1200 });
      expect(child(6)).toMatchObject({ kind: 'free', minCents: 0, maxCents: 0 });
    });
    it('lists only the ticket that differs', () => {
      const { lines, minCents, maxCents } = price([...tickets, ADULT], {
        adults: 2,
        childAges: [7],
      });
      expect([minCents, maxCents]).toEqual([2000, 3200]);
      expect(
        lines
          .filter((line) => line.product === 'single-ascent')
          .map((line) => [line.amountCents, line.count, line.required, line.alternative]),
      ).toEqual([
        [1000, 2, true, undefined],
        [0, 1, true, undefined],
        [1200, 1, false, true],
      ]);
    });
    it('uses the year in Munich', () => {
      expect(child(8, new Date('2026-12-31T22:59:00Z')).minCents).toBe(1200);
      expect(child(8, new Date('2026-12-31T23:00:00Z')).minCents).toBe(0);
    });
  });
});
