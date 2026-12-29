// SPDX-License-Identifier: GPL-3.0-or-later
import 'leaflet/dist/leaflet.css';
import '../styles/main.css';
import type {
  DataClient,
  Destination,
  LatLon,
  MapViewState,
  Snapshot,
  SortKey,
  Station,
  Trip,
  UiLang,
} from '../contract/types';
import { DEFAULT_FAMILY, DEFAULT_FILTERS, MUNICH, type TripContext } from '../domain';
import { dayWindow } from '../domain/sort';
import { searchWords } from '../domain/text';
import { createTranslator, type TextKey, type Translator } from '../i18n';
import { LANGUAGES } from '../i18n/languages';
import { isLoaded, loadLanguage } from '../i18n/packs';
import { MapView } from '../map/map-view';
import { MIN_SNOW_ZOOM } from '../map/tiles';
import { renderDetail, renderStation } from './detail';
import { openDialog } from './dialog';
import {
  h,
  hiddenText,
  icon,
  isSeen,
  mustFollow,
  replaceContent,
  restoreFocus,
  type Child,
} from './dom';
import {
  createSnowfall,
  createTheme,
  installTooltips,
  prefersReducedMotion,
  Sheet,
  type SheetState,
} from './effects';
import { renderDistancePanel, type OriginChoice } from './distance';
import { kmText } from './format';
import { entryOf, type Entry } from './history-entry';
import { renderAbout, renderHelp } from './info';
import { isByKeyboard, watchInput } from './input';
import { closeLanguageMenuOutside } from './language-menu';
import { offeredLanguage, renderLanguageOffer } from './language-offer';
import { renderLegend } from './legend';
import {
  CARDS_PER_STEP,
  chooseTrips,
  createSearch,
  renderList,
  whyEmpty,
  type Paging,
  type Search,
} from './list';
import { installMenu, isMenuOpen, setMenu } from './menu';
import { report } from './report';
import {
  choseLanguage,
  choseStations,
  decodeUrl,
  encodeUrl,
  loadSettings,
  START_VIEW,
  START_VIEW_PHONE,
  type Settings,
} from './settings';
import { settingsStore, type SettingsChange } from './settings-store';
import { createSnowHistory } from './snow-history';
import { createSnowMap } from './snow-map';
import { createSourceNotice } from './source-notice';
import { renderToolbar, type ToolbarActions } from './toolbar';
import { createWeatherMap, type WeatherMapData } from './weather-map';
import {
  openCompareWindow,
  openFilterWindow,
  openSourceWindow,
  type FilterWindow,
  type SourceWindow,
} from './windows';

export interface AppDeps {
  createClient(): DataClient;
  loadRegistry(): Destination[];
  buildTrips(registry: Destination[], snapshot: Snapshot, context: TripContext): Trip[];
  sortTrips(trips: Trip[], key: SortKey, now: Date): Trip[];
  distanceKm(a: LatLon, b: LatLon): number;
  now(): Date;
}

const TRUDERING: LatLon = { lat: 48.126, lon: 11.6634 };
const MAX_COMPARE = 4;
/** More mapped runs than this on the map: the visitor looks at the region, not at the runs. */
const MAX_WEATHER_ON_MAP = 25;
/** So long the page waits for the stored language before it shows German. */
const LANGUAGE_WAIT_MS = 1000;
/** Who types a word makes shorter pauses than this. */
const SEARCH_PAUSE_MS = 200;
/** About five pixels at zoom 11: a resize shifts the map a little, a finger shifts it more. */
const SAME_VIEW_DEG = 0.004;
/** The page shows a place at least this close. */
const PLACE_ZOOM = 11;
/** The room for a distance on two lines. */
const DISTANCE_PX = 60;
/** So often the page looks whether the day of the list is over. A sleeping computer has no event. */
const DAY_CHECK_MS = 60_000;

/** A new button under a pressed finger would lose the tap. */
const isPressed = (): boolean =>
  document.querySelector('button:active, a:active, select:active') !== null;

const EMPTY: Snapshot = {
  stations: [],
  liveDestinations: [],
  weather: {},
  sources: [],
  worker: { mode: 'main-thread', messages: 0, lastRunMs: null },
  loading: false,
  online: true,
  lastSuccessAt: null,
};

export interface App {
  map: MapView;
  dispose(): void;
}

/** In such a window the page scrolls as a whole. The same limits are in main.css. */
const VERY_LOW = 'screen and (max-width: 56.24em) and (max-height: 300px)';
const isVeryLow = (): boolean => window.matchMedia(VERY_LOW).matches;

/** The language that the address names; null = none. */
const languageOfAddress = (): string | null =>
  new URLSearchParams(location.hash.slice(1)).get('lang');

