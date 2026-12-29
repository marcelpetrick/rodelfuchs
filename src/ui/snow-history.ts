// SPDX-License-Identifier: GPL-3.0-or-later
// How the measured depth of the open station changed: bars, one sentence and a list.
import type { Station } from '../contract/types';
import { isFresh, SNOW_MAX_AGE_HOURS } from '../domain';
import {
  dayHistory,
  geosphereId,
  hourHistory,
  type HistoryStep,
  type Reading,
  type SnowHistory,
} from '../domain/snow-history';
import type { TextKey, Translator } from '../i18n';
import { KEEP_MS, type LoadError } from '../map/answers';
import { createHistorySource, type HistorySpan } from '../map/snow-history-source';
import { externalLink, h, type Child } from './dom';
import { loadedText } from './forecast-view';
import { ageKey } from './format';

export interface SnowHistoryView {
  /** The section for the open station; null = its source has no history. The first call loads it. */
  station(station: Station, tr: Translator, now: Date): HTMLElement | null;
  /** Forgets the downloads. The picture that shows now stays. */
  forget(): void;
  dispose(): void;
}

const ERROR_TEXTS: Record<LoadError, TextKey> = {
  limit: 'weathermap.limit',
  offline: 'history.offline',
  failed: 'history.failed',
};
/** The drawing in its own units. The style gives it the real size. */
const STEP_WIDTH = 10;
const HEIGHT = 50;
/** A lower top would show the noise of a sensor on bare ground as a mountain. */
const LOWEST_TOP_CM = 10;

/** The open station of GeoSphere. */
interface Open {
  id: string;
  station: Station;
  tr: Translator;
  now: Date;
  box: HTMLElement;
  content: HTMLElement;
  status: HTMLElement;
  /** The last request. */
  days: HistorySpan;
  at: number;
  loading: boolean;
  error: LoadError | null;
  shown: { days: HistorySpan; readings: Reading[]; fetchedAt: number } | null;
}

const SVG = 'http://www.w3.org/2000/svg';
function svg(tag: string, attrs: Record<string, string | number>): SVGElement {
  const element = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attrs)) element.setAttribute(name, String(value));
  return element;
}

const title = (tr: Translator, days: number): HTMLElement =>
  h('h3', { attrs: { id: 'snow-history-title' } }, tr.t('history.title', { count: days }));

function sentence(tr: Translator, { newest, before }: SnowHistory): string {
  const cm = tr.number(newest.depthCm);
  if (!before) return tr.t('history.now', { cm });
  // The difference of the numbers that the page shows, so that everybody can check it.
  const diff = Math.round(newest.depthCm) - Math.round(before.depthCm);
  const word = diff === 0 ? 'same' : diff > 0 ? 'more' : 'less';
  return tr.t(`history.${word}`, { cm, diff: tr.number(Math.abs(diff)), count: before.days });
}

function chart(steps: HistoryStep[], topCm: number, label: string): SVGElement {
  const picture = svg('svg', {
    class: 'history-chart',
    viewBox: `0 0 ${steps.length * STEP_WIDTH} ${HEIGHT}`,
    preserveAspectRatio: 'none',
    role: 'img',
    'aria-label': label,
    'data-testid': 'snow-history-chart',
  });
  const scale = (HEIGHT - 2) / Math.max(LOWEST_TOP_CM, topCm);
  steps.forEach(({ depthCm }, index) => {
    // Zero is a flat line, so nobody takes it for a gap.
    const height = depthCm === null ? HEIGHT - 2 : Math.max(1, depthCm * scale);
    picture.append(
      svg('rect', {
        class: depthCm === null ? 'history-gap' : 'history-bar',
        x: index * STEP_WIDTH + 1.5,
        y: HEIGHT - 1 - height,
        width: STEP_WIDTH - 3,
        height,
      }),
    );
  });
  return picture;
}

/** The time of a reading, or only the day of a gap. */
const when = (tr: Translator, { at, depthCm }: HistoryStep): string =>
  depthCm === null ? tr.day(at) : tr.dateTime(at);

