// SPDX-License-Identifier: GPL-3.0-or-later
// The legend of the map: the meaning of every sign, and below it the switches of the layers.
import type { Layers } from '../contract/types';
import type { Translator } from '../i18n';
import { h, icon, type Child } from './dom';
import { toggle } from './filters';
import { DEPTH_STEPS } from './format';

export interface LegendState {
  tr: Translator;
  layers: Layers;
  /** The parts of the two coloured layers. They draw themselves. */
  snow: HTMLElement;
  weather: HTMLElement;
}

export function renderLegend(
  box: HTMLElement,
  { tr, layers, snow, weather }: LegendState,
  change: (layer: keyof Layers, on: boolean) => void,
): void {
  const layer = (key: keyof Layers, testid: string): HTMLElement =>
    toggle(
      tr.t(`layers.${key}`),
      layers[key],
      testid,
      (on) => change(key, on),
      tr.t('tool.layers.tip'),
    );
  const sample = (className: string, ...children: Child[]): HTMLElement =>
    h('span', { class: `sample ${className}`, attrs: { 'aria-hidden': 'true' } }, ...children);
  box.replaceChildren(
    h(
      'summary',
      { attrs: { 'data-tip': tr.t('legend.tip') } },
      icon('legend', 18),
      tr.t('legend.title'),
    ),
    h(
      'div',
      { class: 'legend-body' },
      h('h3', {}, tr.t('legend.signs')),
      h('p', {}, sample('sample-place', icon('sled', 14), '35'), tr.t('legend.destination')),
      h(
        'p',
        {},
        sample('', h('span', { class: 'match-sign' }, icon('filter', 14))),
        tr.t('legend.match'),
      ),
      h('p', {}, sample('sample-place sample-mapped', icon('pin', 14), '?'), tr.t('legend.mapped')),
      h('p', {}, sample('sample-station depth-3', '80'), tr.t('legend.station')),
      h('p', {}, sample('sample-cluster', '×12'), tr.t('legend.cluster')),
      h('p', {}, sample('sample-station sample-old', '80'), tr.t('legend.old')),
      h('p', {}, tr.t('legend.estimate')),
      h('p', {}, tr.t('legend.unknown')),
      h(
        'ul',
        { class: 'legend-status' },
        ...(
          [
            ['open', 'check', 'unknown'],
            ['partial', 'half', 'unknown'],
            ['closed', 'cross', 'closed'],
            ['scheduled', 'clock', 'unknown'],
            ['unknown', 'question', 'unknown'],
          ] as const
        ).map(([status, name, tone]) =>
          h(
            'li',
            { class: `tone-${tone}` },
            h('span', { class: 'badge' }, icon(name, 12)),
            status === 'unknown'
              ? tr.t('status.unknown')
              : tr.t('status.entry', { status: tr.t(`status.${status}`) }),
          ),
        ),
      ),
      h('p', {}, tr.t('legend.scale')),
      h(
        'div',
        { class: 'scale' },
        ...[0, ...DEPTH_STEPS].map((from, index) =>
          h('span', { class: `depth-${index}` }, index === 5 ? `${from}+` : String(from)),
        ),
      ),
      h('h3', {}, tr.t('layers.title')),
      layer('destinations', 'layer-destinations'),
      layer('stations', 'layer-stations'),
      layer('empty', 'layer-empty'),
      toggle(
        tr.t('layers.snow'),
        layers.snow,
        'layer-snow',
        (on) => change('snow', on),
        tr.t('snowmap.tip'),
      ),
      snow,
      toggle(
        tr.t('layers.weather'),
        layers.weather,
        'layer-weather',
        (on) => change('weather', on),
        tr.t('weathermap.tip'),
      ),
      weather,
    ),
  );
}
