// SPDX-License-Identifier: GPL-3.0-or-later
import type { Snapshot, SourceState, Trip } from '../contract/types';
import { isFresh, isTariffFresh, WEATHER_MAX_AGE_HOURS } from '../domain';
import type { TextKey, Translator } from '../i18n';
import { ALL_HEIGHT_CREDITS } from '../map/height-credits';
import { externalLink, h, icon, type Child } from './dom';
import {
  ageKey,
  depthText,
  directionsUrl,
  kmText,
  priceText,
  weatherView,
  WEBSITE_TEXT,
} from './format';
import { statusBadge } from './list';
import { RELEASES } from './releases';

const REPOSITORY = 'https://github.com/marcelpetrick/rodelfuchs';

/** Software in the delivered page. */
const COMPONENTS = [
  { name: 'Leaflet 1.9.4', licence: 'BSD-2-Clause', url: 'https://leafletjs.com/' },
  {
    name: 'Leaflet.markercluster 2.0.0',
    licence: 'MIT',
    url: 'https://github.com/Leaflet/Leaflet.markercluster',
  },
] as const;

function sourceItem(tr: Translator, source: SourceState): HTMLElement {
  return h(
    'li',
    {
      class: `source-item state-${source.status}`,
      attrs: {
        'data-testid': 'source',
        'data-status': source.status,
        'data-count': String(source.recordCount),
      },
    },
    h(
      'div',
      { class: 'source-head' },
      externalLink(source.url, { attrs: { 'data-focus': source.id } }, source.name) ??
        h('span', {}, source.name),
      h('span', { class: 'pill' }, tr.t(`sources.status.${source.status}`)),
    ),
    h(
      'p',
      {},
      [
        tr.t('sources.records', { count: tr.number(source.recordCount) }),
        source.lastSuccessAt
          ? tr.t('sources.last', { time: tr.dateTime(source.lastSuccessAt) })
          : tr.t('sources.never'),
        source.fromCache && tr.t('sources.cache'),
      ]
        .filter(Boolean)
        .join(' · '),
    ),
    source.error && h('p', { class: 'warning' }, tr.t(`sources.error.${source.error}`)),
    h(
      'p',
      { class: 'muted' },
      source.attribution,
      ' · ',
      externalLink(
        source.licenceUrl,
        { attrs: { 'data-focus': `${source.id}-licence` } },
        tr.t('sources.licence', { name: source.licence }),
      ) ?? tr.t('sources.licence', { name: source.licence }),
    ),
  );
}

export function renderSources(
  tr: Translator,
  snapshot: Snapshot,
  error: string | null = null,
): Child[] {
  const { worker, sources } = snapshot;
  const run =
    worker.lastRunMs === null
      ? tr.t('worker.noRun')
      : tr.t('worker.run', { ms: tr.number(worker.lastRunMs) });
  return [
    h('p', {}, tr.t('sources.intro')),
    sources.length === 0
      ? h('p', { class: 'muted' }, tr.t('sources.none'))
      : h('ul', { class: 'source-list' }, ...sources.map((source) => sourceItem(tr, source))),
    h('h3', {}, tr.t('sources.technical')),
    h(
      'p',
      {
        class: `worker worker-${worker.mode}`,
        attrs: {
          'data-testid': 'worker-state',
          'data-mode': worker.mode,
          'data-messages': String(worker.messages),
        },
      },
      icon(worker.mode === 'worker' ? 'check' : 'warn', 16),
      h('strong', {}, tr.t(worker.mode === 'worker' ? 'worker.active' : 'worker.fallback')),
      ` · ${tr.t('worker.messages', { count: tr.number(worker.messages) })} · ${run}`,
    ),
    error !== null &&
      h(
        'p',
        { class: 'muted', attrs: { 'data-testid': 'last-error' } },
        tr.t('sources.lastError', { error }),
      ),
  ];
}

