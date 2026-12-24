// SPDX-License-Identifier: GPL-3.0-or-later
import { createDataClient } from './data';
import { buildTrips, distanceKm, loadRegistry, sortTrips } from './domain';
import { startApp } from './ui/app';

const root = document.querySelector<HTMLElement>('#app');
if (!root) throw new Error('#app is missing');

startApp(root, {
  createClient: createDataClient,
  loadRegistry,
  buildTrips,
  sortTrips,
  distanceKm,
  now: () => new Date(),
});
