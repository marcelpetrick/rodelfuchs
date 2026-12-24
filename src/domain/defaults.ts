// SPDX-License-Identifier: GPL-3.0-or-later
import type { Family, Filters, LatLon } from '../contract/types';

/** Marienplatz, the centre of Munich. */
export const MUNICH: LatLon = { lat: 48.137_43, lon: 11.575_49 };

export const DEFAULT_FAMILY: Family = { adults: 2, childAges: [6, 9] };

export const DEFAULT_FILTERS: Filters = {
  minSnowCm: 20,
  snowMode: 'strict',
  openOnly: true,
  ownSledOnly: true,
  familyOnly: true,
  maxPriceCents: null,
  maxDistanceKm: null,
  countries: ['DE', 'AT', 'IT'],
  kind: 'all',
  access: 'all',
  snowingNow: false,
  freshSnow: false,
  cost: 'all',
  category: 'all',
  smallChildren: false,
  recommended: false,
};