export function renderAbout(tr: Translator, sources: SourceState[]): Child[] {
  const link = (url: string, text: string, testid?: string): HTMLElement =>
    h('li', {}, externalLink(url, { attrs: { 'data-testid': testid } }, text));
  const ownFile = (href: string, text: string, testid: string): HTMLElement =>
    h(
      'li',
      {},
      h('a', { attrs: { href, target: '_blank', rel: 'noopener', 'data-testid': testid } }, text),
    );
  const part = (title: TextKey, ...children: Child[]): HTMLElement =>
    h('section', { class: 'block' }, h('h3', {}, tr.t(title)), ...children);
  const commit = __APP_COMMIT__;
  // The release notes exist only in German and English.
  const notesLang = tr.lang === 'de' ? 'de' : 'en';
  return [
    h('img', {
      class: 'about-hero',
      attrs: { src: './hero.svg', alt: tr.t('about.heroAlt'), width: 1200, height: 500 },
    }),
    h('p', {}, tr.t('about.intro')),
    part('about.limits', h('p', {}, tr.t('about.limitsText'))),
    h(
      'ul',
      { class: 'link-list' },
      link(
        `${REPOSITORY}/releases/tag/v${__APP_VERSION__}`,
        `${tr.t('about.version', { version: __APP_VERSION__ })}${tr.t('text.colon')}${tr.t('about.release')}`,
        'about-release',
      ),
      link(
        `${REPOSITORY}/commit/${commit}`,
        tr.t('about.commit', { commit: commit.slice(0, 7) }),
        'about-commit',
      ),
      link(`${REPOSITORY}/blob/main/docs/timeline.md`, tr.t('about.timeline'), 'about-timeline'),
      ownFile('./sbom.spdx.json', `${tr.t('about.sbom')}${tr.t('text.colon')}SPDX`, 'about-sbom'),
      ownFile(
        './sbom.cdx.json',
        `${tr.t('about.sbom')}${tr.t('text.colon')}CycloneDX`,
        'about-sbom-cyclonedx',
      ),
      link(
        `${REPOSITORY}/issues/new?template=missing-place.yml`,
        tr.t('about.missingPlace'),
        'about-missing',
      ),
    ),
    part('about.privacy', h('p', {}, tr.t('about.privacyText'))),
    part(
      'about.new',
      ...RELEASES.flatMap((release) => [
        h('h4', {}, release.version),
        h(
          'ul',
          {
            attrs: {
              'data-testid': 'release-notes',
              lang: notesLang === tr.lang ? null : notesLang,
            },
          },
          ...release.notes[notesLang].map((note) => h('li', {}, note)),
        ),
      ]),
    ),
    h('img', {
      class: 'about-scene',
      attrs: {
        src: './scene.svg',
        alt: tr.t('about.sceneAlt'),
        width: 800,
        height: 450,
        loading: 'lazy',
      },
    }),
    part(
      'sources.title',
      h(
        'ul',
        { class: 'link-list' },
        link('https://www.openstreetmap.org/copyright', '© OpenStreetMap (ODbL)'),
        h(
          'li',
          {},
          ...ALL_HEIGHT_CREDITS.flatMap(({ text, url }, index) => [
            index > 0 && ' · ',
            url ? externalLink(url, {}, text) : text,
          ]),
        ),
        ...sources.map((source) => {
          const text = `${source.name} (${source.licence})`;
          return h('li', {}, externalLink(source.url, {}, text) ?? text);
        }),
      ),
      h('p', { class: 'muted' }, tr.t('about.changed')),
      h('p', { class: 'muted' }, tr.t('about.heights')),
    ),
    part(
      'about.components',
      h(
        'ul',
        { class: 'link-list' },
        ...COMPONENTS.map(({ name, licence, url }) => link(url, `${name} (${licence})`)),
        h(
          'li',
          {},
          h(
            'a',
            {
              attrs: {
                href: './third-party.txt',
                target: '_blank',
                rel: 'noopener',
                'data-testid': 'about-third-party',
              },
            },
            tr.t('about.thirdParty'),
          ),
        ),
      ),
      h('p', { class: 'muted' }, tr.t('about.licence')),
    ),
  ];
}