export function createSnowHistory(): SnowHistoryView {
  const source = createHistorySource();
  let open: Open | null = null;
  /** The page draws the details again with each new reading. An open list stays open. */
  let isListOpen = false;

  function list(tr: Translator, steps: HistoryStep[]): HTMLElement {
    const box = h(
      'details',
      {
        class: 'history-values',
        attrs: { open: isListOpen, 'data-testid': 'snow-history-list' },
        on: { toggle: () => (isListOpen = box.open) },
      },
      h('summary', { attrs: { 'data-focus': 'snow-history-list' } }, tr.t('history.values')),
      h(
        'ul',
        {},
        ...steps.map((step) =>
          h(
            'li',
            {},
            h('span', {}, when(tr, step)),
            h(
              'b',
              {},
              step.depthCm === null ? tr.t('station.noReading') : `${tr.number(step.depthCm)} cm`,
            ),
          ),
        ),
      ),
    );
    return box;
  }

  function words(tr: Translator, history: SnowHistory, now: Date, method: TextKey): Child[] {
    const { steps, newest, before } = history;
    const text = sentence(tr, history);
    const summary = h(
      'p',
      {},
      `${text} `,
      !isFresh(newest.at, now, SNOW_MAX_AGE_HOURS) &&
        h('span', { class: 'stale' }, tr.t(ageKey(newest.at))),
    );
    if (!before) return [summary, h('p', {}, tr.t('history.empty'))];
    const topCm = Math.max(...steps.map(({ depthCm }) => depthCm ?? 0));
    const notes = [
      topCm > 0 && tr.t('history.top', { cm: tr.number(topCm) }),
      steps.some(({ depthCm }) => depthCm === null) && tr.t('history.gap'),
      tr.t(method),
    ];
    return [
      summary,
      chart(steps, topCm, text),
      h(
        'p',
        { class: 'history-ends muted' },
        ...[steps[0], steps.at(-1)].map((step) => h('span', {}, when(tr, step as HistoryStep))),
      ),
      h('p', { class: 'muted' }, notes.filter(Boolean).join(' ')),
      list(tr, steps),
    ];
  }

  const action = (asked: Open, name: 'month' | 'retry', days: HistorySpan): HTMLElement =>
    h(
      'button',
      {
        class: 'chip',
        attrs: {
          type: 'button',
          'data-testid': `snow-history-${name}`,
          'data-focus': `snow-history-${name}`,
          'aria-disabled': asked.loading && 'true',
        },
        on: { click: () => void (asked.loading || load(asked, days)) },
      },
      asked.tr.t(name === 'month' ? 'history.month' : 'weathermap.retry'),
    );

  /** Fills the section and keeps the focus inside. */
  function draw(asked: Open): void {
    const { box, content, status, shown, station, tr, now, error, loading } = asked;
    const active = document.activeElement;
    const focused = active instanceof HTMLElement && box.contains(active) ? active : null;
    const history = shown && dayHistory(shown.readings, station, now, shown.days);
    const parts: Child[] = [
      title(tr, shown?.days ?? asked.days),
      ...(history ? words(tr, history, now, 'history.perDay') : []),
      shown && !history && h('p', {}, tr.t('history.empty')),
      shown &&
        h(
          'p',
          { class: 'provenance' },
          `${loadedText(tr, shown.fetchedAt)} · `,
          externalLink(
            station.sourceUrl,
            { attrs: { 'data-focus': 'snow-history-credit' } },
            'GeoSphere Austria, CC BY 4.0',
          ),
        ),
      shown?.days === 7 && action(asked, 'month', 30),
      error !== null && shown?.days !== 7 && action(asked, 'retry', shown?.days ?? 7),
    ];
    content.replaceChildren(...parts.filter((part): part is Node | string => Boolean(part)));
    status.textContent = loading ? tr.t('history.loading') : error ? tr.t(ERROR_TEXTS[error]) : '';
    if (!focused) return;
    const key = focused.dataset['focus'];
    const next = box.querySelector<HTMLElement>(`[data-focus="${key}"]`) ?? box;
    next.focus({ preventScroll: true });
  }

  async function load(asked: Open, days: HistorySpan): Promise<void> {
    Object.assign(asked, { days, at: asked.now.getTime(), loading: true, error: null });
    draw(asked);
    const result = await source.load(asked.id, days);
    // Another station is open now, or the page has ended.
    if (open !== asked) return;
    asked.loading = false;
    if (result.ok) asked.shown = { days, readings: result.data, fetchedAt: result.fetchedAt };
    else asked.error = result.error;
    draw(asked);
  }

  const reconnect = (): void => {
    if (open?.error === 'offline' && open.box.isConnected) void load(open, open.days);
  };
  window.addEventListener('online', reconnect);

  const section = (...children: Child[]): HTMLElement =>
    h(
      'section',
      {
        class: 'block snow-history',
        attrs: {
          'data-testid': 'snow-history',
          'data-focus': 'snow-history',
          'aria-labelledby': 'snow-history-title',
          tabindex: -1,
        },
      },
      ...children,
    );

  return {
    station(station, tr, now) {
      const id = geosphereId(station);
      if (id === null) {
        open = null;
        const history = hourHistory(station);
        if (!history) return null;
        const days = history.steps.length - 1;
        return section(
          h(
            'div',
            { class: 'history-content' },
            title(tr, days),
            ...words(tr, history, now, 'history.fromChange'),
          ),
        );
      }
      // A new box each time: moving the old one into the new details would drop the focus.
      const content = h('div', { class: 'history-content' });
      const status = h('p', {
        attrs: { role: 'status', 'data-testid': 'snow-history-status' },
      });
      const box = section(content, status);
      const fresh = { station, tr, now, box, content, status };
      if (open?.id !== id) {
        open = { ...fresh, id, days: 7, at: 0, loading: false, error: null, shown: null };
        void load(open, 7);
        return box;
      }
      // Somebody opens the station again, so an old failure does not count.
      const isAgain = open.error !== null && !open.box.isConnected;
      Object.assign(open, fresh);
      if (isAgain || now.getTime() - open.at > KEEP_MS) void load(open, open.shown?.days ?? 7);
      else draw(open);
      return box;
    },
    forget: () => source.forget(),
    dispose() {
      open = null;
      window.removeEventListener('online', reconnect);
      source.dispose();
    },
  };
}
