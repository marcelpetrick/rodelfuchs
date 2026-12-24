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
