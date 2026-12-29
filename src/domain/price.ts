// SPDX-License-Identifier: GPL-3.0-or-later
import type { Destination, Family, PriceLine, PriceResult, Tariff } from '../contract/types';

/** Adults give no age. This age avoids youth and senior tickets. */
const ADULT_AGE = 40;

/** Tickets that together are valid for some people. */
interface Purchase {
  cents: number;
  tickets: Tariff[];
}

const NOTHING: Purchase = { cents: 0, tickets: [] };

function buy(base: Purchase, tariff: Tariff): Purchase {
  return { cents: base.cents + tariff.amountCents, tickets: [...base.tickets, tariff] };
}

function cheapest(options: Purchase[]): Purchase | null {
  return options.reduce<Purchase | null>(
    (best, option) => (best === null || option.cents < best.cents ? option : best),
    null,
  );
}

const BERLIN_YEAR = new Intl.DateTimeFormat('en', { timeZone: 'Europe/Berlin', year: 'numeric' });

function berlinYear(date: Date): number {
  return Number(BERLIN_YEAR.format(date));
}

/** All limits are inclusive. */
function fits(tariff: Tariff, age: number, birthYear: number): boolean {
  return (
    age >= (tariff.minAge ?? 0) &&
    age <= (tariff.maxAge ?? Number.POSITIVE_INFINITY) &&
    birthYear >= (tariff.minBirthYear ?? 0) &&
    birthYear <= (tariff.maxBirthYear ?? Number.POSITIVE_INFINITY)
  );
}

/** A child of a known age was born in one of two years: this many years before "year - age". */
const BIRTH_YEAR_OFFSETS = [0, 1];

/**
 * Cheapest tickets for the whole family; null when somebody has no ticket.
 *
 * With knownPart = true: a safe lower limit when tickets are missing. Somebody without an own
 * ticket in one of the birth years costs nothing here, and everybody else the cheaper year.
 */
function coverFamily(
  tariffs: Tariff[],
  family: Family,
  year: number,
  offsets: number[],
  knownPart = false,
): Purchase | null {
  const suits = (tariff: Tariff, age: number): boolean =>
    offsets.some((offset) => fits(tariff, age, year - age - offset));
  const single = (age: number): Purchase | null => {
    const own = tariffs.filter((tariff) => tariff.unit === 'person' && suits(tariff, age));
    const certain = offsets.every((offset) =>
      own.some((tariff) => fits(tariff, age, year - age - offset)),
    );
    if (knownPart && !certain) return NOTHING;
    return cheapest(own.map((tariff) => buy(NOTHING, tariff)));
  };
  /** A child without a single ticket needs the family ticket most. */
  const need = (age: number): number => single(age)?.cents ?? Number.MAX_SAFE_INTEGER;

  const singles = (ages: number[]): Purchase[] => {
    let total = NOTHING;
    for (const age of ages) {
      const own = single(age);
      if (own === null) return [];
      total = { cents: total.cents + own.cents, tickets: [...total.tickets, ...own.tickets] };
    }
    return [total];
  };

  const cover = (adults: number, childAges: number[]): Purchase | null => {
    const options = singles([...Array<number>(adults).fill(ADULT_AGE), ...childAges]);
    for (const ticket of tariffs) {
      const { unit, maxAdults, maxChildren } = ticket;
      // A family ticket without its limits says too little to use it.
      if (unit !== 'family' || maxAdults === undefined || maxChildren === undefined) continue;
      const covered = childAges
        .filter((age) => suits(ticket, age))
        .sort((a, b) => need(b) - need(a))
        .slice(0, maxChildren);
      if (covered.length === 0) continue;
      const others = [...childAges];
      for (const age of covered) others.splice(others.indexOf(age), 1);
      for (let used = 1; used <= Math.min(adults, maxAdults); used += 1) {
        const rest = cover(adults - used, others);
        if (rest !== null) options.push(buy(rest, ticket));
      }
    }
    return cheapest(options);
  };
  return cover(family.adults, family.childAges);
}

/** Needs of a visit. The products of one need replace each other. */
const NEEDS: Tariff['product'][][] = [
  ['single-ascent', 'day-pass'],
  ['entry'],
  ['parking'],
  ['toll'],
];

/** Every valid way to pay for one product, for one of the two birth years. */
function purchases(tariffs: Tariff[], family: Family, year: number, offset: number): Purchase[] {
  // Per vehicle: once. Several vehicle prices (5 hours, whole day) replace each other.
  const vehicle = tariffs
    .filter((tariff) => tariff.unit === 'vehicle')
    .map((tariff) => buy(NOTHING, tariff));
  const personal = tariffs.filter((tariff) => tariff.unit !== 'vehicle');
  if (personal.length === 0) return vehicle;
  const people = coverFamily(personal, family, year, [offset]);
  return people === null ? vehicle : [...vehicle, people];
}

