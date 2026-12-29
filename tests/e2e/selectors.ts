// SPDX-License-Identifier: GPL-3.0-or-later
// The only place that knows the marks of the page. Every value is a data-testid.

export const TEST_IDS = {
  map: 'map',
  list: 'group-check',
  /** For example "1 passt, 67 zu prüfen" or "68 Orte zu prüfen". */
  listCount: 'list-count',
  onlyFavourites: 'only-favourites',
  /** The search field above the cards. */
  search: 'search',
  /** Empties the field. In view only while there is a text. */
  searchClear: 'search-clear',
  /** The form for a missing place. In view only when the search found nothing. */
  searchMissing: 'search-missing',
  /** Adds the next cards. In view only while there are more. */
  listMore: 'list-more',
  /** Says that something is wrong. Hidden while all is well. */
  banner: 'banner',
  /** One entry of the list. */
  card: 'card',
  /** Only the detail view has the way back to the list. */
  detail: 'detail-back',
  /** The link to the operator inside the detail. */
  officialLink: 'website',
  /** The price for the family at the top of the detail. */
  detailPrice: 'detail-price',
  directions: 'directions',
  compareToggle: 'compare-toggle',
  /** Opens the comparison. With one place it only asks for a second one. */
  compareOpen: 'compare-open',
  compareDialog: 'compare-dialog',
  /** The button with the current language. It opens the list of the others. */
  langSwitch: 'lang-switch',
  langMenu: 'lang-menu',
  langFr: 'lang-fr',
  langEs: 'lang-es',
  langIt: 'lang-it',
  /** One line in the language of the browser. Not there for a German browser. */
  languageOffer: 'language-offer',
  languageOfferSwitch: 'language-offer-switch',
  languageOfferClose: 'language-offer-close',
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
  /** Says which data does not load, why, and what shows instead. */
  sourceNotice: 'source-notice',
  sourceNoticeRetry: 'source-notice-retry',
  sourceNoticeDetails: 'source-notice-details',
  /** The pictures of the map do not load. */
  mapNote: 'map-note',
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
  distancePanel: 'distance-panel',
  /** The distance, or how to choose a point. */
  distanceResult: 'distance-result',
  about: 'about',
  aboutDialog: 'about-dialog',
  /** Shows every place of the list on the map. */
  fit: 'fit',
  /** Back to the view of the start. */
  home: 'home',
  filtersOpen: 'filters-open',
  filterDialog: 'filters',
  filterReset: 'filter-reset',
  filterDone: 'filter-done',
  layerStations: 'layer-stations',
  layerDestinations: 'layer-destinations',
  legend: 'legend',
  /** The switch of the snow map beside the legend. */
  snowMap: 'snow-map',
  /** The colours, in view while the snow map is on. */
  snowKey: 'snow-key',
  /** What the values are made of, inside the legend. */
  snowLegend: 'snow-legend',
  /** The calculated value at a point. */
  snowPopup: 'snow-popup',
  /** The switch of the weather beside the one of the snow map. */
  weatherMap: 'weather-map',
  /** The hour, the slider and the signs, in view while the weather is on. */
  weatherKey: 'weather-key',
  /** For example "Sa 14 Uhr". */
  weatherHour: 'weather-hour',
  weatherTime: 'weather-time',
  /** Rain and snow, new snow, temperature or gusts. */
  weatherView: 'weather-view',
  weatherAfternoon: 'weather-afternoon',
  /** Rain, snow, temperature and snow line at a point. */
  weatherPopup: 'weather-popup',
  /** The same inside the details of a snow station. */
  stationWeather: 'station-weather',
  /** The measured depths of the last days. */
  stationHistory: 'snow-history',
  stationHistoryMonth: 'snow-history-month',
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
  credits: '.leaflet-control-attribution',
  scale: '.leaflet-control-scale-line',
} as const;