export function startApp(root: HTMLElement, deps: AppDeps): App {
  const url = decodeUrl(location.hash, loadSettings());
  const settings: Settings = url.settings;
  /** The entry of the history that a reload finds again; null = a new visit, maybe from a link. */
  const own = entryOf(history.state);
  // The sender of a link did not mean the favourites of this visitor. The stored choice stays.
  let shared = own ? own.shared : url.view !== null;
  if (shared) settings.onlyFavourites = false;
  const wide = (): boolean => window.matchMedia('(min-width: 56.25em)').matches;
  // The page writes "de" into its own address. After a reload that is no wish of the visitor.
  const linked = languageOfAddress();
  const isWished = linked !== null && !(own && !own.shared && linked === 'de');
  const offered =
    isWished || choseLanguage() || !settings.languageOffer
      ? null
      : offeredLanguage(navigator.languages);
  // On a phone the station circles cover the places. A saved choice or a shared link wins.
  if (!wide() && url.view === null && !choseStations()) {
    settings.layers.stations = false;
  }
  let tr: Translator = createTranslator(
    // The language of a link still loads: the stored one shows until then.
    [settings.lang, loadSettings().lang].find(isLoaded) ?? 'de',
  );
  /** The last choice. An older one that arrives late does not count any more. */
  let wanted: UiLang | null = tr.lang;
  /** The language that the visitor picked on this page. "Back" does not undo it. */
  let picked: UiLang | null = null;
  let snapshot: Snapshot = EMPTY;
  let trips: Trip[] = [];
  let registry: Destination[] = [];
  let selectedId: string | null = url.place;
  let stationId: string | null = url.place === null ? (own?.station ?? null) : null;
  let problem: TextKey | null = null;
  let broken = false;
  /** True until something answers. A later refresh does not count as the first load. */
  let firstLoad = true;
  let origin: OriginChoice = settings.origin;
  let position: LatLon | null = null;
  /** Counts the choices of the start point. A late position belongs to an older one. */
  let originChoice = 0;
  let measuring = false;
  /**
   * The sheet before the distance tool, the snow map or the weather made room for the map; null =
   * there is nothing to give back.
   */
  let sheetBefore: SheetState | null = null;
  /** True while a layer is on that somebody switched on here. A link asks for no room (D-137). */
  let layerNeedsRoom = false;
  /** The control that opened the place gets the focus back. */
  let returnFocus = '';
  /** The marker that a key opened, when the list has no card for it. */
  let returnMarker: Parameters<MapView['focusMarker']> | null = null;
  /** The map before the page zoomed to a place; null = nothing to restore. */
  let viewBefore: MapViewState | null = own?.view ?? null;
  let zoomedTo: LatLon | null = viewBefore && url.view;
  /**
   * Set while the own position has shaped what the map shows: the last view before that. Only this
   * one goes into the address and the history. null = the map shows a view that everybody may see.
   */
  let openView: MapViewState | null = null;
  /** True while the page itself moves the map to free a marker. */
  let freeing = false;
  let link = own?.link ?? 0;
  let target: { point: LatLon; name: string | null } | null = null;
  let compared: string[] = [];
  let awaitingRefresh = false;
  /** The open window; null = closed. At most one of the two is open. */
  let filterWindow: FilterWindow | null = null;
  let sourceWindow: SourceWindow | null = null;
  const requested = new Set<string>();
  const paging: Paging = { shown: CARDS_PER_STEP };
  let client: DataClient | null = null;
  /** The words of the search. They are no setting: nothing stores them, a reload forgets them. */
  let words: string[] = [];
  let searchTimer = 0;
  /** The length of the list without the search. */
  let shownInAll = paging.shown;

  // The stored language starts to load before everything else. Only the map shows until then.
  const reveal = (): void => root.classList.remove('is-waiting');
  let revealTimer = 0;
  if (tr.lang !== settings.lang) {
    root.classList.add('is-waiting');
    revealTimer = window.setTimeout(reveal, LANGUAGE_WAIT_MS);
    void startLanguage(settings.lang).then(reveal);
  }

  const theme = createTheme(settings.theme);
  const stopInput = watchInput();
  const snowing = (): boolean => settings.snowfall ?? !prefersReducedMotion();

  // The fixed frame of the page. Its content is drawn again when the language changes.
  const header = h('header', { class: 'toolbar' });
  const mapBox = h('div', {
    class: 'map',
    attrs: { id: 'map', 'data-testid': 'map', role: 'region' },
  });
  // Inside the map, the flakes fall below its buttons.
  const snowfall = createSnowfall(Math.random, mapBox);
  const distanceBox = h('div', {
    class: 'distance-panel',
    attrs: { 'data-testid': 'distance-panel', hidden: true },
  });
  const legendBox = h('details', { class: 'legend', attrs: { 'data-testid': 'legend' } });
  const startView = (): typeof START_VIEW => (wide() ? START_VIEW : START_VIEW_PHONE);
  const overlay = h('div', { class: 'map-overlay' }, distanceBox, legendBox);
  const mapNote = h('p', { class: 'map-note', attrs: { 'data-testid': 'map-note', hidden: true } });
  let havePictures = true;
  const handle = h('button', {
    class: 'sheet-handle',
    attrs: { type: 'button', 'data-testid': 'sheet-handle', 'aria-controls': 'panel-body' },
  });
  const banner = h('div', { class: 'banner', attrs: { 'data-testid': 'banner', hidden: true } });
  const body = h('div', { class: 'panel-body', attrs: { id: 'panel-body' } });
  const compareBar = h('div', { class: 'compare-bar', attrs: { hidden: true } });
  const sourceNotice = createSourceNotice({
    retry: () => void refresh('notice.tooEarly'),
    details: () => openSources(),
  });
  const panel = h(
    'section',
    { class: 'panel', attrs: { 'data-testid': 'panel', 'aria-labelledby': 'list-title' } },
    handle,
    banner,
    body,
    compareBar,
  );
  const live = h('div', {
    class: 'toast',
    attrs: { role: 'status', 'aria-live': 'polite', 'data-testid': 'live-region' },
  });
  const skipLink = (href: string, target: () => HTMLElement | null): HTMLElement =>
    h('a', {
      class: 'skip',
      attrs: { href },
      on: {
        click: (event) => {
          event.preventDefault();
          target()?.focus();
        },
      },
    });
  const skip = skipLink('#panel-body', () => body.querySelector('h2'));
  const skipToMap = skipLink('#map', () => {
    // A screen reader activates the link without a key.
    if (!wide() && sheet.state === 'full') sheet.set('half');
    return mapBox;
  });
  // A row of its own above the map: the list at the lower edge of a phone stays where it is.
  const offer =
    offered &&
    renderLanguageOffer(offered, {
      accept: (lang) => toolbarActions.language(lang),
      close: () => {
        settings.languageOffer = false;
        save({ languageOffer: false });
        endOffer();
      },
    });
  const main = h('main', {}, panel, mapBox, overlay);
  root.replaceChildren(
    skip,
    skipToMap,
    header,
    ...(offer ? [offer] : []),
    main,
    live,
    sourceNotice.spoken,
  );

  let toastTimer = 0;
  /** The line for messages in the open window, which covers the toast. */
  const windowStatus = (): HTMLElement | undefined => (filterWindow ?? sourceWindow)?.status;
  const announce = (text: string): void => {
    const status = windowStatus();
    if (status) {
      status.textContent = text;
      return;
    }
    live.textContent = text;
    live.classList.add('is-open');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => live.classList.remove('is-open'), 5000);
  };

  const originPoint = (): LatLon =>
    origin === 'me' && position ? position : origin === 'trudering' ? TRUDERING : MUNICH;
  const originName = (): string => tr.t(`origin.${origin}`);
  /** The places of the list. The open one stays on the map, also when the list leaves it out. */
  const visibleTrips = (): Trip[] => {
    const listed = new Set(chooseTrips(trips, settings, words).trips);
    return trips.filter((trip) => listed.has(trip) || trip.destination.id === selectedId);
  };
  const findTrip = (id: string | null): Trip | undefined =>
    trips.find((trip) => trip.destination.id === id);

  const map = new MapView(mapBox, url.view ?? startView(), {
    onDestination: (id) => {
      const trip = findTrip(id);
      if (measuring && trip) setTarget(trip.destination.location, trip.destination.name);
      else select(id);
    },
    onStation: (station: Station) => {
      if (measuring) setTarget(station.location, station.name);
      else select(null, station.id);
    },
    onPoint: (point) => {
      if (measuring) setTarget(point, null);
      else tapLayer(point);
    },
    onEnter: (point) => {
      if (measuring) setTarget(point, null);
      else tapLayer(point, true);
    },
    onMove: (view) => {
      if (zoomedTo && freeing) zoomedTo = view;
      // Somebody moved the map away from the place: this view stays.
      else if (zoomedTo && !openView && !isNear(view, zoomedTo)) {
        viewBefore = null;
        zoomedTo = null;
      }
      writeUrl();
      wantWeather();
    },
    onPictures: (work) => {
      havePictures = work;
      renderNotice();
    },
  });
  const sheet = new Sheet(panel, handle, () => map.resize());
  const search = createSearch({
    type: (now) => {
      setWords(searchWords(search.text()));
      if (now) drawSearch();
      else searchTimer = window.setTimeout(drawSearch, SEARCH_PAUSE_MS);
    },
    focus: () => {
      // The keyboard of a phone covers the lower half, where the small list is.
      if (!wide()) sheet.set('full');
    },
  });
  const snowMap = createSnowMap(map, { toggle: (on) => showLayer('snow', on), announce });
  const snowHistory = createSnowHistory();
  /** True while the list is small only for the window of a point. */
  let madeRoom = false;
  const weatherMap = createWeatherMap(map, {
    now: () => deps.now(),
    toggle: (on) => showLayer('weather', on),
    view: (weatherView) => {
      settings.weatherView = weatherView;
      save({ weatherView });
      renderLayers();
    },
    announce,
    room: (needed) => {
      if (needed && !wide() && sheet.state === 'half') {
        madeRoom = true;
        sheet.set('peek');
      } else if (!needed && madeRoom) {
        madeRoom = false;
        if (sheet.state === 'peek') sheet.set('half');
      }
    },
  });
  // Somebody has chosen a size now, so closing the window or the layer must not change it.
  for (const type of ['click', 'pointerup']) {
    handle.addEventListener(type, () => {
      madeRoom = false;
      sheetBefore = null;
    });
  }
  legendBox.before(snowMap.button, weatherMap.button);
  overlay.append(snowMap.key, weatherMap.key, mapNote);
  // Who walks with the keyboard must see where the focus is. A finger has seen its target.
  for (const box of [mapBox, overlay]) {
    box.addEventListener('focusin', ({ target }) => {
      if (!isByKeyboard()) return;
      if (!wide() && sheet.state === 'full') sheet.set('half');
      map.keepMarkers();
      freeing = true;
      map.free(target as Element, [...overlay.children]);
      freeing = false;
    });
  }

  /** At most one of the two is on, and only that one answers. */
  function tapLayer(point: LatLon, byKeyboard = false): void {
    snowMap.tap(point, byKeyboard);
    weatherMap.tap(point, byKeyboard);
  }

  function isNear(a: LatLon, b: LatLon): boolean {
    return Math.abs(a.lat - b.lat) < SAME_VIEW_DEG && Math.abs(a.lon - b.lon) < SAME_VIEW_DEG;
  }

  /** The view that may leave the page. */
  function viewToTell(): MapViewState {
    return openView ?? map.view();
  }

  /**
   * Shows another part of the map. "byPosition": the own position has shaped it. Such a view and
   * every one that somebody reaches from it by moving the map stay out of the address, because the
   * centre and the open place together give the position away (REQ-013).
   */
  function moveMap(move: () => void, byPosition = false): void {
    if (byPosition && !openView) {
      openView = map.view();
      // Whether the map stays near the place would tell something too.
      viewBefore = null;
      zoomedTo = null;
      map.setExact(true);
    }
    move();
    if (byPosition || !openView) return;
    openView = null;
    map.setExact(false);
    writeUrl();
  }

  /** Takes the offer of another language away. The map gets its room. */
  function endOffer(): void {
    if (!offer?.isConnected) return;
    const hadFocus = offer.contains(document.activeElement);
    offer.remove();
    if (hadFocus) restoreFocus(header, 'lang-switch');
    map.resize();
  }

  /** Zooms to a place and remembers the view before. */
  function zoomTo(point: LatLon): void {
    const before = viewToTell();
    viewBefore ??= before;
    zoomedTo = point;
    moveMap(() => map.focus(point, Math.max(before.zoom, PLACE_ZOOM)));
  }

  function address(): string {
    return `#${encodeUrl(settings, viewToTell(), selectedId)}`;
  }

  function entry(opened: boolean): Entry {
    return { opened, station: stationId, view: viewBefore, link, shared };
  }

  /** Changes the address of the current entry. It never adds an entry and never fires popstate. */
  function writeUrl(): void {
    history.replaceState(entry(entryOf(history.state)?.opened ?? false), '', address());
  }

  /**
   * Shows what the address names. A foreign address also brings its own filters and map view, and
   * so does an entry from before or after such an address.
   */
  function followAddress(own: Entry | null): void {
    // The start point of another link is not the choice of this visitor.
    const chosen = loadSettings();
    const next = decodeUrl(location.hash, { ...settings, origin: chosen.origin });
    if (own === null && languageOfAddress() !== null) endOffer();
    if (own?.link !== link) {
      link = own?.link ?? link + 1;
      shared = own?.shared ?? true;
      Object.assign(settings, next.settings, {
        lang: settings.lang,
        onlyFavourites: !shared && chosen.onlyFavourites,
      });
      layerNeedsRoom = false;
      if (origin !== 'me') origin = settings.origin;
      search.empty();
      setWords([]);
      viewBefore = own?.view ?? null;
      zoomedTo = null;
      // The card that was open before the link has nothing to do with this place.
      returnFocus = '';
      returnMarker = null;
      recompute();
      renderAll();
      void setLanguage((own && picked) ?? next.settings.lang, writeUrl);
      const { view } = next;
      if (view) moveMap(() => map.home(view));
    }
    if (own?.station) display(null, own.station);
    else if (next.place === null) showList();
    else {
      display(next.place, null);
      const trip = findTrip(next.place);
      if (trip && own) zoomTo(trip.destination.location);
    }
    writeUrl();
  }
  const closeWindows = (): void => {
    for (const dialog of document.querySelectorAll<HTMLDialogElement>('dialog[open]'))
      dialog.close();
  };
  /** The back and forward buttons of the browser. */
  const onPopState = (event: PopStateEvent): void => {
    closeWindows();
    followAddress(entryOf(event.state));
  };
  /** A shared link that somebody pasted into this page. Not every browser sends popstate for it. */
  const onHashChange = (): void => {
    if (entryOf(history.state) === null) followAddress(null);
  };
  /** Paper has no scrolling, so it gets every card. */
  let shownBefore = paging.shown;
  const onPrint = (): void => {
    shownBefore = paging.shown;
    paging.shown = Infinity;
    renderPanel();
  };
  const onPrinted = (): void => {
    paging.shown = shownBefore;
    renderPanel();
  };
  window.addEventListener('beforeprint', onPrint);
  window.addEventListener('afterprint', onPrinted);
  window.addEventListener('popstate', onPopState);
  window.addEventListener('hashchange', onHashChange);

  /**
   * Shows a language. German and English are there at once. The page keeps its language while
   * another one loads, and also when that fails. False = it did not load.
   */
  async function setLanguage(lang: UiLang, done: () => void): Promise<boolean> {
    wanted = lang;
    if (!isLoaded(lang)) {
      try {
        await loadLanguage(lang);
      } catch (error) {
        report(error, 'language');
        if (wanted === lang) announce(tr.t('lang.failed', { name: LANGUAGES[lang] }));
        return false;
      }
      if (wanted !== lang) return true;
    }
    settings.lang = lang;
    // An open window would keep the words of the old language.
    if (lang !== tr.lang) closeWindows();
    tr = createTranslator(lang);
    done();
    renderAll();
    return true;
  }

  /** The language of the address, or the stored one when that does not load. */
  async function startLanguage(lang: UiLang): Promise<void> {
    const stored = loadSettings().lang;
    if (await setLanguage(lang, () => undefined)) return;
    if (wanted === lang && stored !== lang) await setLanguage(stored, () => undefined);
  }

  /** Stores the change that the visitor made. The caller has changed "settings" already. */
  function save(change: SettingsChange): void {
    settingsStore.save(change);
    writeUrl();
  }

  /** On a phone the list gets small, so that the map is in view. */
  function makeRoom(): void {
    if (wide() || sheet.state === 'peek') return;
    sheetBefore = sheet.state;
    sheet.set('peek');
  }

  /** The list gets its size back when neither the distance tool nor a layer needs the map. */
  function giveRoomBack(): void {
    if (measuring || layerNeedsRoom) return;
    if (sheetBefore && sheet.state === 'peek') sheet.set(sheetBefore);
    sheetBefore = null;
  }

  /** The two coloured layers would hide each other, so switching one on switches the other off. */
  function showLayer(layer: 'snow' | 'weather', on: boolean): void {
    // They first give back the room that they took.
    snowMap.closePopup();
    weatherMap.closePopup();
    layerNeedsRoom = on;
    if (on) makeRoom();
    const change = on ? { snow: false, weather: false, [layer]: true } : { [layer]: false };
    settings.layers = { ...settings.layers, ...change };
    save({ layers: change });
    for (const name of ['snow', 'weather'] as const) {
      const inLegend = legendBox.querySelector<HTMLInputElement>(`[data-testid="layer-${name}"]`);
      if (inLegend) inLegend.checked = settings.layers[name];
    }
    // Further out there is no value, so the first look would show nothing. A link or the saved
    // setting does not come through here: they leave the map where it is.
    if (layer === 'snow' && on && map.view().zoom < MIN_SNOW_ZOOM)
      map.focus(map.view(), MIN_SNOW_ZOOM);
    renderLayers();
    if (!on) giveRoomBack();
  }

  /** Each search starts with the first cards. Without one the list is as long as before. */
  function setWords(next: string[]): void {
    window.clearTimeout(searchTimer);
    if (words.length === 0) shownInAll = paging.shown;
    words = next;
    paging.shown = words.length > 0 ? CARDS_PER_STEP : shownInAll;
  }

  function drawSearch(): void {
    if (isPressed()) {
      searchTimer = window.setTimeout(drawSearch, 100);
      return;
    }
    renderPanel();
    renderMap();
    // Somebody may have opened a place since the last letter.
    if (words.length === 0 || !search.box.isConnected) return;
    search.say(searchResult());
  }

  const typed = (): Search => ({ text: search.text(), words });

  function searchResult(): string {
    const { trips: found, hidden } = chooseTrips(trips, settings, words);
    return [
      tr.t('search.found', { count: found.length }),
      hidden > 0 && tr.t('list.hidden', { count: hidden }),
    ]
      .filter(Boolean)
      .join(' · ');
  }

  /** Without any place the filters are not the reason, so there is no number. */
  function doneText(): string {
    if (trips.length === 0) return tr.t('filters.done');
    const count = chooseTrips(trips, settings, words).trips.length;
    return count === 0 ? tr.t('filters.show.none') : tr.t('filters.show', { count });
  }

  /**
   * Draws the list around the search field. Taken out of the page, even for a moment, the field
   * would lose the cursor and what an input method has begun.
   */
  function drawAroundSearch(parts: HTMLElement[]): void {
    const { box } = search;
    const active = document.activeElement;
    const lost = active instanceof HTMLElement && body.contains(active) && !box.contains(active);
    const follow = lost && mustFollow(active);
    const scroll = body.scrollTop;
    for (const old of body.querySelectorAll('.view > :not(.search, .source-notice)')) old.remove();
    box.before(...parts.slice(0, 1));
    box.after(...parts.slice(1));
    body.scrollTop = scroll;
    if (lost) restoreFocus(body, active.dataset['focus'], follow);
  }

  function setTarget(point: LatLon, name: string | null): void {
    target = { point, name };
    renderDistance();
  }

  /** The boxes lie above the points on a phone and to the right of them on a wide screen. */
  function fit(points: LatLon[], byPosition: boolean): void {
    // "120 km" can need one line more than "9 km", and that must not shape a view for the address.
    const distance =
      measuring && origin === 'me'
        ? distanceBox.querySelector<HTMLElement>('.distance-value strong')
        : null;
    if (distance) distance.hidden = true;
    const { width, height } = overlay.getBoundingClientRect();
    if (distance) distance.hidden = false;
    const top = distance ? height + DISTANCE_PX : height;
    const covered = wide() ? { top: 0, right: width + 70 } : { top, right: 0 };
    moveMap(() => map.fit(points, covered), byPosition);
  }

  function setMeasuring(on: boolean): void {
    // They first give back the room that they took.
    snowMap.closePopup();
    weatherMap.closePopup();
    if (on) makeRoom();
    const inBox = distanceBox.contains(document.activeElement);
    measuring = on;
    if (!on) {
      target = null;
      giveRoomBack();
    }
    renderHeader();
    renderDistance();
    if (!on && inBox) header.querySelector<HTMLElement>('[data-focus="distance-tool"]')?.focus();
  }

  /** Leaves the panel in a state where the new content is visible, and moves the focus to it. */
  function showPanel(): void {
    if (sheet.state === 'peek') sheet.set('half');
    body.scrollTop = 0;
    body.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
    // Here the page scrolls, and the panel lies below the map.
    if (isVeryLow()) panel.scrollIntoView();
  }

  /** The same for the map, when a button of the list changes something there. */
  function showMap(block: 'start' | 'center'): void {
    if (isVeryLow()) mapBox.scrollIntoView({ block });
  }

  /** The map can be higher than the window, so the marker with the focus may still be outside. */
  function showMarker(): void {
    const marker = document.activeElement;
    // The marker may be gone. Then the title of the list has the focus.
    if (!isVeryLow() || !marker?.matches('.leaflet-marker-icon')) return;
    showMap('center');
    const { top, bottom } = marker.getBoundingClientRect();
    const isOutside = top < 0 || bottom > window.innerHeight;
    // scrollIntoView would also move the inside of the map.
    if (isOutside) window.scrollBy(0, (top + bottom - window.innerHeight) / 2);
  }

  /** Asks for the weather of mapped runs: the open one, and all on the map when it shows only a few. */
  function wantWeather(): void {
    if (!client) return;
    const wanted = registry.filter(
      ({ id, category, location: place }) =>
        category === 'mapped' && !requested.has(id) && (id === selectedId || map.shows(place)),
    );
    const few = wanted.length <= MAX_WEATHER_ON_MAP;
    const places = wanted.filter(({ id }) => few || id === selectedId);
    if (places.length === 0) return;
    for (const { id } of places) requested.add(id);
    client.requestWeather(places.map(({ id, location: place }) => ({ id, location: place })));
  }

  const openStation = (): Station | undefined =>
    snapshot.stations.find(({ id }) => id === stationId);
  const isOpen = (): boolean => (findTrip(selectedId) ?? openStation()) !== undefined;

  /** After a reload a station may load late, or never. Who uses the list by then wants the list. */
  function forgetLateStation(): void {
    if (stationId === null || isOpen()) return;
    stationId = null;
    writeUrl();
  }
  for (const type of ['pointerdown', 'keydown', 'input'])
    body.addEventListener(type, forgetLateStation);

  function display(id: string | null, station: string | null): void {
    selectedId = id;
    wantWeather();
    stationId = station;
    renderPanel();
    renderMap();
    showPanel();
  }

  /** Opens a place or a station. From the list it adds an entry, so "back" shows the list again. */
  function select(id: string | null, station: string | null = null, focus?: string): void {
    const fromList = !isOpen();
    if (fromList) {
      returnFocus = focus ?? `card-${id ?? ''}`;
      // A card behind the drawn ones stays there: drawing the list up to it is slow.
      if (!body.querySelector(`[data-focus="${CSS.escape(returnFocus)}"]`)) returnFocus = '';
      returnMarker = null;
      if (returnFocus === '' && isByKeyboard())
        returnMarker = station === null ? ['destination', String(id)] : ['station', station];
      // A place or a station that is not loaded yet gives way to this one.
      selectedId = null;
      stationId = null;
      writeUrl();
    }
    display(id, station);
    if (fromList) history.pushState(entry(true), '', address());
    else writeUrl();
  }

  function showList(): void {
    if (!isOpen()) {
      selectedId = null;
      stationId = null;
      return;
    }
    paging.keep = returnFocus;
    display(null, null);
    body.querySelector<HTMLElement>(`[data-focus="${CSS.escape(returnFocus)}"]`)?.focus();
    const view = viewBefore;
    viewBefore = null;
    zoomedTo = null;
    if (view) moveMap(() => map.home(view));
    if (returnMarker) {
      map.focusMarker(...returnMarker);
      showMarker();
    }
    returnMarker = null;
  }

  /** The button "back to the list". The browser goes back only when the list is really there. */
  function closePlace(): void {
    if (entryOf(history.state)?.opened) {
      history.back();
      return;
    }
    showList();
    writeUrl();
  }

  /** The list must not jump under the finger when the notice above it comes or goes. */
  function renderNotice(): void {
    const { scrollTop, scrollHeight } = body;
    sourceNotice.update({
      tr,
      snapshot,
      now: deps.now(),
      forecasts: trips
        .filter(({ destination: { id } }) => requested.has(id))
        .map(({ weather }) => weather?.fetchedAt ?? null),
      canSpeak: document.querySelector('dialog[open]') === null,
    });
    if (scrollTop > 0) body.scrollTop = scrollTop + body.scrollHeight - scrollHeight;
    mapNote.textContent = tr.t('map.noPictures');
    // Offline has one message for everything.
    mapNote.hidden = havePictures || !snapshot.online;
  }

  function flip(list: string[], id: string): string[] {
    return list.includes(id) ? list.filter((entry) => entry !== id) : [...list, id];
  }

  function favourite(id: string): void {
    settings.favourites = flip(settings.favourites, id);
    settingsStore.star(id, settings.favourites.includes(id));
    renderPanel();
    renderMap();
  }

  function compare(id: string): void {
    const next = flip(compared, id);
    if (next.length > MAX_COMPARE) {
      announce(tr.t('compare.full'));
      return;
    }
    compared = next;
    renderPanel();
    renderCompareBar();
  }

  function recompute(): void {
    try {
      trips = deps.sortTrips(
        deps.buildTrips(registry, snapshot, {
          origin: originPoint(),
          family: settings.family,
          filters: settings.filters,
          now: deps.now(),
        }),
        settings.sort,
        deps.now(),
      );
      broken = false;
    } catch (error) {
      report(error, 'list');
      // Keep the last good list and say that something is wrong.
      broken = true;
    }
  }

  /** After a change of filters, family, order or origin. */
  function changed(change: SettingsChange): void {
    save(change);
    recompute();
    renderHeader();
    renderPanel();
    renderMap();
  }

  function changeFilters(change: Partial<Settings['filters']>): void {
    settings.filters = { ...settings.filters, ...change };
    changed({ filters: change });
  }

  function openFilters(): void {
    filterWindow = openFilterWindow(
      { tr, settings, origin, done: doneText() },
      {
        filters: changeFilters,
        family: (family) => {
          settings.family = family;
          changed({ family });
        },
        origin: chooseOrigin,
        reset: () => {
          settings.filters = structuredClone(DEFAULT_FILTERS);
          settings.family = structuredClone(DEFAULT_FAMILY);
          changed({ filters: settings.filters, family: settings.family });
        },
        closed: () => {
          filterWindow = null;
          renderNotice();
        },
      },
    );
  }

  /** The start point stands in the filters, beside the distance. */
  function openStartPoint(): void {
    openFilters();
    document.querySelector<HTMLElement>('[data-focus="filter-origin"]')?.focus();
  }

  function openSources(): void {
    sourceWindow = openSourceWindow(tr, snapshot, {
      clearCache: () => void clearCache(),
      refresh: () => void refresh(),
      closed: () => {
        sourceWindow = null;
        renderNotice();
      },
    });
  }

  function announceRefresh(): void {
    awaitingRefresh = false;
    const ok = snapshot.sources.filter((source) => source.status === 'ok').length;
    announce(
      tr.t('refresh.done', {
        ok,
        total: snapshot.sources.length,
        stations: tr.number(snapshot.stations.length),
        count: snapshot.stations.length,
      }),
    );
  }

  async function refresh(tooEarly: TextKey = 'refresh.cooldown'): Promise<void> {
    if (!client) return;
    announce(tr.t('refresh.started'));
    map.reloadPictures();
    try {
      const started = await client.refresh();
      if (!started) announce(tr.t(tooEarly));
      else if (snapshot.loading) awaitingRefresh = true;
      else announceRefresh();
    } catch {
      announce(tr.t('refresh.failed'));
    }
  }

  async function clearCache(): Promise<void> {
    weatherMap.forget();
    snowHistory.forget();
    try {
      await client?.clearCache();
      announce(tr.t('sources.cleared'));
    } catch {
      announce(tr.t('sources.clearFailed'));
    }
  }

  async function share(): Promise<void> {
    writeUrl();
    try {
      await navigator.clipboard.writeText(location.href);
      announce(tr.t('share.done'));
    } catch {
      announce(tr.t('share.failed'));
    }
  }

  function chooseOrigin(choice: OriginChoice): void {
    originChoice += 1;
    const asked = originChoice;
    // The line in a window does not fade like the toast.
    const clear = (): void => windowStatus()?.replaceChildren();
    clear();
    if (choice !== 'me') {
      origin = choice;
      settings.origin = choice;
      changed({ origin: choice });
      renderDistance();
      return;
    }
    const denied = (): void => {
      if (asked !== originChoice) return;
      announce(tr.t('distance.denied', { origin: originName() }));
      renderDistance();
    };
    if (!('geolocation' in navigator)) {
      denied();
      return;
    }
    announce(tr.t('distance.locating'));
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (asked !== originChoice) return;
        position = { lat: coords.latitude, lon: coords.longitude };
        origin = 'me';
        clear();
        // The position is never stored and never part of the address.
        changed({});
        renderDistance();
      },
      denied,
      { timeout: 15_000, maximumAge: 60_000 },
    );
  }

  function renderDistance(): void {
    filterWindow?.showOrigin(origin);
    distanceBox.hidden = !measuring;
    mapBox.classList.toggle('is-measuring', measuring);
    if (!measuring) {
      map.measure(null);
      return;
    }
    const from = originPoint();
    const km = target && kmText(tr, deps.distanceKm(from, target.point));
    if (target && km)
      map.measure({ from, to: target.point, label: tr.t('distance.result', { km }) });
    renderDistancePanel(
      distanceBox,
      tr,
      { origin, km, targetName: target?.name ?? null },
      { close: () => setMeasuring(false), origin: chooseOrigin },
    );
  }

  const toolbarActions: ToolbarActions = {
    help: () =>
      openDialog(
        tr,
        { title: tr.t('help.title'), testid: 'help-dialog', onClose: renderNotice },
        renderHelp(tr),
      ),
    language: (lang) => {
      void setLanguage(lang, () => {
        picked = lang;
        save({ lang });
        endOffer();
      });
    },
    refresh: () => void refresh(),
    theme: (next) => {
      settings.theme = next;
      theme.set(next);
      save({ theme: next });
      renderHeader();
    },
    fit: () => {
      const points = visibleTrips().map((trip) => trip.destination.location);
      // The filter for the distance chooses the places around the start point.
      const byPosition = origin === 'me' && settings.filters.maxDistanceKm !== null;
      if (points.length > 0) fit(points, byPosition);
      else announce(whyEmpty({ tr, settings, trips, loading: snapshot.loading, search: typed() }));
    },
    home: () => moveMap(() => map.home(startView())),
    share: () => void share(),
    about: () =>
      openDialog(
        tr,
        {
          title: tr.t('about.title'),
          testid: 'about-dialog',
          shape: 'wide',
          onClose: renderNotice,
        },
        renderAbout(tr, snapshot.sources),
      ),
    filters: openFilters,
    sources: openSources,
    measure: () => setMeasuring(!measuring),
    snowfall: () => {
      settings.snowfall = !snowing();
      snowfall.set(settings.snowfall);
      save({ snowfall: settings.snowfall });
      renderHeader();
    },
  };

  function renderHeader(): void {
    const { filters, theme: chosen } = settings;
    renderToolbar(
      header,
      {
        tr,
        snapshot,
        filters,
        theme: chosen,
        snowing: snowing(),
        measuring,
        updated: updatedText(),
        failed: sourceNotice.count(),
      },
      toolbarActions,
    );
  }

  function drawLegend(): void {
    renderLegend(
      legendBox,
      { tr, layers: settings.layers, snow: snowMap.legend, weather: weatherMap.legend },
      (layer, on) => {
        if (layer === 'snow' || layer === 'weather') {
          showLayer(layer, on);
          return;
        }
        settings.layers = { ...settings.layers, [layer]: on };
        save({ layers: { [layer]: on } });
        renderMap();
      },
    );
  }

  function renderCompareBar(): void {
    const ready = compared.length > 1;
    replaceContent(
      compareBar,
      h(
        'button',
        {
          class: ready ? 'button primary' : 'button',
          attrs: {
            type: 'button',
            // Not "disabled": the Tab key still finds the words that say what is missing.
            'aria-disabled': ready ? null : 'true',
            'data-testid': 'compare-open',
            'data-focus': 'compare-open',
          },
          on: {
            click: () => {
              if (!ready) return;
              openCompareWindow(
                tr,
                trips.filter((trip) => compared.includes(trip.destination.id)),
                deps.now(),
                renderNotice,
              );
            },
          },
        },
        icon('compare', 16),
        tr.t('compare.open', { count: compared.length }),
      ),
      h(
        'button',
        {
          class: 'chip',
          attrs: { type: 'button', 'data-testid': 'compare-clear' },
          on: {
            click: () => {
              compared = [];
              renderPanel();
              renderCompareBar();
            },
          },
        },
        tr.t('compare.clear'),
      ),
    );
    // Afterwards: a hidden button is nowhere, and the page asks whether the focus was in view.
    compareBar.hidden = compared.length === 0;
  }

  function renderBanner(): void {
    const message = problem ?? (broken ? 'app.dataError' : snapshot.online ? null : 'app.offline');
    banner.hidden = message === null;
    banner.textContent = message === null ? '' : tr.t(message);
  }

  const updatedText = (): string =>
    snapshot.lastSuccessAt
      ? tr.t('progress.updated', { time: tr.dateTime(snapshot.lastSuccessAt) })
      : tr.t('progress.never');

  function show(view: string, parts: Child[]): void {
    // The notice stands in the list. A place that somebody prints needs its words too.
    const paper = view !== 'list' && sourceNotice.paper();
    replaceContent(
      body,
      h('div', { class: 'view', attrs: { 'data-testid': view } }, ...parts, paper),
    );
  }

  function listParts(): HTMLElement[] {
    return renderList(
      {
        tr,
        settings,
        trips,
        originName: originName(),
        selectedId,
        loading: snapshot.loading,
        firstLoad: firstLoad && problem === null,
        now: deps.now(),
        paging,
        search: typed(),
        updated: updatedText(),
      },
      {
        select: (id, focus) => {
          select(id, null, focus);
          const chosen = findTrip(id);
          if (chosen) zoomTo(chosen.destination.location);
        },
        favourite,
        openFilters,
        startPoint: openStartPoint,
        filters: changeFilters,
        sort: (key) => {
          settings.sort = key as SortKey;
          changed({ sort: settings.sort });
        },
        onlyFavourites: (on) => {
          settings.onlyFavourites = on;
          shared = false;
          save({ onlyFavourites: on });
          renderPanel();
          renderMap();
        },
      },
    );
  }

  function renderPanel(): void {
    const trip = findTrip(selectedId);
    const station = openStation();
    renderBanner();
    filterWindow?.showDone(doneText());
    // The row of quick filters must not jump back when the list is drawn again.
    const quickScroll = body.querySelector('.quick')?.scrollLeft ?? 0;
    paging.keep ??= body.querySelector<HTMLElement>(':focus')?.dataset['focus'];
    if (trip) {
      show(
        'detail',
        renderDetail(
          {
            tr,
            settings,
            trip,
            originName: originName(),
            comparing: compared.includes(trip.destination.id),
            now: deps.now(),
          },
          {
            back: closePlace,
            favourite,
            compare,
            measure: (id) => {
              const measured = findTrip(id);
              setMeasuring(true);
              if (measured) {
                setTarget(measured.destination.location, measured.destination.name);
                fit([originPoint(), measured.destination.location], origin === 'me');
              }
              showMap('start');
            },
            showOnMap: (id) => {
              const shown = findTrip(id);
              if (!shown) return;
              if (sheet.state === 'full') sheet.set('half');
              zoomTo(shown.destination.location);
              showMap('center');
            },
          },
        ),
      );
    } else if (station) {
      show(
        'station-detail',
        renderStation(
          tr,
          station,
          closePlace,
          deps.now(),
          stationForecast(station),
          snowHistory.station(station, tr, deps.now()),
        ),
      );
    } else {
      search.label(tr);
      // An old number would be wrong for this list. Only drawSearch says the new one.
      if (search.said() !== searchResult()) search.say('');
      const parts = listParts();
      if (search.box.isConnected) drawAroundSearch(parts);
      else show('list', [sourceNotice.box, ...parts.slice(0, 1), search.box, ...parts.slice(1)]);
    }
    paging.keep = undefined;
    const quick = body.querySelector('.quick');
    if (quick) quick.scrollLeft = quickScroll;
  }

  const weatherState = (): WeatherMapData => ({
    tr,
    now: deps.now(),
    on: settings.layers.weather,
    view: settings.weatherView,
  });

  function stationForecast({ id, location: place }: Station): HTMLElement {
    return weatherMap.station(id, place, weatherState());
  }

  function renderLayers(): void {
    weatherMap.update(weatherState());
    snowMap.update({
      tr,
      now: deps.now(),
      on: settings.layers.snow,
      stations: snapshot.stations,
      loading: snapshot.loading,
    });
  }

  function renderMap(): void {
    renderLayers();
    map.update({
      tr,
      now: deps.now(),
      // A hidden layer gets no markers: the cluster plugin fails when it redraws one it never drew.
      trips: settings.layers.destinations ? visibleTrips() : [],
      stations: settings.layers.stations ? snapshot.stations : [],
      layers: settings.layers,
      selectedId,
      selectedStationId: stationId,
      favourites: settings.favourites,
      origin: { ...originPoint(), name: originName() },
    });
  }

  function renderAll(): void {
    document.documentElement.lang = tr.lang;
    document.title = `${tr.t('app.title')} – ${tr.t('app.tagline')}`;
    skip.textContent = tr.t('app.skip');
    skipToMap.textContent = tr.t('app.skipMap');
    mapBox.setAttribute('aria-label', tr.t('app.mapLabel'));
    handle.replaceChildren(h('span', {}), hiddenText(tr.t('list.toggle')));
    renderNotice();
    renderHeader();
    drawLegend();
    renderDistance();
    renderCompareBar();
    renderPanel();
    renderMap();
  }

  function onSnapshot(next: Snapshot): void {
    const { failure } = next.worker;
    if (failure && failure !== snapshot.worker.failure) report(failure.message, 'worker');
    if (next.online && !snapshot.online) map.reloadPictures();
    snapshot = next;
    firstLoad &&=
      next.loading && Object.keys(next.weather).length + next.liveDestinations.length === 0;
    recompute();
    // A live place can disappear. While the sources load, it may only be late.
    if (!next.loading && !compared.every((id) => findTrip(id))) {
      compared = compared.filter((id) => findTrip(id));
      renderCompareBar();
    }
    // Live destinations arrive after the start and need their own weather.
    const fresh = next.liveDestinations.filter(({ id }) => !requested.has(id));
    if (fresh.length > 0) {
      for (const { id } of fresh) requested.add(id);
      client?.requestWeather(fresh.map(({ id, location: place }) => ({ id, location: place })));
    }
    renderNotice();
    renderHeader();
    renderPanel();
    renderMap();
    sourceWindow?.show(snapshot);
    if (awaitingRefresh && !next.loading) announceRefresh();
  }

  /** An error that no other code expected. It can break any part, so only the banner is drawn. */
  function onUnexpected(error: unknown): void {
    report(error, 'page');
    problem ??= 'app.unexpected';
    renderBanner();
    sourceWindow?.show(snapshot);
  }
  const onError = ({ error }: ErrorEvent): void => {
    // Notes of the browser, for example about ResizeObserver, and foreign scripts have no error.
    if (error) onUnexpected(error);
  };
  const onRejection = ({ reason }: PromiseRejectionEvent): void => onUnexpected(reason);
  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onRejection);

  const stopTooltips = installTooltips();
  const stopMenu = installMenu(header);
  const stopLanguageMenu = closeLanguageMenuOutside(header);
  // In the wide layout the menu is part of the bar and must not stay open as a window.
  const wideLayout = window.matchMedia('(min-width: 56.25em)');
  const onLayout = (): void => {
    const menu = header.querySelector<HTMLElement>('.more');
    if (menu && isMenuOpen(menu)) setMenu(menu, false);
  };
  wideLayout.addEventListener('change', onLayout);
  let unsubscribe = (): void => undefined;
  try {
    registry = deps.loadRegistry();
  } catch (error) {
    report(error, 'places');
    problem = 'app.registryError';
  }
  // The known places are there at once, also when no source ever answers.
  recompute();
  renderAll();
  // "Back" from a pasted link needs the filters of this entry in its address.
  writeUrl();
  snowfall.set(snowing());

  // Several sources often answer together: draw once for all of them.
  let timer = 0;
  let latest: Snapshot = EMPTY;
  const draw = (): void => {
    if (isPressed()) {
      timer = window.setTimeout(draw, 100);
      return;
    }
    timer = 0;
    onSnapshot(latest);
  };
  const dayOfList = (): string => {
    const { day, start } = dayWindow(deps.now());
    return `${day} ${start}`;
  };
  let drawnDay = dayOfList();
  /** At 16:00 and at midnight the list speaks of another day. New data may come much later. */
  const followDay = (): void => {
    const day = dayOfList();
    // A pressed button waits for the next look at the clock.
    if (day === drawnDay || isPressed()) return;
    drawnDay = day;
    const cards = body.scrollTop > 0 ? body.querySelectorAll<HTMLElement>('.card') : [];
    const read = [...cards].find(isSeen);
    const top = read?.getBoundingClientRect().top ?? 0;
    onSnapshot(latest);
    // A line more above the cards, or another order, must not move the card that somebody reads.
    const again =
      read && body.querySelector(`.card[data-id="${CSS.escape(read.dataset['id'] as string)}"]`);
    if (again) body.scrollTop += again.getBoundingClientRect().top - top;
  };
  const dayTimer = window.setInterval(followDay, DAY_CHECK_MS);
  try {
    client = deps.createClient();
    unsubscribe = client.subscribe((next) => {
      latest = next;
      if (timer === 0) timer = window.setTimeout(draw, 40);
    });
    // The weather service limits the places per minute. Runs that nobody checked wait until somebody looks.
    const first = registry.filter(({ category }) => category !== 'mapped');
    for (const { id } of first) requested.add(id);
    client.start(first.map(({ id, location: place }) => ({ id, location: place })));
    wantWeather();
  } catch (error) {
    report(error, 'data');
    problem = 'app.dataError';
    renderPanel();
  }

  return {
    map,
    dispose() {
      window.clearTimeout(timer);
      window.clearInterval(dayTimer);
      window.clearTimeout(toastTimer);
      window.clearTimeout(revealTimer);
      wanted = null;
      stopLanguageMenu();
      stopMenu();
      wideLayout.removeEventListener('change', onLayout);
      stopInput();
      stopTooltips();
      window.clearTimeout(searchTimer);
      window.removeEventListener('beforeprint', onPrint);
      window.removeEventListener('afterprint', onPrinted);
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('hashchange', onHashChange);
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
      unsubscribe();
      client?.dispose();
      snowfall.dispose();
      theme.dispose();
      snowMap.dispose();
      weatherMap.dispose();
      snowHistory.dispose();
      map.map.remove();
    },
  };
}
