// SPDX-License-Identifier: GPL-3.0-or-later
import * as L from 'leaflet';
import type { Station, Trip } from '../contract/types';
import type { Translator } from '../i18n';
import { h, hiddenText, icon } from '../ui/dom';
import { depthStep, depthText, statusView } from '../ui/format';

export function stationDepth(tr: Translator, station: Station): string {
  return station.depthCm === null ? tr.t('station.noReading') : `${tr.number(station.depthCm)} cm`;
}

/** Round marker: the measured depth on a blue scale. 0 is a value, "–" is a missing reading. */
export function stationIcon(tr: Translator, station: Station, selected = false): L.DivIcon {
  const depth = station.depthCm;
  return L.divIcon({
    className: `station${selected ? ' is-selected' : ''}`,
    // The touch area is larger than the drawing.
    iconSize: [44, 44],
    html: h(
      'span',
      { class: `station-dot ${depth === null ? 'depth-none' : `depth-${depthStep(depth)}`}` },
      h(
        'span',
        { attrs: { 'aria-hidden': 'true' } },
        depth === null ? '–' : String(Math.round(depth)),
      ),
      hiddenText(tr.t('station.label', { name: station.name, depth: stationDepth(tr, station) })),
    ),
  });
}

export interface DestinationLook {
  selected: boolean;
  passes: boolean;
  favourite: boolean;
}

const SIGN = { official: 'sled', 'local-tip': 'heart', mapped: 'pin' } as const;

export function destinationLabel(tr: Translator, trip: Trip): string {
  return tr.t('marker.destination', {
    name: trip.destination.name,
    depth: depthText(tr, trip.snow.depthCm, trip.snow.evidence),
    status: statusView(tr, trip).text,
  });
}

/** Signpost marker: sled, snow depth and a status symbol. */
export function destinationIcon(tr: Translator, trip: Trip, look: DestinationLook): L.DivIcon {
  const status = statusView(tr, trip);
  const classes = [
    'place',
    `tone-${status.tone}`,
    `is-${trip.destination.category}`,
    look.selected && 'is-selected',
    look.passes && 'is-match',
    look.favourite && 'is-favourite',
  ];
  return L.divIcon({
    className: classes.filter(Boolean).join(' '),
    iconSize: [92, 44],
    iconAnchor: [46, 52],
    html: h(
      'span',
      { class: 'place-sign' },
      icon(SIGN[trip.destination.category], 16),
      h(
        'span',
        { class: 'place-depth', attrs: { 'aria-hidden': 'true' } },
        depthText(tr, trip.snow.depthCm, trip.snow.evidence),
      ),
      h('span', { class: 'badge' }, icon(status.icon, 12)),
      hiddenText(destinationLabel(tr, trip)),
    ),
  });
}

export function clusterIcon(
  kind: 'destination' | 'station',
  count: number,
  label: string,
): L.DivIcon {
  return L.divIcon({
    className: `cluster cluster-${kind}`,
    iconSize: kind === 'destination' ? [54, 44] : [44, 44],
    html: h(
      'span',
      {},
      kind === 'destination' && icon('sled', 16),
      // The "×" separates a number of points from a snow depth.
      h('span', { attrs: { 'aria-hidden': 'true' } }, `×${count}`),
      hiddenText(label),
    ),
  });
}

/** The house marks the start of the straight line, the pin marks the centre of Munich. */
export function originIcon(label: string, name: 'home' | 'pin'): L.DivIcon {
  return L.divIcon({
    className: 'origin',
    iconSize: [28, 28],
    html: h('span', {}, icon(name, 16), hiddenText(label)),
  });
}
