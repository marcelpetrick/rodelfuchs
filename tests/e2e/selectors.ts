// SPDX-License-Identifier: GPL-3.0-or-later
// The only place that knows the marks of the page. Every value is a data-testid.

export const TEST_IDS = {
  map: 'map',
  list: 'group-check',
  /** One entry of the list. */
  card: 'card',
  /** Only the detail view has the way back to the list. */
  detail: 'detail-back',
  /** The link to the operator inside the detail. */
  officialLink: 'website',
  /** The button with the current language. It opens the list of the others. */
  langSwitch: 'lang-switch',
  langMenu: 'lang-menu',
  langFr: 'lang-fr',
  langEs: 'lang-es',
  langIt: 'lang-it',
  /** Opens the other tools on a phone. */
  menu: 'menu',
  more: 'more',
  toast: 'live-region',
  themeSwitch: 'theme-switch',
  snowfallSwitch: 'snowfall-switch',
  /** Opens the source panel. */
  sources: 'sources',
  /** For example "5/6 Quellen geladen". */
  progress: 'progress',
  sourcePanel: 'source-panel',
  /** One source in the panel, with the class state-ok, state-error and so on. */
  sourceRow: 'source',
  /** Has the class worker-worker or worker-main-thread and the number of messages as text. */
  workerState: 'worker-state',
  /** Inside the source panel. */
  refresh: 'source-refresh',
  /** Messages inside the source panel. */
  sourceStatus: 'source-status',
  filterSnow: 'filter-snow',
  dialogClose: 'dialog-close',
  distanceTool: 'distance-tool',
  about: 'about',
  filtersOpen: 'filters-open',
  filterDialog: 'filters',
  layerStations: 'layer-stations',
  layerDestinations: 'layer-destinations',
  legend: 'legend',
} as const;

export type TestId = keyof typeof TEST_IDS;

export function css(id: TestId): string {
  return `[data-testid="${TEST_IDS[id]}"]`;
}

/** Leaflet class names. They belong to the library, not to our page. */
export const LEAFLET = {
  zoomIn: '.leaflet-control-zoom-in',
  zoomOut: '.leaflet-control-zoom-out',
  pane: '.leaflet-map-pane',
  zoomProxy: '.leaflet-proxy',
  marker: '.leaflet-marker-icon',
} as const;
