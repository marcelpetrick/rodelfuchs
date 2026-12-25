// SPDX-License-Identifier: GPL-3.0-or-later
// The switch of the snow map, its legend and the popup with the calculated value.
// Nothing here changes a place: the calculated depth only shows on the map (D-116).
import type { LatLon, Station } from '../contract/types';
import { distanceKm } from '../domain';
import {
  FIELD_GROUND_SHARE,
  FIELD_MIN_STATIONS,
  fieldStations,
  type FieldPoint,
} from '../domain/snow-field';
import type { TextKey, Translator } from '../i18n';
import type { MapView, PointPopup } from '../map/map-view';
import type { FieldCheck } from '../map/snow-calculator';
import { SnowLayer, type SnowAnswer } from '../map/snow-layer';
import { RAMPS, SNOW_STEPS } from '../map/snow-paint';
import { MIN_SNOW_ZOOM } from '../map/tiles';
import { h, icon, replaceContent, type Child } from './dom';
import { kmText } from './format';

export interface SnowMapData {
  tr: Translator;
  now: Date;
  on: boolean;
  stations: Station[];
  loading: boolean;
}

export interface SnowMapEvents {
  toggle(on: boolean): void;
  announce(text: string): void;
}

export interface SnowMap {
  /** Stands beside the legend. */
  button: HTMLElement;
  /** The colours, always in view while the layer is on. */
  key: HTMLElement;
  /** The part inside the legend: what the values are made of. */
  legend: HTMLElement;
  update(data: SnowMapData): void;
  /** A tap on the map, or the Enter key for its centre. */
  tap(point: LatLon, byKeyboard?: boolean): void;
  closePopup(): void;
  dispose(): void;
}

/** An answer, or that its height is still on its way. */
type Told = Omit<SnowAnswer, 'value'> & { value: SnowAnswer['value'] | 'wait' };

const REASONS: Record<Extract<Told['value'], string>, TextKey> = {
  far: 'snowmap.far',
  few: 'snowmap.few',
  high: 'snowmap.high',
  low: 'snowmap.low',
  zoom: 'snowmap.zoomIn',
  'no-height': 'snowmap.noHeight',
  wait: 'snowmap.wait',
};

/** The point that somebody asked for. Its window opens with the first answer. */
interface Asked {
  point: LatLon;
  byKeyboard: boolean;
  box: HTMLElement;
  popup: PointPopup | null;
}

/** The heights of a tile are good to about this many metres. */
const HEIGHT_STEP_M = 10;

