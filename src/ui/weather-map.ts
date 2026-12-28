// SPDX-License-Identifier: GPL-3.0-or-later
// The switch of the weather on the map, its time slider, its legend and the forecast of a point.
// Nothing here changes a place: the order of the list has its own forecast.
import type { LatLon, MapViewState, Place } from '../contract/types';
import { BLOCK_HEIGHTS } from '../domain/block-heights';
import {
  AMOUNT_STEPS,
  cellOf,
  hourAt,
  LINE_ERROR_M,
  quickSteps,
  stepsFrom,
  VALUE_STEPS,
  valueAt,
  WEATHER_VIEWS,
  type Cell,
  type CellKind,
  type PointForecast,
  type QuickSteps,
  type ValueView,
  type WeatherView,
} from '../domain/weather-map';
import type { TextKey, Translator } from '../i18n';
import type { MapView, PointPopup } from '../map/map-view';
import { VALUE_LOOKS, valueSample, WeatherLayer, weatherSample } from '../map/weather-layer';
import { createWeatherSource, type ForecastError, type Outcome } from '../map/weather-source';
import { h, icon } from './dom';
import {
  ERROR_TEXTS,
  hourText,
  loadedText,
  renderForecast,
  roundedLine,
  valueText,
} from './forecast-view';

export interface WeatherMapData {
  tr: Translator;
  now: Date;
  on: boolean;
  view: WeatherView;
}

export interface WeatherMapEvents {
  now(): Date;
  toggle(on: boolean): void;
  view(view: WeatherView): void;
  announce(text: string): void;
  /** The window at a point has come, or has gone. On a phone it needs the room of the list. */
  room(needed: boolean): void;
}

export interface WeatherMap {
  /** Stands beside the button of the snow map. */
  button: HTMLElement;
  /** The time and the signs, always in view while the layer is on. */
  key: HTMLElement;
  /** The part inside the legend. */
  legend: HTMLElement;
  update(data: WeatherMapData): void;
  /** A tap on the map, or the Enter key for its centre. */
  tap(point: LatLon, byKeyboard: boolean): void;
  /** The forecast for the open station. The first call for a station loads it. */
  station(id: string, place: Place, data: WeatherMapData): HTMLElement;
  closePopup(): void;
  /** Forgets the downloads. A picture that shows now stays until the layer goes off. */
  forget(): void;
  dispose(): void;
}

const MINUTE = 60_000;
const HOUR_MS = 3_600_000;
const FRESH_MS = 60 * MINUTE;
/** After a failure the page waits so long before it tries again by itself. */
const RETRY_MS = 15 * MINUTE;
/** An older forecast is not shown at all, as for the places. */
const MAX_AGE_MS = 12 * 60 * MINUTE;
/** What the model makes of 1 mm of water (D-117). */
const SNOW_CM_PER_MM = 0.7;

const QUICK = ['today', 'morning', 'afternoon'] as const;
const SIGNS: [kind: CellKind, text: TextKey][] = [
  ['rain', 'weathermap.rain'],
  ['both', 'weathermap.both'],
  ['snow', 'weathermap.snow'],
  ['dry', 'weathermap.dry'],
  ['none', 'snowmap.none'],
];

type Forecast = Outcome<PointForecast> | 'wait';

/** A place whose forecast shows somewhere, in a window or in the details of a station. */
interface Asked {
  place: Place;
  forecast: Forecast;
  at: number;
  /** The last try gave no answer. Older numbers may still show. */
  failed: boolean;
}

/** Changes the content only when it is another one, and keeps the focus inside. */
function fill(box: HTMLElement, nodes: Node[]): void {
  const old = [...box.childNodes];
  if (old.length === nodes.length && nodes.every((node, i) => node.isEqualNode(old[i] as Node)))
    return;
  const focused = box.querySelector<HTMLElement>(':focus')?.dataset['focus'];
  box.replaceChildren(...nodes);
  if (!focused) return;
  const next = box.querySelector<HTMLElement>(`[data-focus="${focused}"]`) ?? box;
  next.focus({ preventScroll: true });
}

