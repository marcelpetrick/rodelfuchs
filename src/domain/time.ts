// SPDX-License-Identifier: GPL-3.0-or-later

/** Created once: a new formatter for each hour of each forecast is slow. */
const MUNICH_HOUR = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Berlin',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
});

/**
 * The wall clock hour in Munich, "YYYY-MM-DDTHH". Weather sources send either times with an
 * offset or plain local times without one; both become comparable.
 */
export function munichHour(time: string | Date): string {
  if (typeof time === 'string' && !/(Z|[+-]\d{2}:?\d{2})$/.test(time)) return time.slice(0, 13);
  return MUNICH_HOUR.format(new Date(time)).replace(' ', 'T');
}
