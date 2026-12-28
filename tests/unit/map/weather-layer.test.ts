// SPDX-License-Identifier: GPL-3.0-or-later
import * as L from 'leaflet';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GRID, NO_CELL, type Cell } from '../../../src/domain/weather-map';
import {
  patternId,
  VALUE_LOOKS,
  valueSample,
  WeatherLayer,
  weatherSample,
} from '../../../src/map/weather-layer';
import { polyfill } from '../ui/setup';

const COUNT = GRID.columns * GRID.rows;
const name = (m: number): string => `ab ${m} m`;
let map: L.Map;
let layer: WeatherLayer;
const cells = (cell: Cell): Cell[] => Array<Cell>(COUNT).fill(cell);
const paths = (): SVGPathElement[] => [
  ...document.querySelectorAll<SVGPathElement>('.leaflet-weather-pane .leaflet-zoom-animated path'),
];
/** The fill of each block. The first path is the area around the grid. */
const fills = (): string[] => paths().map((path) => path.getAttribute('fill') ?? '');
const labels = (): (string | null)[] =>
  [...document.querySelectorAll('.weather-line')].map((label) => label.textContent);

beforeEach(() => {
  polyfill();
  document.body.innerHTML = '<div id="map"></div>';
  map = L.map('map', { fadeAnimation: false, zoomAnimation: false }).setView([47.4, 11.6], 8);
  layer = new WeatherLayer();
});
afterEach(() => map.remove());

describe('weather layer', () => {
  it('is hatched everywhere until it has values', () => {
    expect(document.querySelector('.leaflet-weather-pane')).toBeNull();
    layer.addTo(map);
    expect(paths()).toHaveLength(COUNT + 1);
    expect(new Set(fills())).toEqual(new Set([`url(#${patternId(NO_CELL)})`]));
  });

  it('has a pattern for each look, and none for a dry field', () => {
    layer.addTo(map);
    const looks: Cell[] = (['rain', 'both', 'snow'] as const).flatMap((kind) =>
      [0, 1, 2, 3].map((step) => ({ kind, step, snowLineM: 1234 })),
    );
    const list: Cell[] = [...looks, { kind: 'dry', step: 0, snowLineM: 1234 }];
    layer.show([...list, ...cells(NO_CELL)].slice(0, COUNT), name);
    const shown = fills().slice(1, list.length + 1);
    expect(new Set(shown.slice(0, 12)).size).toBe(12);
    for (const fill of shown.slice(0, 12))
      expect(document.querySelector(fill.slice(4, -1))?.tagName).toBe('pattern');
    expect(shown[12]).toBe('none');
    // Around the grid nobody knows anything.
    expect(fills()[0]).toBe(`url(#${patternId(NO_CELL)})`);
  });

  it('has a sample of each look for the legend', () => {
    const sample = (kind: Cell['kind']): [string | undefined, number] => {
      const picture = weatherSample(kind);
      return [
        picture.querySelector('g')?.getAttribute('class') ?? undefined,
        picture.querySelectorAll('path').length,
      ];
    };
    expect(sample('rain')).toEqual(['weather-rain weather-step-2', 2]);
    expect(sample('none')).toEqual(['weather-none weather-step-2', 1]);
    expect(sample('dry')).toEqual([undefined, 0]);
  });

  it('writes the snow line where the height decides, rounded to 100 m', () => {
    layer.addTo(map);
    const both: Cell = { kind: 'both', step: 1, snowLineM: 1234 };
    layer.show([both, ...cells({ kind: 'rain', step: 1, snowLineM: 2300 }).slice(1)], name);
    expect(labels()).toEqual(['ab 1200 m']);
    layer.show([{ ...both, snowLineM: 1260 }, ...cells(NO_CELL).slice(1)], name);
    expect(labels()).toEqual(['ab 1300 m']);
    const [same] = document.querySelectorAll('.weather-line');
    layer.show([{ ...both, snowLineM: 1310 }, ...cells(NO_CELL).slice(1)], name);
    // The same words are not written a second time.
    expect(document.querySelector('.weather-line')).toBe(same);
    layer.show([], name);
    expect(labels()).toEqual([]);
    expect(new Set(fills())).toEqual(new Set([`url(#${patternId(NO_CELL)})`]));
  });

  it('shows a number and a colour for each value (REQ-090)', () => {
    layer.addTo(map);
    layer.showValues('gusts', [30, 70, null], (value) => `${value} km/h`);
    expect(labels()).toEqual(['30 km/h', '70 km/h']);
    const [clear, coloured, unknown] = fills().slice(1);
    expect(clear).toBe('none');
    expect(coloured).toBe('url(#weather-gusts-2)');
    expect(unknown).toBe(`url(#${patternId(NO_CELL)})`);
    layer.showValues('temperature', [-3, 3], (value) => `${value} °C`);
    expect(fills().slice(1, 3)).toEqual(['url(#weather-cold-0)', 'url(#weather-warm-1)']);
    // Back to rain and snow nothing of it stays.
    layer.show(cells(NO_CELL), name);
    expect(labels()).toEqual([]);
  });

  it('has a pattern and a sample for each step of a value', () => {
    layer.addTo(map);
    for (const looks of Object.values(VALUE_LOOKS)) {
      expect(new Set(looks.map(patternId)).size).toBe(looks.length);
      for (const look of looks) {
        const isClear = look.kind === 'dry';
        expect(document.getElementById(patternId(look)) === null).toBe(isClear);
        expect(valueSample(look).querySelector('rect') === null).toBe(isClear);
      }
    }
  });

  it('hides the heights when the fields are too small for them', () => {
    layer.addTo(map);
    const pane = map.getPane('weather') as HTMLElement;
    expect(pane.classList.contains('is-far')).toBe(false);
    map.setZoom(7, { animate: false });
    expect(pane.classList.contains('is-far')).toBe(true);
    map.setZoom(9, { animate: false });
    expect(pane.classList.contains('is-far')).toBe(false);
  });

  it('leaves nothing behind when it goes off, and comes back', () => {
    layer.addTo(map);
    layer.show(cells({ kind: 'both', step: 1, snowLineM: 1000 }), name);
    layer.remove();
    expect(paths()).toHaveLength(0);
    expect(labels()).toEqual([]);
    layer.addTo(map);
    expect(paths()).toHaveLength(COUNT + 1);
    expect(labels()).toHaveLength(COUNT);
    expect(document.querySelectorAll('.weather-patterns')).toHaveLength(1);
  });
});
