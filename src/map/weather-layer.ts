// SPDX-License-Identifier: GPL-3.0-or-later
// The forecast as a layer of Leaflet: one block for each point of the grid. Blocks show how coarse
// the forecast is; a smooth picture would look finer than it is. A change of the hour only changes
// the fill of the blocks, so the browser has nearly nothing to do.
import * as L from 'leaflet';
import {
  GRID,
  gridBox,
  NO_CELL,
  valueStep,
  type Cell,
  type CellKind,
  type ValueView,
} from '../domain/weather-map';

const PANE = 'weather';
const SVG = 'http://www.w3.org/2000/svg';
/** Side of a pattern in pixels. */
const SIZE = 36;
/** Below this zoom a field is narrower than the words in it. */
const LABEL_ZOOM = 8;
const ROUND_M = 100;

const RAIN = 'M0 -4V4';
const FLAKE = 'M0 -4.5V4.5M-3.9 -2.25L3.9 2.25M-3.9 2.25L3.9 -2.25';
/** The two signs of each pattern: drops, stars, or one of each. */
const SIGNS = { rain: [RAIN, RAIN], both: [FLAKE, RAIN], snow: [FLAKE, FLAKE] } as const;

/** A colour without signs: the number in the field says the same. */
type Tint = 'fresh' | 'cold' | 'warm' | 'gusts';
interface Look {
  kind: CellKind | Tint;
  step: number;
}

const DRY: Look = { kind: 'dry', step: 0 };
/** One look for each step. The first one is below all of them. */
export const VALUE_LOOKS: Record<ValueView, readonly Look[]> = {
  fresh: [DRY, ...[0, 1, 2, 3].map((step): Look => ({ kind: 'fresh', step }))],
  temperature: [
    { kind: 'cold', step: 3 },
    { kind: 'cold', step: 2 },
    { kind: 'cold', step: 0 },
    { kind: 'warm', step: 1 },
    { kind: 'warm', step: 3 },
  ],
  gusts: [DRY, ...[1, 2, 3].map((step): Look => ({ kind: 'gusts', step }))],
};

export const patternId = ({ kind, step }: Look): string =>
  kind === 'none' ? 'weather-none' : `weather-${kind}-${step}`;

function svg(tag: string, attributes: Record<string, string | number>): SVGElement {
  const element = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, String(value));
  return element;
}

function pattern(cell: Look, size: number, ...content: SVGElement[]): SVGElement {
  const element = svg('pattern', {
    id: patternId(cell),
    class: `weather-${cell.kind} weather-step-${cell.step}`,
    width: size,
    height: size,
    patternUnits: 'userSpaceOnUse',
  });
  element.append(svg('rect', { width: size, height: size }), ...content);
  return element;
}

/** The colours come from the style sheet, so they follow the theme by themselves. */
function patterns(): SVGElement {
  const root = svg('svg', { class: 'weather-patterns', width: 0, height: 0 });
  const kinds = Object.entries(SIGNS) as [keyof typeof SIGNS, readonly [string, string]][];
  const place = (share: number): string => `translate(${SIZE * share} ${SIZE * share})`;
  root.append(
    // The same hatching as on the snow map.
    pattern(NO_CELL, 16, svg('path', { d: 'M-4 4L4 -4M0 16L16 0M12 20L20 12' })),
    ...kinds.flatMap(([kind, [first, second]]) =>
      [0, 1, 2, 3].map((step) =>
        pattern(
          { kind, step },
          SIZE,
          svg('path', { d: first, transform: place(0.25) }),
          svg('path', { d: second, transform: place(0.75) }),
        ),
      ),
    ),
    ...Object.values(VALUE_LOOKS).flatMap((looks) =>
      looks.filter((look) => look !== DRY).map((look) => pattern(look, SIZE)),
    ),
  );
  return root;
}

/** The colour of a step for the legend. */
export function valueSample({ kind, step }: Look): SVGElement {
  const root = svg('svg', { class: 'weather-swatch', viewBox: '0 0 30 16', 'aria-hidden': 'true' });
  if (kind === 'dry') return root;
  const look = svg('g', { class: `weather-${kind} weather-step-${step}` });
  look.append(svg('rect', { width: 30, height: 16 }));
  root.append(look);
  return root;
}

