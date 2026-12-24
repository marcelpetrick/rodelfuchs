// SPDX-License-Identifier: GPL-3.0-or-later
import registry from '../../registry/sources.json';
import type { SourceState } from '../contract/types';

export const WEATHER_SOURCE = 'open-meteo';

const PROVIDES = ['stations', 'destinations', 'weather'] as const;

/** Every source of the registry before its first request. */
export function initialSources(): SourceState[] {
  return registry.active.map((source) => ({
    id: source.id,
    name: source.name,
    url: source.url,
    licence: source.licence,
    licenceUrl: source.licenceUrl,
    attribution: source.attribution,
    provides: PROVIDES.filter((kind) => source.provides.includes(kind)),
    status: 'idle',
    recordCount: 0,
    lastSuccessAt: null,
    lastAttemptAt: null,
    error: null,
    fromCache: false,
  }));
}