export function createWeatherMap(map: MapView, events: WeatherMapEvents): WeatherMap {
  const source = createWeatherSource();
  const layer = new WeatherLayer();
  let data: WeatherMapData | null = null;
  let on = false;
  let disposed = false;
  let grid: { points: PointForecast[]; fetchedAt: number } | null = null;
  let error: ForecastError | null = null;
  let loading = false;
  let triedAt = -Infinity;
  let steps: number[] = [];
  let quick: QuickSteps = quickSteps([], new Date());
  /** The hour of the slider; null while no hour is known. */
  let chosen: number | null = null;
  let popup: { asked: Asked; box: HTMLElement; window: PointPopup } | null = null;
  /** The map after the page has shown the window. Another view = the visitor has moved it. */
  let shownAt: MapViewState | null = null;
  let roomTimer: number | undefined;
  /** How often the connection has come back. */
  let connections = 0;
  let open: { id: string; asked: Asked; box: HTMLElement } | null = null;

  const button = h('button', {
    class: 'snow-button',
    attrs: { type: 'button', 'data-testid': 'weather-map' },
    on: { click: () => events.toggle(!on) },
  });
  const time = h('strong', { attrs: { 'data-testid': 'weather-hour' } });
  const model = h('span');
  const sentenceBox = h('span', { class: 'weather-sentence' });
  const views = h('select', {
    class: 'weather-view',
    attrs: { 'data-testid': 'weather-view' },
    on: { change: () => events.view(views.value as WeatherView) },
  });
  const slider = h('input', {
    attrs: { type: 'range', min: 0, max: 0, step: 1, 'data-testid': 'weather-time' },
    on: { input: () => choose(steps[Number(slider.value)] as number) },
  });
  const quickButtons = QUICK.map((name) =>
    h('button', {
      class: 'chip',
      attrs: { type: 'button', 'data-testid': `weather-${name}` },
      // The button is off while its hour is not known.
      on: { click: () => choose(quick[name] as number) },
    }),
  );
  const status = h('p', { class: 'weather-status' }, model, ' ', sentenceBox);
  const retry = h('button', {
    class: 'chip',
    attrs: { type: 'button', 'data-testid': 'weather-retry', hidden: true },
    on: {
      click: () => {
        // The button goes away now.
        button.focus();
        void load();
      },
    },
  });
  const signs = h('ul', { class: 'weather-signs' });
  const key = h(
    'div',
    { class: 'weather-key', attrs: { 'data-testid': 'weather-key', hidden: true } },
    h('p', {}, time),
    views,
    slider,
    h('div', { class: 'weather-quick' }, ...quickButtons),
    status,
    retry,
    signs,
  );
  /** For a screen reader: the answer to a question, and nothing that changes later. */
  const spoken = h('p', {
    class: 'sr-only',
    attrs: { 'aria-live': 'polite', 'data-testid': 'weather-spoken' },
  });
  map.map.getContainer().append(spoken);
  const legend = h('div', {
    class: 'snow-legend',
    attrs: { 'data-testid': 'weather-legend', hidden: true },
  });

  const age = (loadedAt: number): number => (data as WeatherMapData).now.getTime() - loadedAt;

  function cells(): Cell[] {
    if (!grid || chosen === null) return [];
    const at = chosen;
    return grid.points.map((point, field) =>
      cellOf(hourAt(point, at), BLOCK_HEIGHTS[field] as (typeof BLOCK_HEIGHTS)[number]),
    );
  }

  /** The number of each field in the other views. */
  function values(view: ValueView): (number | null)[] {
    if (!grid || chosen === null) return [];
    const at = chosen;
    const { now } = data as WeatherMapData;
    return grid.points.map((point) => valueAt(point, view, at, now));
  }

  /** The lowest and the highest number of all fields. */
  function valuesText(tr: Translator, view: ValueView, shown: (number | null)[]): string {
    if (shown.length === 0) return statusText(tr, []);
    const known = shown.filter((value) => value !== null);
    if (known.length === 0) return tr.t('weathermap.allNone');
    const [from, to] = [Math.min(...known), Math.max(...known)].map((value) =>
      valueText(tr, view, value),
    ) as [string, string];
    const sentence = tr.t(`weathermap.say.${view}`, {
      range: from === to ? from : tr.t('weathermap.range', { from, to }),
    });
    return known.length < shown.length ? `${sentence} ${tr.t('weathermap.partNone')}` : sentence;
  }

  /** Paints the fields and gives the sentence about them. */
  function paint(tr: Translator, view: WeatherView): string {
    if (view === 'weather') {
      const shown = cells();
      layer.show(shown, (heightM) => tr.t('weathermap.from', { m: tr.number(heightM) }));
      return statusText(tr, shown);
    }
    const shown = values(view);
    layer.showValues(view, shown, (value) => valueText(tr, view, value));
    return valuesText(tr, view, shown);
  }

  /** The looks of the view, each with its words. */
  function samples(tr: Translator, view: ValueView): [sample: SVGElement, text: string][] {
    const steps = VALUE_STEPS[view];
    const text = (key: TextKey, step: number): string =>
      tr.t(key, { value: valueText(tr, view, step) });
    return [
      ...VALUE_LOOKS[view].map((look, index): [SVGElement, string] => [
        valueSample(look),
        index === 0
          ? text('weathermap.below', steps[0] as number)
          : text('weathermap.atLeast', steps[index - 1] as number),
      ]),
      [weatherSample('none'), tr.t('snowmap.none')],
    ];
  }

  /** One sentence about the chosen hour, or why there is none. */
  function statusText(tr: Translator, shown: Cell[]): string {
    if (shown.length === 0) {
      // The answer is there, but it has no hour from now on.
      if (grid && error === null && !loading) return tr.t('weathermap.allNone');
      return tr.t(error === null || loading ? 'weathermap.loading' : ERROR_TEXTS[error]);
    }
    const lines = shown.flatMap(({ kind, snowLineM }) =>
      kind === 'both' ? [snowLineM as number] : [],
    );
    const has = (wanted: CellKind): boolean => shown.some(({ kind }) => kind === wanted);
    const withGaps = (sentence: string): string =>
      has('none') ? `${sentence} ${tr.t('weathermap.partNone')}` : sentence;
    if (lines.length > 0) {
      const [from, to] = [Math.min(...lines), Math.max(...lines)].map((m) => roundedLine(tr, m));
      return withGaps(
        from === to
          ? tr.t('weathermap.oneLine', { m: from as string })
          : tr.t('weathermap.line', { from: from as string, to: to as string }),
      );
    }
    if (has('rain')) return withGaps(tr.t(has('snow') ? 'weathermap.mixed' : 'weathermap.allRain'));
    if (has('snow')) return withGaps(tr.t('weathermap.allSnow'));
    if (!has('dry')) return tr.t('weathermap.allNone');
    return tr.t(has('none') ? 'weathermap.partDry' : 'weathermap.allDry');
  }

  /** Everything that depends on the chosen hour. */
  function renderHour(): void {
    const { tr, now, view } = data as WeatherMapData;
    if (on) {
      const hour = chosen === null ? '' : hourText(tr, chosen);
      const sentence = paint(tr, view);
      const old =
        grid && age(grid.fetchedAt) > FRESH_MS
          ? tr.t('weather.old', { time: tr.dateTime(new Date(grid.fetchedAt).toISOString()) })
          : '';
      time.textContent = hour;
      sentenceBox.textContent = [sentence, old].filter(Boolean).join(' ');
      // Without a picture there is nothing to explain, and the reason needs the room.
      signs.hidden = !grid || chosen === null;
      slider.value = String(chosen === null ? 0 : steps.indexOf(chosen));
      slider.setAttribute('aria-valuetext', [hour, sentence].filter(Boolean).join('. '));
      quickButtons.forEach((element, index) => {
        const step = quick[QUICK[index] as (typeof QUICK)[number]];
        element.disabled = step === null;
        element.setAttribute('aria-pressed', String(step !== null && step === chosen));
      });
    }
    if (popup?.window.isOpen()) {
      fill(popup.box, words(popup.asked, tr, now));
      popup.window.resize();
    }
    fillStation();
  }

  const words = ({ forecast, place }: Asked, tr: Translator, now: Date): Node[] =>
    renderForecast(
      tr,
      forecast,
      on ? chosen : null,
      now,
      place,
      on ? (data as WeatherMapData).view : 'weather',
    ).filter((child) => child instanceof Node);

  function fillStation(): void {
    if (!open) return;
    const { tr, now } = data as WeatherMapData;
    const { asked, box } = open;
    const failed = asked.forecast !== 'wait' && !asked.forecast.ok;
    const again = h(
      'button',
      {
        class: 'chip',
        attrs: {
          type: 'button',
          'data-testid': 'station-weather-retry',
          'data-focus': 'station-weather-retry',
        },
        on: { click: () => void ask(asked, true) },
      },
      tr.t('weathermap.retry'),
    );
    fill(box, [...words(asked, tr, now), ...(failed ? [again] : [])]);
  }

  /** Between two refreshes a new hour can begin. The page must not call the old one "now". */
  function followClock(): void {
    const last = data as WeatherMapData;
    const now = events.now();
    if (Math.floor(now.getTime() / HOUR_MS) === Math.floor(last.now.getTime() / HOUR_MS)) return;
    data = { ...last, now };
    render();
  }

  function choose(step: number): void {
    chosen = step;
    followClock();
    renderHour();
    revealAgain();
  }

  /** Nothing may hide the window of a point: on a phone the key lies close to it. */
  function reveal(window: PointPopup): void {
    map.reveal(window, key);
    shownAt = map.view();
  }

  /** The same after new words, but never against the visitor, who may look at another part now. */
  function revealAgain(): void {
    if (!popup?.window.isOpen()) return;
    const { lat, lon, zoom } = map.view();
    if (lat === shownAt?.lat && lon === shownAt.lon && zoom === shownAt.zoom) reveal(popup.window);
  }

  function returnRoom(): void {
    window.clearTimeout(roomTimer);
    events.room(false);
  }

  function render(): void {
    const { tr, now, view } = data as WeatherMapData;
    button.setAttribute('aria-pressed', String(on));
    button.dataset['tip'] = tr.t('weathermap.tip');
    button.replaceChildren(icon('rain', 18), tr.t('weathermap.button'));
    key.hidden = !on;
    legend.hidden = !on;
    if (on) {
      if (grid && age(grid.fetchedAt) > MAX_AGE_MS) grid = null;
      steps = grid ? stepsFrom(grid.points[0] as PointForecast, now) : [];
      quick = quickSteps(steps, now);
      if (chosen === null || !steps.includes(chosen)) chosen = steps[0] ?? null;
      model.textContent = `${tr.t('weathermap.model')}.`;
      views.setAttribute('aria-label', tr.t('weathermap.view'));
      // New data must not close the open list of the control.
      fill(
        views,
        WEATHER_VIEWS.map((name) =>
          h('option', { attrs: { value: name } }, tr.t(`weathermap.view.${name}`)),
        ),
      );
      views.value = view;
      slider.max = String(Math.max(0, steps.length - 1));
      slider.disabled = steps.length === 0;
      slider.setAttribute('aria-label', tr.t('weathermap.slider'));
      quickButtons.forEach((element, index) => {
        element.textContent = tr.t(`weathermap.${QUICK[index] as (typeof QUICK)[number]}`);
      });
      retry.textContent = tr.t('weathermap.retry');
      retry.hidden = error === null || loading;
      const items =
        view === 'weather'
          ? null
          : samples(tr, view).map(([sample, text]) => h('li', {}, sample, h('span', {}, text)));
      signs.replaceChildren(
        ...(items ??
          SIGNS.map(([kind, text]) =>
            h(
              'li',
              {},
              weatherSample(kind),
              h('span', { class: `sign-${kind}` }, tr.t(text)),
              // A phone has no room for the long words. The legend explains the short one.
              kind === 'both' && h('span', { class: 'sign-short' }, tr.t('weathermap.bothShort')),
            ),
          )),
      );
      renderLegend(tr, view);
    }
    renderHour();
  }

  function renderLegend(tr: Translator, view: WeatherView): void {
    if (view !== 'weather') {
      legend.replaceChildren(
        h('h3', {}, tr.t(`weathermap.view.${view}`)),
        h(
          'ul',
          { class: 'weather-samples' },
          ...samples(tr, view).map(([sample, text]) => h('li', {}, sample, text)),
        ),
        h('p', {}, tr.t(`weathermap.about.${view}`)),
        h('p', {}, tr.t('weathermap.fields')),
        ...(grid ? [h('p', {}, loadedText(tr, grid.fetchedAt))] : []),
      );
      return;
    }
    const list = AMOUNT_STEPS.map((step) => tr.number(step, 1)).join(' · ');
    legend.replaceChildren(
      h('h3', {}, tr.t('layers.weather')),
      // On a short phone the key has no room for them.
      h(
        'ul',
        { class: 'weather-samples' },
        ...SIGNS.map(([kind, text]) => h('li', {}, weatherSample(kind), tr.t(text))),
      ),
      h('p', {}, tr.t('weathermap.amounts', { list, cm: tr.number(SNOW_CM_PER_MM, 1) })),
      h('p', {}, tr.t('weathermap.height', { m: LINE_ERROR_M })),
      h('p', {}, tr.t('weathermap.limits', { m: LINE_ERROR_M })),
      h('p', {}, tr.t('weathermap.fields')),
      ...(grid ? [h('p', {}, loadedText(tr, grid.fetchedAt))] : []),
    );
  }

  async function load(): Promise<void> {
    loading = true;
    triedAt = (data as WeatherMapData).now.getTime();
    render();
    const result = await askTwice(
      () => source.grid(),
      () => on,
    );
    if (disposed) return;
    loading = false;
    if (result.ok) {
      grid = { points: result.data, fetchedAt: result.fetchedAt };
      error = null;
    } else {
      ({ error } = result);
      if (on) events.announce((data as WeatherMapData).tr.t(ERROR_TEXTS[error]));
    }
    render();
  }

  /** One download an hour. After a failure not with every new reading. */
  function loadWhenNeeded(): void {
    if (!on || loading || (grid && age(grid.fetchedAt) <= FRESH_MS)) return;
    const { now } = data as WeatherMapData;
    if (error === null || now.getTime() - triedAt >= RETRY_MS) void load();
  }

  /** One more try when the connection has come back during a download that then failed. */
  async function askTwice<T>(
    download: () => Promise<Outcome<T>>,
    isWanted: () => boolean,
  ): Promise<Outcome<T>> {
    const before = connections;
    const result = await download();
    const isEnd = result.ok || result.error === 'limit' || before === connections;
    return isEnd || disposed || !isWanted() ? result : download();
  }

  /** Time for new numbers. After a failure the next try waits a little. */
  function isOld({ forecast, at }: Asked): boolean {
    const since = forecast !== 'wait' && forecast.ok ? forecast.fetchedAt : at;
    return age(since) > FRESH_MS && age(at) >= RETRY_MS;
  }
  const popupShows = (asked: Asked): boolean =>
    popup?.asked === asked && popup.window.isOpen() === true;
  const stationShows = (asked: Asked): boolean => open?.asked === asked && open.box.isConnected;

  /** Without a connection a download fails, so the page tries again when it is back. */
  function reconnect(): void {
    connections += 1;
    if (on && error !== null && !loading) void load();
    for (const asked of [popup?.asked, open?.asked]) {
      if (!asked?.failed || asked.forecast === 'wait') continue;
      if (popupShows(asked) || stationShows(asked)) void ask(asked, false);
    }
  }
  window.addEventListener('online', reconnect);

  async function ask(asked: Asked, isSpoken: boolean): Promise<void> {
    const { forecast: last } = asked;
    // Old numbers with their time are better than none, as for the fields.
    const kept = last !== 'wait' && last.ok && age(last.fetchedAt) <= MAX_AGE_MS ? last : null;
    asked.at = (data as WeatherMapData).now.getTime();
    if (!kept) asked.forecast = 'wait';
    spoken.textContent = '';
    renderHour();
    const forecast = await askTwice(
      () => source.point(asked.place),
      () => popupShows(asked) || stationShows(asked),
    );
    if (disposed) return;
    asked.failed = !forecast.ok;
    asked.forecast = !forecast.ok && kept ? kept : forecast;
    renderHour();
    const isPopup = popupShows(asked);
    if (isPopup) revealAgain();
    if (!isSpoken || !(isPopup || stationShows(asked))) return;
    const { tr, now } = data as WeatherMapData;
    spoken.textContent = words(asked, tr, now)
      .map(({ textContent }) => textContent)
      .join('. ');
  }

  function closePopup(): void {
    popup = null;
    map.closePopup();
    returnRoom();
  }

  return {
    button,
    key,
    legend,
    update(next) {
      if (data && data.tr !== next.tr) closePopup();
      data = next;
      if (next.on !== on) {
        on = next.on;
        // Somebody asks for it now, so an old failure does not count.
        triedAt = -Infinity;
        if (on) layer.addTo(map.map);
        else {
          layer.remove();
          closePopup();
        }
      }
      render();
      loadWhenNeeded();
      // An open window stays for hours. Its numbers get as old as the ones of the fields.
      const asked = popup?.asked;
      if (!asked || asked.forecast === 'wait' || !popupShows(asked)) return;
      if (isOld(asked)) void ask(asked, false);
    },
    tap({ lat, lon }, byKeyboard) {
      if (!on) return;
      followClock();
      const { tr, now } = data as WeatherMapData;
      const asked: Asked = {
        place: { lat, lon, elevationM: null },
        forecast: 'wait',
        at: 0,
        failed: false,
      };
      const box = h(
        'div',
        {
          class: 'snow-popup weather-point',
          attrs: { 'data-testid': 'weather-popup', tabindex: -1 },
        },
        ...words(asked, tr, now),
      );
      const at = map.popup({ lat, lon }, box, tr.t('app.close'), byKeyboard, false);
      popup = { asked, box, window: at };
      window.clearTimeout(roomTimer);
      events.room(true);
      // Leaflet closes a window before it reads the place of the click. If the map changed its size
      // in between, the click would count for another place. So the room goes back a moment later.
      at.on('remove', () => {
        if (!disposed) roomTimer = window.setTimeout(returnRoom);
      });
      reveal(at);
      void ask(asked, true);
    },
    station(id, place, next) {
      data = next;
      const known = open?.id === id ? open : null;
      // Somebody opens the station again, so an old failure does not count.
      const isAgain = known?.asked.failed === true && !known.box.isConnected;
      // A new box each time: moving the old one into the new details would drop the focus.
      const box = h('section', {
        class: 'block weather-point',
        attrs: { 'data-testid': 'station-weather', 'data-focus': 'station-weather', tabindex: -1 },
      });
      if (known && !isAgain && !isOld(known.asked)) {
        open = { ...known, box };
        fillStation();
        return box;
      }
      // Old numbers stay until the new ones are there, as in the window on the map.
      const last = known?.asked.forecast ?? 'wait';
      const forecast = last !== 'wait' && last.ok ? last : 'wait';
      const asked: Asked = { place, forecast, at: 0, failed: false };
      open = { id, asked, box };
      void ask(asked, false);
      return box;
    },
    closePopup,
    forget() {
      source.forget();
      if (!on) grid = null;
    },
    dispose() {
      returnRoom();
      disposed = true;
      on = false;
      window.removeEventListener('online', reconnect);
      source.dispose();
      layer.remove();
    },
  };
}
