// SPDX-License-Identifier: GPL-3.0-or-later

const MAX_LENGTH = 200;
let last: string | null = null;

/**
 * The text of an error without the changing part of an address and without decimal numbers,
 * because these can hold a position. Cut by visible characters.
 */
function describe(error: unknown): string {
  const text = String(error)
    .replace(/(https?:\/\/[^\s?#]+)[?#]\S*/g, '$1')
    .replace(/-?\d+\.\d+/g, '…');
  // An error in an old browser must not fail here: some have no Segmenter.
  const characters =
    'Segmenter' in Intl
      ? Array.from(new Intl.Segmenter().segment(text), ({ segment }) => segment)
      : Array.from(text);
  return characters.length > MAX_LENGTH ? `${characters.slice(0, MAX_LENGTH).join('')}…` : text;
}

/** Logs an error and keeps its text for the sources panel. Nothing leaves the browser. */
export function report(error: unknown, where: string): void {
  console.error(`[RodelFuchs] ${where}`, error);
  last = `${where}: ${describe(error)}`;
}

/** The last reported error since the page opened, or null. */
export const lastError = (): string | null => last;
