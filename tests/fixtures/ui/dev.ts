// SPDX-License-Identifier: GPL-3.0-or-later
// Development page with invented data: npm run dev, then open /tests/fixtures/ui/index.html
import { startApp } from '../../../src/ui/app';
import { buildTrips, distanceKm, FixtureClient, NOW, REGISTRY, sortTrips } from './fixture';

const root = document.querySelector<HTMLElement>('#app');
if (root) {
  startApp(root, {
    createClient: () => new FixtureClient(),
    loadRegistry: () => REGISTRY,
    buildTrips,
    sortTrips,
    distanceKm,
    now: () => NOW,
  });
}
