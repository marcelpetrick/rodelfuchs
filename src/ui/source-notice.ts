// SPDX-License-Identifier: GPL-3.0-or-later
// The notice at the top of the list when a download does not work (REQ-091): which data, why, what
// the page shows instead and when it tries again. The technical words stay in the sources window.
import type { Snapshot, SourceState } from '../contract/types';
import type { TextKey, Translator } from '../i18n';
import { h, icon, replaceContent } from './dom';

/** While the page is visible, it loads everything again after this time: LIMITS of src/data. */
export const REFRESH_MS = 15 * 60_000;
/** The page shows no older reading of a station: LIMITS of src/data. */
export const MAX_READING_AGE_MS = 14 * 24 * 3_600_000;

export interface NoticeData {
  tr: Translator;
  snapshot: Snapshot;
  now: Date;
  /** When the forecast of each asked place was loaded; null = the place has none. */
  forecasts: (string | null)[];
  /** False while a window covers the page: a screen reader would miss the words. */
  canSpeak: boolean;
}

export interface NoticeActions {
  retry(): void;
  details(): void;
}

export interface SourceNotice {
  /** The same element for the whole visit, so a redraw of the list never disturbs it. */
  box: HTMLElement;
  /** For a screen reader. It stands outside of the list. */
  spoken: HTMLElement;
  update(data: NoticeData): void;
  /** How many sources do not work. Offline counts none: it has its own message. */
  count(): number;
  /** The same words for a printed page without the list; null = everything works. */
  paper(): HTMLElement | null;
}

/** "page" = the load broke before any source could answer. */
type Reason = NonNullable<SourceState['error']> | 'page';

/** What the page shows although the source failed. The times are the first and the last load. */
type Instead = { kind: 'none' } | { kind: 'values' | 'partly'; from: string; to: string };

interface Failure {
  source: SourceState;
  reason: Reason;
  instead: Instead;
}

/** What the data means for a visitor, by the id of the source in the registry. */
const NAMES: Partial<Record<string, TextKey>> = {
  'tirol-ogd': 'notice.data.tyrol',
  siag: 'notice.data.southTyrol',
  geosphere: 'notice.data.austria',
  'odh-snow': 'notice.data.reports',
  'odh-sledding': 'notice.data.runs',
};

export function nameOf(tr: Translator, { id, name, provides }: SourceState): string {
  if (provides.includes('weather')) return tr.t('notice.data.weather');
  const kind = provides.includes('stations') ? 'stations' : 'destinations';
  return tr.t(NAMES[id] ?? `notice.data.${kind}`, { name });
}

/**
 * Why the source belongs in the notice; null = it does not. "isKnown" = it stands there already and
 * stays during a new try, so nothing flickers.
 */
function reasonOf(
  { error, status }: SourceState,
  { online, loading, worker }: Snapshot,
  isKnown: boolean,
): Reason | null {
  if (!online) return null;
  const isSettled = !loading || isKnown;
  // The connection is back, and the first try after it still runs.
  if (error === 'offline') return isSettled ? error : null;
  if (error !== null) return error;
  return status === 'idle' && isSettled && worker.failure ? 'page' : null;
}

function insteadOf(source: SourceState, { now, forecasts }: NoticeData): Instead {
  if (source.provides.includes('weather')) {
    // The source also counts a load that brought only a part. The forecasts know their own time.
    const times = forecasts.filter((time) => time !== null).sort();
    const [from] = times;
    const to = times.at(-1);
    if (from === undefined || to === undefined) return { kind: 'none' };
    return { kind: times.length < forecasts.length ? 'partly' : 'values', from, to };
  }
  const { lastSuccessAt, recordCount, provides } = source;
  if (lastSuccessAt === null || recordCount === 0) return { kind: 'none' };
  const age = now.getTime() - Date.parse(lastSuccessAt);
  if (provides.includes('stations') && age > MAX_READING_AGE_MS) return { kind: 'none' };
  return { kind: 'values', from: lastSuccessAt, to: lastSuccessAt };
}

/** The time alone for today, else with its day. */
function timeText(tr: Translator, iso: string, now: Date): string {
  return tr.day(iso) === tr.day(now.toISOString()) ? tr.clock(iso) : tr.dateTime(iso);
}

