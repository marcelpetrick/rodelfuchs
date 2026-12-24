// SPDX-License-Identifier: GPL-3.0-or-later
import type { Lang } from '../contract/types';

export interface Release {
  version: string;
  /** 1 to 5 short points for visitors. */
  notes: Record<Lang, string[]>;
}

/** Newest version first. */
export const RELEASES: Release[] = [
  {
    version: '0.2.0',
    notes: {
      de: [
        'Zehn neue Rodelhügel in und um München',
        'Schnellfilter: kostenlos, für kleine Kinder, Tipp von Locals, mehrfach empfohlen',
        'Jeder Tipp zeigt, wer ihn empfiehlt',
        'Orte, die nicht zur Auswahl passen, verschwinden aus Liste und Karte',
      ],
      en: [
        'Ten new sledding hills in and around Munich',
        'Quick filters: free, for small children, local tip, recommended more than once',
        'Each tip shows who recommends it',
        'Places that do not fit your choice leave the list and the map',
      ],
    },
  },
  {
    version: '0.1.0',
    notes: {
      de: [
        'Karte mit Rodelplätzen und Schneestationen',
        'Liste „Wohin heute?“ mit ehrlichen Gründen, was noch zu prüfen ist',
        'Luftlinie ab München messen',
        'Familienpreis, Filter, Deutsch und Englisch, hell und dunkel',
      ],
      en: [
        'Map with sledding places and snow stations',
        'List “Where to go today?” with honest reasons what to check',
        'Measure the straight line from Munich',
        'Family price, filters, German and English, light and dark',
      ],
    },
  },
];
