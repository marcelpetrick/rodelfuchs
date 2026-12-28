// SPDX-License-Identifier: GPL-3.0-or-later
import type { MapViewState } from '../contract/types';

/** What the page keeps with each entry of the browser history. */
export interface Entry {
  /** True when the page added this entry for an open place, so "back" leads to the list. */
  opened: boolean;
  /** The open station. The address does not name it. */
  station: string | null;
  /** The map before the page zoomed to the place, so that "back" finds it also after a reload. */
  view: MapViewState | null;
  /** Counts the pasted links. Entries of another link have filters of their own. */
  link: number;
  /** True after a link: its list does not follow the stored "only favourites". */
  shared: boolean;
}

/** null = the entry is not from this page, for example a shared link that somebody pasted. */
export function entryOf(state: unknown): Entry | null {
  if (typeof state !== 'object' || state === null || !('opened' in state)) return null;
  const { opened, station = null, view = null, link = 0, shared } = state as Partial<Entry>;
  return { opened: opened === true, station, view, link, shared: shared === true };
}
