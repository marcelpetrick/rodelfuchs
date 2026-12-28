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
import { DEFAULT_FAMILY, DEFAULT_FILTERS, isExcluded, MUNICH, type TripContext } from '../domain';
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
  mustFollow,
  redraw,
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
import { DEPTH_STEPS, kmText } from './format';
import { countFilters, renderFilters, toggle } from './filters';
import type { IconName } from './icons';
import { renderAbout, renderCompare, renderHelp, renderSources } from './info';
import { isByKeyboard, watchInput } from './input';
import { closeLanguageMenuOutside, isLanguageMenuOpen, renderLanguageMenu } from './language-menu';
import {
  CARDS_PER_STEP,
  chooseTrips,
  createSearch,
  isFound,
  renderList,
  type Paging,
} from './list';
import { installMenu, isMenuOpen, setMenu, toggleMenu } from './menu';
import { lastError, report } from './report';
import {
  choseStations,
  decodeUrl,
  encodeUrl,
  loadSettings,
  START_VIEW,
  START_VIEW_PHONE,
  type Settings,
  type ThemeChoice,
} from './settings';
import { settingsStore, type SettingsChange } from './settings-store';
import { createSnowMap } from './snow-map';
import { createWeatherMap, type WeatherMapData } from './weather-map';

export interface AppDeps {
  createClient(): DataClient;
  loadRegistry(): Destination[];
  buildTrips(registry: Destination[], snapshot: Snapshot, context: TripContext): Trip[];
  sortTrips(trips: Trip[], key: SortKey, now: Date): Trip[];
  distanceKm(a: LatLon, b: LatLon): number;
  now(): Date;
}

type OriginChoice = 'munich' | 'trudering' | 'me';

const TRUDERING: LatLon = { lat: 48.126, lon: 11.6634 };
const MAX_COMPARE = 4;
/** More mapped runs than this on the map: the visitor looks at the region, not at the runs. */
const MAX_WEATHER_ON_MAP = 25;
/** So long the page waits for the stored language before it shows German. */
const LANGUAGE_WAIT_MS = 1000;
/** Who types a word makes shorter pauses than this. */
const SEARCH_PAUSE_MS = 200;
const THEMES: Record<ThemeChoice, { next: ThemeChoice; icon: IconName }> = {
  system: { next: 'light', icon: 'auto' },
  light: { next: 'dark', icon: 'sun' },
  dark: { next: 'system', icon: 'moon' },
};

/** What the page keeps with each entry of the browser history. */
interface Entry {
  /** True when the page added this entry for an open place, so "back" leads to the list. */
  opened: boolean;
  /** The open station. The address does not name it. */
  station: string | null;
  /** The map before the page zoomed to the place, so that "back" finds it also after a reload. */
  view: MapViewState | null;
  /** Counts the pasted links. Entries of another link have filters of their own. */
  link: number;
}

/** null = the entry is not from this page, for example a shared link that somebody pasted. */
function entryOf(state: unknown): Entry | null {
  if (typeof state !== 'object' || state === null || !('opened' in state)) return null;
  const { opened, station = null, view = null, link = 0 } = state as Partial<Entry>;
  return { opened: opened === true, station, view, link };
}

/** About five pixels at zoom 11: a resize shifts the map a little, a finger shifts it more. */
const SAME_VIEW_DEG = 0.004;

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