export function createSnowMap(map: MapView, events: SnowMapEvents): SnowMap {
  let data: SnowMapData | null = null;
  let used: Station[] = [];
  let check: FieldCheck = { quality: null, leftOut: [] };
  /** Stations whose value is extremely far from that of the others. */
  let leftOut = new Set<string>();
  let on = false;
  /** The map is too far out for a value. */
  let isFar = false;
  let asked: Asked | null = null;
  /** Counts the questions. An answer to an older one does not count any more. */
  let questions = 0;

  const layer = new SnowLayer({
    createWorker: () =>
      new Worker(new URL('../map/snow-worker.ts', import.meta.url), { type: 'module' }),
    onProblem: () => {
      // The layer only works after the first update().
      events.announce((data as SnowMapData).tr.t('snowmap.heightsFailed'));
    },
  });
  const button = h('button', {
    class: 'snow-button',
    attrs: { type: 'button', 'data-testid': 'snow-map' },
    on: { click: () => events.toggle(!on) },
  });
  const key = h('div', { class: 'snow-key', attrs: { 'data-testid': 'snow-key', hidden: true } });
  const legend = h('div', {
    class: 'snow-legend',
    attrs: { 'data-testid': 'snow-legend', hidden: true },
  });

  function renderKey(tr: Translator): void {
    const colours = (): HTMLElement =>
      h(
        'div',
        { class: 'snow-scale' },
        ...SNOW_STEPS.map((from, index) => {
          const swatch = h('i', { attrs: { 'aria-hidden': 'true' } });
          // The colours have one home: the painter. The page follows its theme.
          swatch.style.setProperty('--on-light', RAMPS.light.steps[index] as string);
          swatch.style.setProperty('--on-dark', RAMPS.dark.steps[index] as string);
          const last = index === SNOW_STEPS.length - 1;
          return h('span', { class: 'snow-step' }, swatch, last ? `${from}+` : String(from));
        }),
      );
    key.replaceChildren(
      h('p', {}, tr.t('snowmap.scale')),
      // Without colours on the map, the way to them is more use than their list.
      isFar ? h('p', {}, tr.t('snowmap.zoomIn')) : colours(),
      h(
        'p',
        { class: 'snow-none' },
        h('i', { attrs: { 'aria-hidden': 'true' } }),
        tr.t('snowmap.none'),
      ),
    );
  }

  /** From when the values are, how many, and how far off the result usually is. */
  function facts(tr: Translator, loading: boolean): Child[] {
    if (used.length < FIELD_MIN_STATIONS) {
      return [h('p', {}, tr.t(loading ? 'snowmap.loading' : 'snowmap.old'))];
    }
    const { quality } = check;
    const errorCm = quality && Math.round(quality.meanCm * FIELD_GROUND_SHARE);
    const times = used.map(({ observedAt }) => Date.parse(observedAt as string));
    const timeText = (time: number): string => tr.dateTime(new Date(time).toISOString());
    return [
      h('p', {}, tr.t('snowmap.basis', { count: used.length })),
      leftOut.size > 0 && h('p', {}, tr.t('snowmap.leftOut', { count: leftOut.size })),
      errorCm !== null && h('p', {}, tr.t('snowmap.error', { cm: tr.number(errorCm) })),
      h(
        'p',
        {},
        tr.t('snowmap.times', {
          from: timeText(Math.min(...times)),
          to: timeText(Math.max(...times)),
        }),
      ),
      h('p', {}, tr.t('snowmap.bare')),
      h('p', {}, tr.t('snowmap.onlyMap')),
    ];
  }

  function render(): void {
    const { tr, loading } = data as SnowMapData;
    button.setAttribute('aria-pressed', String(on));
    button.dataset['tip'] = tr.t('snowmap.tip');
    button.replaceChildren(icon('layers', 18), tr.t('snowmap.button'));
    key.hidden = !on;
    legend.hidden = !on;
    if (!on) return;
    renderKey(tr);
    replaceContent(legend, h('h3', {}, tr.t('snowmap.button')), ...facts(tr, loading));
  }

  /** The station in use that is closest to a point. */
  function nearest(point: LatLon): { station: Station; km: number } | null {
    return used.reduce<{ station: Station; km: number } | null>((best, station) => {
      const km = distanceKm(point, station.location);
      return best === null || km < best.km ? { station, km } : best;
    }, null);
  }

  function reason(value: Extract<Told['value'], string>, loading: boolean): TextKey {
    // The missing stations may be the ones that are still on their way.
    return loading && (value === 'far' || value === 'few') ? 'snowmap.loading' : REASONS[value];
  }

  function content(point: LatLon, { heightM, value }: Told): Child[] {
    const { tr, loading } = data as SnowMapData;
    const known = typeof value === 'object';
    const near = value === 'zoom' ? null : nearest(point);
    return [
      h(
        'strong',
        {},
        known
          ? tr.t('snowmap.value', { cm: tr.number(Math.round(value.depthCm)) })
          : tr.t('snowmap.noValue'),
      ),
      !known && h('p', {}, tr.t(reason(value, loading))),
      heightM !== null &&
        h(
          'p',
          {},
          tr.t('snowmap.ground', {
            m: tr.number(Math.round(heightM / HEIGHT_STEP_M) * HEIGHT_STEP_M),
          }),
        ),
      near &&
        h(
          'p',
          {},
          tr.t('snowmap.nearest', {
            name: near.station.name,
            cm: tr.number(near.station.depthCm as number),
            m: tr.number(near.station.location.elevationM as number),
            km: kmText(tr, near.km),
          }),
        ),
    ];
  }

  /** Opens the window with an answer, or changes the open one. A closed window stays closed. */
  function tell(to: Asked, answer: Told): void {
    const { point, box, byKeyboard, popup } = to;
    if (popup && !popup.isOpen()) return;
    box.replaceChildren(...content(point, answer).filter((child) => child instanceof Node));
    if (popup) popup.resize();
    else to.popup = map.popup(point, box, (data as SnowMapData).tr.t('app.close'), byKeyboard);
  }

  function ask(about: Asked): void {
    questions += 1;
    const question = questions;
    const answered = (answer: Told | null): void => {
      if (question === questions && answer) tell(about, answer);
    };
    void layer.ask(about.point, () => answered({ heightM: null, value: 'wait' })).then(answered);
  }

  /** The answer for the open window may have changed. */
  function askAgain(): void {
    if (asked?.popup?.isOpen()) ask(asked);
  }

  function closePopup(): void {
    questions += 1;
    asked = null;
    map.closePopup();
  }

  function followZoom(): void {
    const before = isFar;
    isFar = map.view().zoom < MIN_SNOW_ZOOM;
    if (!on || isFar === before) return;
    render();
    askAgain();
  }
  followZoom();
  map.map.on('zoomend', followZoom);

  return {
    button,
    key,
    legend,
    update(next) {
      if (data && data.tr !== next.tr) closePopup();
      const hasLoaded = data?.loading === true && !next.loading;
      data = next;
      if (next.on !== on) {
        on = next.on;
        if (on) layer.addTo(map.map);
        else {
          layer.remove();
          closePopup();
        }
      }
      const stations = on ? fieldStations(next.stations, next.now) : [];
      const use = (): void => {
        used = stations.filter(({ id }) => !leftOut.has(id));
        render();
      };
      use();
      if (!on) return;
      const points = stations.map(
        ({ location: { lat, lon, elevationM }, depthCm }): FieldPoint => ({
          lat,
          lon,
          heightM: elevationM as number,
          depthCm: depthCm as number,
        }),
      );
      void layer.update(points).then((result) => {
        if (data !== next) return;
        if (result !== check) {
          check = result;
          leftOut = new Set(result.leftOut.map((index) => (stations[index] as Station).id));
          use();
        } else if (!hasLoaded) return;
        askAgain();
      });
    },
    tap(point, byKeyboard = false) {
      if (!on) return;
      const box = h('div', {
        class: 'snow-popup',
        attrs: { 'data-testid': 'snow-popup', tabindex: -1, 'aria-live': 'polite' },
      });
      asked = { point, byKeyboard, box, popup: null };
      ask(asked);
    },
    closePopup,
    dispose() {
      questions += 1;
      map.map.off('zoomend', followZoom);
      on = false;
      layer.remove();
    },
  };
}
