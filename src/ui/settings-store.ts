// SPDX-License-Identifier: GPL-3.0-or-later
// The only place that saves settings. It stores what the visitor changed and nothing else, so
// the values of a shared link and of another tab stay out of it.
import { SETTINGS_KEY, storedSettings, THEME_KEY, writeStorage, type Settings } from './settings';

/** The parts of the settings that have fields of their own. */
type Group = 'filters' | 'family' | 'layers';
export type SettingsChange = Partial<Omit<Settings, Group | 'favourites'>> & {
  [K in Group]?: Partial<Settings[K]>;
};

/** Reads the stored settings again each time, because another tab can have changed them. */
function write(change: object): void {
  const stored = storedSettings();
  const next: Record<string, unknown> = { ...stored };
  for (const [key, value] of Object.entries(change)) {
    const before = stored[key];
    const isGroup = [before, value].every(
      (part) => typeof part === 'object' && part !== null && !Array.isArray(part),
    );
    next[key] = isGroup ? { ...(before as object), ...(value as object) } : value;
  }
  writeStorage(SETTINGS_KEY, JSON.stringify(next));
}

export const settingsStore = {
  save(change: SettingsChange): void {
    write(change);
    if (change.theme) writeStorage(THEME_KEY, change.theme);
  },

  /** Adds or removes one favourite in the stored list. */
  star(id: string, on: boolean): void {
    const { favourites } = storedSettings();
    const others = Array.isArray(favourites)
      ? favourites.filter((entry) => typeof entry === 'string' && entry !== id)
      : [];
    write({ favourites: on ? [...others, id] : others });
  },
};