/** A sample of a look for the legend, with its whole signs. */
export function weatherSample(kind: CellKind): SVGElement {
  const root = svg('svg', { class: 'weather-swatch', viewBox: '0 0 30 16', 'aria-hidden': 'true' });
  if (kind === 'dry') return root;
  const look = svg('g', { class: `weather-${kind} weather-step-2` });
  look.append(svg('rect', { width: 30, height: 16 }));
  if (kind === 'none') look.append(svg('path', { d: 'M0 8L8 0M4 16L20 0M16 16L30 2' }));
  else {
    SIGNS[kind].forEach((d, index) =>
      look.append(svg('path', { d, transform: `translate(${index === 0 ? 9 : 21} 8)` })),
    );
  }
  root.append(look);
  return root;
}

const fillOf = (cell: Look): L.PathOptions =>
  cell.kind === 'dry' ? { fill: false } : { fill: true, fillColor: `url(#${patternId(cell)})` };

/** Everything around the grid, with the grid as a hole in it. */
const AROUND: L.LatLngTuple[][] = [
  [
    [-85, -540],
    [85, -540],
    [85, 540],
    [-85, 540],
  ],
  [
    [GRID.south, GRID.west],
    [GRID.north, GRID.west],
    [GRID.north, GRID.east],
    [GRID.south, GRID.east],
  ],
];

export class WeatherLayer extends L.LayerGroup {
  private readonly fields: L.Rectangle[] = [];
  private readonly looks: string[] = [];
  private readonly labels = L.layerGroup();
  private labelLook = '';

  constructor() {
    super();
    const options: L.PathOptions = {
      // The space around the view is drawn too: while the map moves, a gap would look dry.
      renderer: new L.SVG({ pane: PANE, padding: 0.6 }),
      pane: PANE,
      stroke: false,
      interactive: false,
      fillOpacity: 1,
      ...fillOf(NO_CELL),
    };
    this.addLayer(L.polygon(AROUND, options));
    for (let index = 0; index < GRID.columns * GRID.rows; index += 1) {
      const { south, west, north, east } = gridBox(index);
      const corners: L.LatLngTuple[] = [
        [south, west],
        [north, east],
      ];
      const field = L.rectangle(corners, options);
      this.fields.push(field);
      this.looks.push(patternId(NO_CELL));
      this.addLayer(field);
    }
    this.addLayer(this.labels);
  }

  override onAdd(map: L.Map): this {
    if (!map.getPane(PANE)) {
      // Above the base map (200), below the lines (400) and the markers.
      const pane = map.createPane(PANE);
      pane.style.zIndex = '250';
      // A screen reader gets the words of the key and of the window at a point.
      pane.setAttribute('aria-hidden', 'true');
      pane.append(patterns());
    }
    map.on('zoomend', this.followZoom, this);
    this.followZoom({ target: map });
    return super.onAdd(map);
  }

  override onRemove(map: L.Map): this {
    map.off('zoomend', this.followZoom, this);
    return super.onRemove(map);
  }

  /** One cell for each field, and the words for a snow line in metres. */
  show(cells: Cell[], words: (heightM: number) => string): void {
    this.paint(
      cells,
      cells.map(({ kind, snowLineM }) =>
        kind === 'both' ? words(Math.round((snowLineM as number) / ROUND_M) * ROUND_M) : null,
      ),
    );
  }

  /** One number for each field; null = nobody knows. */
  showValues(view: ValueView, values: (number | null)[], words: (value: number) => string): void {
    this.paint(
      values.map((value) =>
        value === null ? NO_CELL : (VALUE_LOOKS[view][valueStep(view, value)] as Look),
      ),
      values.map((value) => (value === null ? null : words(value))),
    );
  }

  private paint(looks: Look[], texts: (string | null)[]): void {
    this.fields.forEach((field, index) => {
      const cell = looks[index] ?? NO_CELL;
      const look = patternId(cell);
      if (this.looks[index] === look) return;
      this.looks[index] = look;
      field.setStyle(fillOf(cell));
    });
    if (texts.join('|') === this.labelLook) return;
    this.labelLook = texts.join('|');
    this.labels.clearLayers();
    texts.forEach((text, index) => {
      if (text === null) return;
      const { south, west, north, east } = gridBox(index);
      const label = document.createElement('span');
      label.textContent = text;
      const icon = L.divIcon({ className: 'weather-line', iconSize: [0, 0], html: label });
      const centre: L.LatLngTuple = [(south + north) / 2, (west + east) / 2];
      L.marker(centre, {
        icon,
        pane: PANE,
        interactive: false,
        keyboard: false,
        // Above the signs of the fields, wherever the map was moved to.
        zIndexOffset: 1_000_000,
      }).addTo(this.labels);
    });
  }

  private followZoom({ target }: { target: L.Map }): void {
    (target.getPane(PANE) as HTMLElement).classList.toggle('is-far', target.getZoom() < LABEL_ZOOM);
  }
}
