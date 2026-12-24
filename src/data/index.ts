// SPDX-License-Identifier: GPL-3.0-or-later
import type { DataClient } from '../contract/types';
import { createClient } from './client';

export function createDataClient(): DataClient {
  return createClient(
    () =>
      // Vite finds and builds the worker only when the call is written like this.
      new Worker(new URL('./worker.ts', import.meta.url), {
        type: 'module',
        name: 'rodelfuchs-data',
      }),
  );
}