/** One sentence for all sources with the same reason and the same kind of result. */
function sentences(tr: Translator, failures: Failure[], now: Date): [data: string, rest: string][] {
  const groups = new Map<string, Failure[]>();
  for (const failure of failures) {
    const key = `${failure.reason}|${failure.instead.kind}`;
    groups.set(key, [...(groups.get(key) ?? []), failure]);
  }
  return [...groups.values()].map((group) => {
    const { reason, instead } = group[0] as Failure;
    const names = group.map(({ source }) => nameOf(tr, source)).join(', ');
    // ISO times in UTC sort like text.
    const times = group
      .flatMap(({ instead: shown }) => (shown.kind === 'none' ? [] : [shown.from, shown.to]))
      .sort();
    const [from, to] = [times.at(0), times.at(-1)].map((time) =>
      time === undefined ? '' : timeText(tr, time, now),
    );
    const time = from === to ? String(from) : `${from} – ${to}`;
    return [
      tr.t('notice.failed', { names }),
      `${tr.t(`notice.why.${reason}`)} ${tr.t(`notice.${instead.kind}`, { time })}`,
    ];
  });
}

/**
 * When the next refresh starts at the latest. It loads all sources. The weather can have a try of
 * its own in between, so its last try says nothing about the refresh. A later time than the longest
 * wait is from before the clock was set back: then the time is not known.
 */
function nextTry({ sources }: Snapshot, now: Date): string | null {
  const tries = sources.flatMap(({ provides, lastAttemptAt }) =>
    provides.includes('weather') || lastAttemptAt === null ? [] : [Date.parse(lastAttemptAt)],
  );
  const next = Math.max(...tries) + REFRESH_MS;
  const wait = next - now.getTime();
  return wait > 0 && wait <= REFRESH_MS ? new Date(next).toISOString() : null;
}

export function createSourceNotice(actions: NoticeActions): SourceNotice {
  const box = h('div', {
    class: 'notice source-notice',
    attrs: { 'data-testid': 'source-notice', hidden: true },
  });
  const spoken = h('p', {
    class: 'sr-only',
    attrs: { 'aria-live': 'polite', 'data-testid': 'notice-spoken' },
  });
  /** The sources in the notice. */
  let failed = new Set<string>();
  let lines: [data: string, rest: string][] = [];
  /** The words that the box shows. */
  let drawn = '';
  /** What a screen reader knows: the failed sources, "offline", or nothing. */
  let told = '';
  let lang = '';

  const wholeText = (): string => lines.map((line) => line.join(' ')).join(' ');

  function button(testid: string, label: string, click: () => void): HTMLElement {
    return h(
      'button',
      {
        class: 'button',
        attrs: { type: 'button', 'data-testid': testid, 'data-focus': testid },
        on: { click },
      },
      label,
    );
  }

  function draw(tr: Translator, next: string | null): void {
    const again = next === null ? '' : tr.t('notice.next', { time: next });
    const words = lines.length === 0 ? '' : [tr.lang, wholeText(), again].join('|');
    if (words === drawn) return;
    drawn = words;
    box.hidden = lines.length === 0;
    if (lines.length === 0) {
      replaceContent(box);
      return;
    }
    replaceContent(
      box,
      icon('warn', 18),
      h(
        'div',
        {},
        h(
          'div',
          { attrs: { 'data-testid': 'source-notice-text' } },
          ...lines.map(([data, rest]) => h('p', {}, h('strong', {}, data), ` ${rest}`)),
        ),
        h(
          'div',
          { class: 'source-notice-actions' },
          button('source-notice-retry', tr.t('weathermap.retry'), actions.retry),
          button('source-notice-details', tr.t('notice.details'), actions.details),
        ),
        again !== '' &&
          h(
            'p',
            { class: 'source-notice-next', attrs: { 'data-testid': 'source-notice-next' } },
            again,
          ),
      ),
    );
  }

  /** Only a change of the failed sources is news, and only when the load has ended. */
  function speak({ tr, snapshot: { online, loading }, canSpeak }: NoticeData): void {
    // Words in the old language would stay for ever.
    if (lang !== tr.lang) spoken.textContent = '';
    lang = tr.lang;
    const state = online ? [...failed].sort().join() : 'offline';
    if (!canSpeak || (online && loading) || state === told) return;
    told = state;
    if (!online) spoken.textContent = tr.t('app.offline');
    else spoken.textContent = lines.length === 0 ? tr.t('notice.end') : wholeText();
  }

  return {
    box,
    spoken,
    update(data) {
      const { tr, snapshot, now } = data;
      const failures = snapshot.sources.flatMap((source): Failure[] => {
        const reason = reasonOf(source, snapshot, failed.has(source.id));
        return reason === null ? [] : [{ source, reason, instead: insteadOf(source, data) }];
      });
      failed = new Set(failures.map(({ source }) => source.id));
      lines = sentences(tr, failures, now);
      const next = nextTry(snapshot, now);
      // At most 15 minutes ahead, so it needs no day, also shortly before midnight.
      draw(tr, next && tr.clock(next));
      speak(data);
    },
    count: () => failed.size,
    paper: () => (lines.length === 0 ? null : h('p', { class: 'print-only' }, wholeText())),
  };
}