export function startApp(root: HTMLElement, deps: AppDeps): App {
  const url = decodeUrl(location.hash, loadSettings());
  const settings: Settings = url.settings;
  const wide = (): boolean => window.matchMedia('(min-width: 56.25em)').matches;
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
  let stationId: string | null = null;
  let problem: TextKey | null = null;
  let broken = false;
  /** True until something answers. A later refresh does not count as the first load. */
  let firstLoad = true;
  let origin: OriginChoice = settings.origin;
  let position: LatLon | null = null;
  /** Counts the choices of the start point. A late position belongs to an older one. */
  let originChoice = 0;
  let measuring = false;
  /** The sheet before the distance tool made room for the map. */
  let sheetBefore: SheetState | null = null;
  /** The control that opened the place gets the focus back. */
  let returnFocus = '';
  /** The marker that a key opened, when the list has no card for it. */
  let returnMarker: Parameters<MapView['focusMarker']> | null = null;
  /** The map before the page zoomed to a place; null = nothing to restore. */
  let viewBefore: MapViewState | null = entryOf(history.state)?.view ?? null;
  let zoomedTo: LatLon | null = viewBefore && url.view;
  /** True while the page itself moves the map to free a marker. */
  let freeing = false;
  let link = entryOf(history.state)?.link ?? 0;
  let target: { point: LatLon; name: string | null } | null = null;
  let compared: string[] = [];
  let awaitingRefresh = false;
  let refreshSources: (() => void) | null = null;
  /** The line for messages in the open window of the sources or filters, which covers the toast. */
  let sourceStatus: HTMLElement | null = null;
  /** The start point in the open filter window. */
  let startBox: HTMLElement | null = null;
  /** The button that closes the open filter window. It says how many places the list shows. */
  let doneButton: HTMLElement | null = null;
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
  const handle = h('button', {
    class: 'sheet-handle',
    attrs: { type: 'button', 'data-testid': 'sheet-handle', 'aria-controls': 'panel-body' },
  });
  const banner = h('div', { class: 'banner', attrs: { 'data-testid': 'banner', hidden: true } });
  const body = h('div', { class: 'panel-body', attrs: { id: 'panel-body' } });
  const compareBar = h('div', { class: 'compare-bar', attrs: { hidden: true } });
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
  root.replaceChildren(skip, skipToMap, header, h('main', {}, panel, mapBox, overlay), live);

  let toastTimer = 0;
  const announce = (text: string): void => {
    if (sourceStatus) {
      sourceStatus.textContent = text;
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
  /** The open place stays on the map, also when a filter or the search rules it out. */
  const visibleTrips = (): Trip[] =>
    trips.filter(
      (trip) => (!isExcluded(trip) && isFound(trip, words)) || trip.destination.id === selectedId,
    );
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
      // Somebody moved the map away from the place: this view stays.
      if (zoomedTo && freeing) zoomedTo = view;
      else if (zoomedTo && !isNear(view, zoomedTo)) {
        viewBefore = null;
        zoomedTo = null;
      }
      writeUrl();
      wantWeather();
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
  /** True while the list is small only for the window of a point. */
  let madeRoom = false;
  const weatherMap = createWeatherMap(map, {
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
  // Somebody has chosen a size now, so closing the window must not change it.
  for (const type of ['click', 'pointerup']) {
    handle.addEventListener(type, () => (madeRoom = false));
  }
  legendBox.before(snowMap.button, weatherMap.button);
  overlay.append(snowMap.key, weatherMap.key);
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

  /** Zooms to a place and remembers the view before. */
  function zoomTo(point: LatLon): void {
    viewBefore ??= map.view();
    zoomedTo = point;
    map.focus(point);
  }

  function address(): string {
    return `#${encodeUrl(settings, map.view(), selectedId)}`;
  }

  function entry(opened: boolean): Entry {
    return { opened, station: stationId, view: viewBefore, link };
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
    const next = decodeUrl(location.hash, settings);
    if (own?.link !== link) {
      link = own?.link ?? link + 1;
      Object.assign(settings, next.settings, { lang: settings.lang });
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
      if (next.view) map.home(next.view);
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

  /** The two coloured layers would hide each other, so switching one on switches the other off. */
  function showLayer(layer: 'snow' | 'weather', on: boolean): void {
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
    for (const old of body.querySelectorAll('.view > :not(.search)')) old.remove();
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
  function fit(points: LatLon[]): void {
    const box = overlay.getBoundingClientRect();
    map.fit(points, wide() ? { top: 0, right: box.width + 70 } : { top: box.height, right: 0 });
  }

  function setMeasuring(on: boolean): void {
    // They first give back the room that they took.
    snowMap.closePopup();
    weatherMap.closePopup();
    // The line needs the map, so the list makes room for it on a phone.
    if (on && !wide()) {
      if (!measuring) sheetBefore = sheet.state;
      sheet.set('peek');
    }
    const inBox = distanceBox.contains(document.activeElement);
    measuring = on;
    if (!on) {
      target = null;
      if (sheetBefore && sheet.state === 'peek') sheet.set(sheetBefore);
      sheetBefore = null;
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

  const isOpen = (): boolean => findTrip(selectedId) !== undefined || stationId !== null;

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
      // A place of a shared link that is not loaded yet gives way to this one.
      selectedId = null;
      writeUrl();
    }
    display(id, station);
    if (fromList) history.pushState(entry(true), '', address());
    else writeUrl();
  }

  function showList(): void {
    if (!isOpen()) {
      selectedId = null;
      return;
    }
    paging.keep = returnFocus;
    display(null, null);
    body.querySelector<HTMLElement>(`[data-focus="${CSS.escape(returnFocus)}"]`)?.focus();
    const view = viewBefore;
    viewBefore = null;
    zoomedTo = null;
    if (view) map.home(view);
    if (returnMarker) map.focusMarker(...returnMarker);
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

  /** Names the live data that is missing right now. Offline has its own message. */
  function missingData(): string | null {
    if (!snapshot.online) return null;
    const noWeather =
      snapshot.sources.some(
        ({ provides, error }) => provides.includes('weather') && error !== null,
      ) && trips.some(({ weather, destination: { id } }) => weather === null && requested.has(id));
    const others = snapshot.sources
      // During a new try the data is still missing.
      .filter(
        ({ provides, status, error }) =>
          (status === 'error' || (status === 'loading' && error !== null)) &&
          !provides.includes('weather'),
      )
      .map(({ name }) => name);
    if (others.length === 0) return noWeather ? tr.t('missing.weather') : null;
    const names = [noWeather && tr.t('missing.weatherName'), ...others].filter(Boolean);
    return tr.t('missing.several', { names: names.join(', ') });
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
    const actions = {
      filters: changeFilters,
      family: (family: Settings['family']) => {
        settings.family = family;
        changed({ family });
      },
    };
    startBox = h('div', {});
    drawStart();
    const status = h('p', {
      class: 'muted',
      attrs: { role: 'status', 'data-testid': 'origin-status' },
    });
    const start = h('div', {}, startBox, status);
    doneButton = h(
      'button',
      {
        class: 'button primary filter-done',
        attrs: { type: 'button', 'data-testid': 'filter-done' },
        on: { click: () => dialog.close() },
      },
      doneText(),
    );
    const form = h('div', { class: 'form' }, ...renderFilters(tr, settings, actions, start));
    const dialog = openDialog(
      tr,
      {
        title: tr.t('filters.title'),
        testid: 'filters',
        shape: 'side',
        onClose: () => {
          startBox = null;
          doneButton = null;
          sourceStatus = null;
        },
      },
      [form],
      [
        h(
          'button',
          {
            class: 'button',
            attrs: { type: 'button', 'data-testid': 'filter-reset' },
            on: {
              click: () => {
                settings.filters = structuredClone(DEFAULT_FILTERS);
                settings.family = structuredClone(DEFAULT_FAMILY);
                changed({ filters: settings.filters, family: settings.family });
                form.replaceChildren(
                  ...renderFilters(tr, settings, actions, start).filter(
                    (part) => part instanceof Node,
                  ),
                );
              },
            },
          },
          tr.t('filters.reset'),
        ),
        doneButton,
      ],
    );
    sourceStatus = status;
  }

  function openSources(): void {
    const list = h('div', {}, ...renderSources(tr, snapshot, lastError()));
    refreshSources = () => replaceContent(list, ...renderSources(tr, snapshot, lastError()));
    const status = h('p', {
      class: 'dialog-message',
      attrs: { role: 'status', 'data-testid': 'source-status' },
    });
    openDialog(
      tr,
      {
        title: tr.t('sources.title'),
        testid: 'source-panel',
        shape: 'side',
        onClose: () => {
          refreshSources = null;
          sourceStatus = null;
        },
      },
      [list],
      [
        status,
        h(
          'button',
          {
            class: 'button',
            attrs: {
              type: 'button',
              'data-testid': 'clear-cache',
              'data-tip': tr.t('sources.clear.tip'),
            },
            on: { click: () => void clearCache() },
          },
          tr.t('sources.clear'),
        ),
        h(
          'button',
          {
            class: 'button primary',
            attrs: { type: 'button', 'data-testid': 'source-refresh' },
            on: { click: () => void refresh() },
          },
          icon('refresh', 16),
          tr.t('tool.refresh'),
        ),
      ],
    );
    sourceStatus = status;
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

  async function refresh(): Promise<void> {
    if (!client) return;
    announce(tr.t('refresh.started'));
    try {
      const started = await client.refresh();
      if (!started) announce(tr.t('refresh.cooldown'));
      else if (snapshot.loading) awaitingRefresh = true;
      else announceRefresh();
    } catch {
      announce(tr.t('refresh.failed'));
    }
  }

  async function clearCache(): Promise<void> {
    weatherMap.forget();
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
    const clear = (): void => sourceStatus?.replaceChildren();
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

  function originField(testid: string): HTMLElement {
    return h(
      'label',
      { class: 'field' },
      h('span', {}, tr.t('distance.origin')),
      h(
        'select',
        {
          attrs: { 'data-testid': testid, 'data-focus': testid },
          on: {
            change: (event) =>
              chooseOrigin((event.target as HTMLSelectElement).value as OriginChoice),
          },
        },
        ...(['munich', 'trudering', 'me'] as const).map((choice) =>
          h(
            'option',
            { attrs: { value: choice, selected: choice === origin } },
            tr.t(`origin.${choice}`),
          ),
        ),
      ),
    );
  }

  const originPrivacy = (): Child =>
    origin === 'me' && h('p', { class: 'muted' }, tr.t('distance.privacy'));

  function drawStart(): void {
    if (startBox) replaceContent(startBox, originField('filter-origin'), originPrivacy());
  }

  function renderDistance(): void {
    drawStart();
    distanceBox.hidden = !measuring;
    mapBox.classList.toggle('is-measuring', measuring);
    if (!measuring) {
      map.measure(null);
      return;
    }
    const km = target ? kmText(tr, deps.distanceKm(originPoint(), target.point)) : null;
    if (target && km) {
      map.measure({
        from: originPoint(),
        to: target.point,
        label: tr.t('distance.result', { km }),
      });
    }
    replaceContent(
      distanceBox,
      h(
        'div',
        { class: 'distance-head' },
        h('strong', {}, tr.t('distance.title')),
        h(
          'button',
          {
            class: 'icon-button',
            attrs: { type: 'button', 'data-testid': 'distance-close', 'data-focus': 'close' },
            on: { click: () => setMeasuring(false) },
          },
          icon('close', 18),
          hiddenText(tr.t('app.close')),
        ),
      ),
      originField('origin'),
      h(
        'div',
        { attrs: { 'aria-live': 'polite', 'data-testid': 'distance-result' } },
        target && km
          ? h(
              'p',
              { class: 'distance-value' },
              h('strong', {}, tr.t('distance.result', { km })),
              h(
                'span',
                {},
                tr.t('distance.fromTo', {
                  origin: originName(),
                  target: target.name ?? tr.t('distance.point'),
                }),
              ),
            )
          : h('p', {}, tr.t('distance.hint')),
      ),
      h('p', { class: 'muted' }, tr.t('distance.notDriving')),
      originPrivacy(),
    );
  }

  function tool(
    name: IconName,
    label: string,
    tip: TextKey,
    testid: string,
    onClick: () => void,
    attrs: Record<string, string> = {},
    className = '',
  ): HTMLElement {
    return h(
      'button',
      {
        class: `tool ${className}`,
        attrs: {
          type: 'button',
          'data-testid': testid,
          'data-focus': testid,
          'data-tip': tr.t(tip),
          ...attrs,
        },
        on: { click: onClick },
      },
      icon(name),
      h('span', {}, label),
    );
  }

  function renderHeader(): void {
    const ok = snapshot.sources.filter((source) => source.status === 'ok').length;
    const total = snapshot.sources.length;
    const progress =
      total > 0 ? tr.t('progress.sources', { ok, total, count: total }) : tr.t('progress.loading');
    // Everything is there: now the age of the data says more than the number of sources.
    const loadedAt = total > 0 && ok === total && !snapshot.loading && snapshot.lastSuccessAt;
    const count = { attrs: { 'data-testid': 'progress' } };
    const chip = loadedAt
      ? [
          h(
            'b',
            {},
            tr.t('progress.loaded'),
            ' ',
            h('span', { class: 'time' }, tr.dateTime(loadedAt)),
          ),
          h('small', count, progress),
        ]
      : [h('b', count, progress), h('small', {}, updatedText())];
    const active = countFilters(settings.filters);
    const look = THEMES[settings.theme];
    const wasOpen = isMenuOpen(header.querySelector<HTMLElement>('.more'));
    const more = h(
      'div',
      { class: 'more', attrs: { id: 'more', popover: 'auto', 'data-testid': 'more' } },
      tool('help', tr.t('tool.help'), 'tool.help.tip', 'help', () =>
        openDialog(tr, { title: tr.t('help.title'), testid: 'help-dialog' }, renderHelp(tr)),
      ),
      renderLanguageMenu(tr, isLanguageMenuOpen(header), (lang) => {
        void setLanguage(lang, () => {
          picked = lang;
          save({ lang });
        });
      }),
      tool('refresh', tr.t('tool.refresh'), 'tool.refresh.tip', 'refresh', () => void refresh()),
      tool(
        look.icon,
        tr.t('tool.theme', { name: tr.t(`theme.${settings.theme}`) }),
        'tool.theme.tip',
        'theme-switch',
        () => {
          settings.theme = look.next;
          theme.set(settings.theme);
          save({ theme: settings.theme });
          renderHeader();
        },
        { 'data-theme-choice': settings.theme },
      ),
      tool('fit', tr.t('tool.fit'), 'tool.fit.tip', 'fit', () =>
        fit(visibleTrips().map((trip) => trip.destination.location)),
      ),
      tool('home', tr.t('tool.home'), 'tool.home.tip', 'home', () => map.home(startView())),
      tool('share', tr.t('tool.share'), 'tool.share.tip', 'share', () => void share()),
      tool('print', tr.t('tool.print'), 'tool.print.tip', 'print', () => window.print()),
      tool('info', tr.t('tool.about'), 'tool.about.tip', 'about', () =>
        openDialog(
          tr,
          { title: tr.t('about.title'), testid: 'about-dialog', shape: 'wide' },
          renderAbout(tr, snapshot.sources),
        ),
      ),
    );
    const filterTool = tool(
      'filter',
      tr.t('tool.filters'),
      'tool.filters.tip',
      'filters-open',
      openFilters,
      {},
      'is-main',
    );
    if (active > 0) {
      filterTool.append(h('b', { class: 'filter-count' }, String(active)));
      filterTool.setAttribute(
        'aria-label',
        `${tr.t('tool.filters')}, ${tr.t('filters.active', { count: active })}`,
      );
    }
    const children = [
      h(
        'div',
        { class: 'brand' },
        h('img', { attrs: { src: './favicon.svg', alt: '', width: 40, height: 40 } }),
        h(
          'div',
          {},
          h('h1', {}, tr.t('app.title')),
          h('p', { class: 'tagline' }, tr.t('app.tagline')),
        ),
      ),
      h(
        'button',
        {
          class: `progress${snapshot.loading ? ' is-loading' : ''}`,
          attrs: {
            type: 'button',
            'data-testid': 'sources',
            'data-focus': 'sources',
            'data-tip': tr.t('tool.sources.tip'),
          },
          on: { click: openSources },
        },
        icon('database', 16),
        h('span', {}, ...chip),
      ),
      h(
        'nav',
        { class: 'tools', attrs: { 'aria-label': tr.t('tool.menu') } },
        filterTool,
        tool(
          'ruler',
          tr.t('tool.distance'),
          'tool.distance.tip',
          'distance-tool',
          () => setMeasuring(!measuring),
          { 'aria-pressed': String(measuring) },
          'is-main',
        ),
        tool(
          'flake',
          tr.t('tool.snowfall'),
          'tool.snowfall.tip',
          'snowfall-switch',
          () => {
            settings.snowfall = !snowing();
            snowfall.set(settings.snowfall);
            save({ snowfall: settings.snowfall });
            renderHeader();
          },
          { role: 'switch', 'aria-checked': String(snowing()) },
        ),
        tool(
          'menu',
          tr.t('tool.menu'),
          'tool.menu.tip',
          'menu',
          () => toggleMenu(more),
          { popovertarget: 'more' },
          'menu-button',
        ),
        more,
      ),
    ];
    // The menu opens first: a control in a closed menu takes no focus.
    redraw(header, children, () => {
      if (wasOpen) setMenu(more, true);
    });
  }

  function renderLegend(): void {
    const layer = (key: keyof Settings['layers'], testid: string): HTMLElement =>
      toggle(
        tr.t(`layers.${key}`),
        settings.layers[key],
        testid,
        (checked) => {
          settings.layers = { ...settings.layers, [key]: checked };
          save({ layers: { [key]: checked } });
          renderMap();
        },
        tr.t('tool.layers.tip'),
      );
    const sample = (className: string, ...children: Child[]): HTMLElement =>
      h('span', { class: `sample ${className}`, attrs: { 'aria-hidden': 'true' } }, ...children);
    legendBox.replaceChildren(
      h(
        'summary',
        { attrs: { 'data-tip': tr.t('legend.tip') } },
        icon('legend', 18),
        tr.t('legend.title'),
      ),
      h(
        'div',
        { class: 'legend-body' },
        h('h3', {}, tr.t('layers.title')),
        layer('destinations', 'layer-destinations'),
        layer('stations', 'layer-stations'),
        layer('empty', 'layer-empty'),
        toggle(
          tr.t('layers.snow'),
          settings.layers.snow,
          'layer-snow',
          (on) => showLayer('snow', on),
          tr.t('snowmap.tip'),
        ),
        snowMap.legend,
        toggle(
          tr.t('layers.weather'),
          settings.layers.weather,
          'layer-weather',
          (on) => showLayer('weather', on),
          tr.t('weathermap.tip'),
        ),
        weatherMap.legend,
        h('h3', {}, tr.t('legend.title')),
        h('p', {}, sample('sample-place', icon('sled', 14), '35'), tr.t('legend.destination')),
        h(
          'p',
          {},
          sample('', h('span', { class: 'match-sign' }, icon('filter', 14))),
          tr.t('legend.match'),
        ),
        h(
          'p',
          {},
          sample('sample-place sample-mapped', icon('pin', 14), '?'),
          tr.t('legend.mapped'),
        ),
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
      ),
    );
  }

  function renderCompareBar(): void {
    replaceContent(
      compareBar,
      h(
        'button',
        {
          class: 'button primary',
          attrs: { type: 'button', 'data-testid': 'compare-open', 'data-focus': 'compare-open' },
          on: {
            click: () =>
              openDialog(
                tr,
                { title: tr.t('compare.title'), testid: 'compare-dialog', shape: 'wide' },
                renderCompare(
                  tr,
                  trips.filter((trip) => compared.includes(trip.destination.id)),
                  deps.now(),
                ),
              ),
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
    replaceContent(body, h('div', { class: 'view', attrs: { 'data-testid': view } }, ...parts));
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
        missing: missingData(),
        paging,
        search: { text: search.text(), words },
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
        filters: changeFilters,
        sort: (key) => {
          settings.sort = key as SortKey;
          changed({ sort: settings.sort });
        },
        onlyFavourites: (on) => {
          settings.onlyFavourites = on;
          save({ onlyFavourites: on });
          renderPanel();
        },
      },
    );
  }

  function renderPanel(): void {
    const trip = findTrip(selectedId);
    const station = snapshot.stations.find((entry) => entry.id === stationId);
    renderBanner();
    // The same element stays: a new one would lose the focus and a tap that has begun.
    if (doneButton) doneButton.textContent = doneText();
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
                fit([originPoint(), measured.destination.location]);
              }
            },
            showOnMap: (id) => {
              const shown = findTrip(id);
              if (!shown) return;
              if (sheet.state === 'full') sheet.set('half');
              zoomTo(shown.destination.location);
            },
          },
        ),
      );
    } else if (station) {
      show(
        'station-detail',
        renderStation(tr, station, closePlace, deps.now(), stationForecast(station)),
      );
    } else {
      search.label(tr);
      // An old number would be wrong for this list. Only drawSearch says the new one.
      if (search.said() !== searchResult()) search.say('');
      const parts = listParts();
      if (search.box.isConnected) drawAroundSearch(parts);
      else show('list', [...parts.slice(0, 1), search.box, ...parts.slice(1)]);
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
    renderHeader();
    renderLegend();
    renderDistance();
    renderCompareBar();
    renderPanel();
    renderMap();
  }

  function onSnapshot(next: Snapshot): void {
    const { failure } = next.worker;
    if (failure && failure !== snapshot.worker.failure) report(failure.message, 'worker');
    snapshot = next;
    firstLoad &&=
      next.loading && Object.keys(next.weather).length + next.liveDestinations.length === 0;
    recompute();
    // Live destinations arrive after the start and need their own weather.
    const fresh = next.liveDestinations.filter(({ id }) => !requested.has(id));
    if (fresh.length > 0) {
      for (const { id } of fresh) requested.add(id);
      client?.requestWeather(fresh.map(({ id, location: place }) => ({ id, location: place })));
    }
    renderHeader();
    renderPanel();
    renderMap();
    refreshSources?.();
    if (awaitingRefresh && !next.loading) announceRefresh();
  }

  /** An error that no other code expected. It can break any part, so only the banner is drawn. */
  function onUnexpected(error: unknown): void {
    report(error, 'page');
    problem ??= 'app.unexpected';
    renderBanner();
    refreshSources?.();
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
  window.matchMedia('(min-width: 56.25em)').addEventListener('change', () => {
    const menu = header.querySelector<HTMLElement>('.more');
    if (menu && isMenuOpen(menu)) setMenu(menu, false);
  });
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
      window.clearTimeout(toastTimer);
      window.clearTimeout(revealTimer);
      wanted = null;
      stopLanguageMenu();
      stopMenu();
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
      snowfall.set(false);
      snowMap.dispose();
      weatherMap.dispose();
      map.map.remove();
    },
  };
}