const HELP: [Parameters<typeof icon>[0], TextKey, TextKey][] = [
  ['filter', 'tool.filters', 'tool.filters.tip'],
  ['ruler', 'tool.distance', 'tool.distance.tip'],
  ['flake', 'tool.snowfall', 'tool.snowfall.tip'],
  ['legend', 'legend.title', 'legend.tip'],
  ['layers', 'snowmap.button', 'snowmap.tip'],
  ['rain', 'weathermap.button', 'weathermap.tip'],
  ['fit', 'tool.fit', 'tool.fit.tip'],
  ['home', 'tool.home', 'tool.home.tip'],
  ['refresh', 'tool.refresh', 'tool.refresh.tip'],
  ['database', 'tool.sources', 'tool.sources.tip'],
  ['share', 'tool.share', 'tool.share.tip'],
  ['print', 'tool.print', 'tool.print.tip'],
  ['info', 'tool.about', 'tool.about.tip'],
];

export function renderHelp(tr: Translator): Child[] {
  return [
    h('h3', {}, tr.t('help.steps')),
    h(
      'ol',
      {},
      ...(['help.step1', 'help.step2', 'help.step3'] as const).map((key) => h('li', {}, tr.t(key))),
    ),
    h('h3', {}, tr.t('help.controls')),
    h(
      'dl',
      { class: 'help-list' },
      ...HELP.map(([name, label, tip]) =>
        h('div', {}, h('dt', {}, icon(name), tr.t(label)), h('dd', {}, tr.t(tip))),
      ),
    ),
    h('h3', {}, tr.t('help.keyboard')),
    h('p', {}, tr.t('help.keyboardText')),
  ];
}

export function renderCompare(tr: Translator, trips: Trip[], now = new Date()): Child[] {
  const tag = (key: TextKey): HTMLElement => h('span', { class: 'stale' }, tr.t(key));
  const row = (title: string, cell: (trip: Trip) => Child): HTMLElement =>
    h(
      'tr',
      {},
      h('th', { attrs: { scope: 'row' } }, title),
      ...trips.map((trip) => h('td', {}, cell(trip))),
    );
  return [
    h(
      'div',
      {
        class: 'table-scroll',
        attrs: { tabindex: 0, role: 'region', 'aria-label': tr.t('compare.title') },
      },
      h(
        'table',
        {},
        h(
          'thead',
          {},
          h(
            'tr',
            {},
            h('td', {}),
            ...trips.map((trip) => h('th', { attrs: { scope: 'col' } }, trip.destination.name)),
          ),
        ),
        h(
          'tbody',
          {},
          row(tr.t('snow.title'), (trip) =>
            h(
              'span',
              {},
              h('strong', {}, depthText(tr, trip.snow.depthCm, trip.snow.evidence)),
              h('small', {}, tr.t(`evidence.${trip.snow.evidence}`)),
              trip.snow.stale && tag(ageKey(trip.snow.observedAt)),
            ),
          ),
          row(tr.t('status.title'), (trip) => statusBadge(tr, trip)),
          row(tr.t('price.title'), (trip) =>
            h(
              'span',
              {},
              priceText(tr, trip),
              trip.price.kind !== 'unknown' &&
                !isTariffFresh(trip.destination, now) &&
                tag('time.stale'),
            ),
          ),
          row(tr.t('tool.distance'), (trip) => `${kmText(tr, trip.distanceKm)} km`),
          row(tr.t('compare.temperature'), (trip) => {
            if (!trip.weather) return tr.t('card.noWeather');
            const { temperatureC, weatherCode } = trip.weather.current;
            const word = tr.t(weatherView(weatherCode).key);
            return h(
              'span',
              {},
              temperatureC === null ? word : `${tr.temperature(temperatureC)}, ${word}`,
              !isFresh(trip.weather.fetchedAt, now, WEATHER_MAX_AGE_HOURS) && tag('time.stale'),
            );
          }),
          row(tr.t('detail.length'), ({ destination: { lengthM } }) =>
            lengthM === null ? '?' : `${tr.number(lengthM)} m`,
          ),
          row(tr.t('detail.access'), (trip) => tr.t(`access.${trip.destination.access}`)),
          row(tr.t('compare.link'), (trip) =>
            externalLink(
              trip.destination.website,
              {},
              tr.t(WEBSITE_TEXT[trip.destination.category]),
            ),
          ),
          row(tr.t('detail.directions'), ({ destination }) =>
            externalLink(
              directionsUrl(destination.parking ?? destination.location),
              {},
              tr.t('detail.directions'),
            ),
          ),
        ),
      ),
    ),
  ];
}
