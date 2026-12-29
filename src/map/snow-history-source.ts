// SPDX-License-Identifier: GPL-3.0-or-later
// Downloads the readings of the last days for one station of GeoSphere, only when it is open.
import { parseReadings, type Reading } from '../domain/snow-history';
import { createAnswers, type Outcome } from './answers';

const URL_START =
  'https://dataset.api.hub.geosphere.at/v1/station/historical/tawes-v1-10min?parameters=SCHNEE';
const DAY_MS = 24 * 3_600_000;

/** How many days the page can show. */
export type HistorySpan = 7 | 30;

export interface HistorySource {
  /** The last reading of each day. "id" is the number of the station at GeoSphere. */
  load(id: string, days: HistorySpan): Promise<Outcome<Reading[]>>;
  forget(): void;
  dispose(): void;
}

export function createHistorySource(): HistorySource {
  const answers = createAnswers<Reading[]>();
  return {
    load(id, days) {
      const now = Date.now();
      const date = (time: number): string => new Date(time).toISOString().slice(0, 10);
      // One day more: the first day in Munich begins before the one in UTC. The answer ends at the
      // start of today; the value of today comes from the station itself.
      const span = `&start=${date(now - (days + 1) * DAY_MS)}&end=${date(now)}`;
      return answers.ask(
        `${id}/${days}`,
        `${URL_START}&station_ids=${id}${span}&output_format=geojson`,
        (answer) => parseReadings(answer, id, now),
      );
    },
    forget: answers.forget,
    dispose: answers.dispose,
  };
}