type LineKind = Pick<PriceLine, 'required' | 'alternative'>;
const REQUIRED: LineKind = { required: true };
const OPTIONAL: LineKind = { required: false };
const ALTERNATIVE: LineKind = { required: false, alternative: true };

/** The tickets of the dearer way that the cheaper way does not have. */
function difference(high: Purchase, low: Purchase): Purchase {
  const left = [...low.tickets];
  const tickets = high.tickets.filter((ticket) => {
    const at = left.indexOf(ticket);
    if (at >= 0) left.splice(at, 1);
    return at < 0;
  });
  return { cents: high.cents, tickets };
}

function linesOf({ tickets }: Purchase, kind: LineKind): PriceLine[] {
  return [...new Set(tickets)].map((tariff) => ({
    product: tariff.product,
    amountCents: tariff.amountCents,
    count: tickets.filter((ticket) => ticket === tariff).length,
    ...kind,
    ...(tariff.conditions ? { conditions: tariff.conditions } : {}),
  }));
}

/**
 * Price of one visit for the family.
 *
 * - The lines with required = true are the cheapest valid visit; their sum is minCents.
 * - The other lines are extras, or with alternative = true tickets that replace cheaper ones,
 *   for example a day pass instead of one ascent. maxCents is the dearest valid total.
 * - A price list without any parking entry leaves the parking price open, so the result
 *   is "partial". Free parking needs its own entry with the amount 0.
 * - Somebody without a listed ticket, also in only one of two possible birth years, makes the
 *   result "partial". The tickets of the others count, the uncertain ticket does not.
 * - "partial": minCents is a lower limit and maxCents is null.
 * - A birth-year rule can give two prices for one age. minCents uses the lower one,
 *   maxCents the higher one.
 */
export function priceFor(destination: Destination, family: Family, date: Date): PriceResult {
  const tariffs = destination.tariffs.value;
  if (tariffs === null) return { kind: 'unknown', minCents: null, maxCents: null, lines: [] };
  if (tariffs.length === 0) return { kind: 'free', minCents: 0, maxCents: 0, lines: [] };

  const year = berlinYear(date);
  let complete = tariffs.some((tariff) => tariff.product === 'parking');
  let knownPart = false;
  let minCents = 0;
  let maxCents = 0;
  const required: PriceLine[] = [];
  const optional: PriceLine[] = [];

  for (const products of NEEDS) {
    const relevant = tariffs.filter((tariff) => products.includes(tariff.product));
    const compulsory = relevant.some((tariff) => tariff.required);
    const years = BIRTH_YEAR_OFFSETS.map((offset) =>
      products.flatMap((product) =>
        purchases(
          relevant.filter((tariff) => tariff.product === product),
          family,
          year,
          offset,
        ),
      ),
    );
    const offers = years.flat().sort((a, b) => a.cents - b.cents);
    const low = offers[0];
    const high = offers.at(-1);
    if (low === undefined || high === undefined || years.some((ways) => ways.length === 0)) {
      // Somebody has no ticket. The tickets of the others are a lower limit.
      // With knownPart = true everybody has a price or costs nothing, so there is always a way.
      const known = coverFamily(relevant, family, year, BIRTH_YEAR_OFFSETS, true) as Purchase;
      const someTickets = known.tickets.length > 0;
      if (compulsory) {
        complete = false;
        knownPart ||= someTickets;
        minCents += known.cents;
        required.push(...linesOf(known, REQUIRED));
      } else {
        // An optional ticket that nobody can buy changes nothing.
        if (someTickets || offers.length > 0) complete = false;
        optional.push(...linesOf(known, OPTIONAL));
      }
      continue;
    }
    maxCents += high.cents;
    if (compulsory) {
      knownPart = true;
      minCents += low.cents;
      required.push(...linesOf(low, REQUIRED));
    } else {
      optional.push(...linesOf(low, OPTIONAL));
    }
    if (high.cents > low.cents) optional.push(...linesOf(difference(high, low), ALTERNATIVE));
  }

  const lines = [...required, ...optional];
  if (complete) {
    return { kind: maxCents === 0 ? 'free' : 'known', minCents, maxCents, lines };
  }
  return knownPart
    ? { kind: 'partial', minCents, maxCents: null, lines }
    : { kind: 'unknown', minCents: null, maxCents: null, lines };
}
