// SPDX-License-Identifier: GPL-3.0-or-later
// What the forecast says about gusts and thaw, and who warns officially in the region of a place.
// Both are hints about the weather. Neither says that a place is safe or dangerous.
import type { Country, Destination, SnowEstimate, UiLang, Weather } from '../contract/types';
import { dayWindow, type DayRain } from './sort';

/** The lowest level at which the DWD, the German weather service, warns of gusts. */
export const STRONG_GUST_KMH = 50;
/**
 * One hour just above 0 °C is normal at noon on a sunny day, and a model is easily wrong by a
 * degree. Three hours with 2 °C or more are clearly warm. This rule is our own choice.
 */
export const THAW_C = 2;
export const THAW_HOURS = 3;
/** Less than this is as good as bare ground: there is no snow that could get wet. */
const SNOW_ON_GROUND_CM = 1;

export interface DayWarnings {
  day: DayRain['day'];
  /** The highest known gust when it is strong. null = nothing to point out, or unknown. */
  gustKmh: number | null;
  /** False also means unknown, so the page never says "no thaw". */
  thaw: boolean;
}

/**
 * Gusts and thaw in the hours that also count for the rain of the day. A missing hour does not
 * hide a warning: the hours that are known are enough for it.
 */
export function dayWarnings(
  weather: Weather,
  snow: Pick<SnowEstimate, 'depthCm' | 'stale'>,
  now: Date,
): DayWarnings {
  const { start, end, day } = dayWindow(now);
  const hours = weather.hourly.filter(({ time }) => {
    const at = Date.parse(time);
    // The gust at 10:00 is the highest one of the hour before.
    return at > start && at <= end;
  });
  // Wet snow stays wet, but a gust that is over is no reason to stay at home.
  const ahead = hours.filter(({ time }) => Date.parse(time) > now.getTime());
  const highest = Math.max(...ahead.flatMap(({ gustKmh }) => gustKmh ?? []));
  const warm = hours.filter(({ temperatureC }) => temperatureC !== null && temperatureC >= THAW_C);
  const hasSnow = !snow.stale && snow.depthCm !== null && snow.depthCm >= SNOW_ON_GROUND_CM;
  return {
    day,
    gustKmh: highest >= STRONG_GUST_KMH ? highest : null,
    thaw: hasSnow && warm.length >= THAW_HOURS,
  };
}

export interface Authority {
  name: string;
  url: string;
}

export interface OfficialWarnings {
  /** null = the region is not known, so there is no link. */
  avalanche: Authority | null;
  weather: Authority | null;
}

/** The page of an authority for German readers and the one for everybody else. */
interface Pages {
  de: Authority;
  other: Authority;
}
const samePage = (name: string, url: string): Pages => ({
  de: { name, url },
  other: { name, url },
});

const DWD = samePage(
  'Deutscher Wetterdienst',
  'https://www.dwd.de/DE/wetter/warnungen/warnWetter_node.html',
);
const GEOSPHERE = samePage('GeoSphere Austria', 'https://warnungen.zamg.at/');
const SOUTH_TYROL_WEATHER: Pages = {
  de: { name: 'Landeswetterdienst Südtirol', url: 'https://wetter.provinz.bz.it/' },
  other: { name: 'Weather Service South Tyrol', url: 'https://weather.provinz.bz.it/' },
};
const BAVARIA_AVALANCHE = samePage(
  'Lawinenwarndienst Bayern',
  'https://lawinenwarndienst.bayern.de/',
);
const SALZBURG_AVALANCHE = samePage('Lawinenwarndienst Salzburg', 'https://lawine.salzburg.at/');
/** One service for Tyrol, South Tyrol and Trentino. */
const EUREGIO_AVALANCHE: Pages = {
  de: { name: 'Lawinen.report', url: 'https://lawinen.report/' },
  other: { name: 'Avalanche.report', url: 'https://avalanche.report/' },
};

/** These services warn for the whole country. */
const NATIONAL_WEATHER: Record<Exclude<Country, 'IT'>, Pages> = { DE: DWD, AT: GEOSPHERE };

interface Area {
  country: Country;
  avalanche: Pages;
  /** The regions of the checked places and the districts of the runs from OpenStreetMap. */
  names: string[];
}

/**
 * A region that is missing here gets no avalanche link. That is right for the lowland around
 * Munich, where no avalanche service warns. A test looks up every place we have.
 */
const AREAS: Area[] = [
  {
    country: 'DE',
    avalanche: BAVARIA_AVALANCHE,
    names: [
      'Allgäu',
      'Berchtesgaden',
      'Chiemgau',
      'Inntal',
      'Isarwinkel',
      'Pfaffenwinkel',
      'Schliersee',
      'Tegernsee',
      'Tölzer Land',
      'Werdenfelser Land',
      'Zugspitze',
      'Landkreis Berchtesgadener Land',
      'Landkreis Garmisch-Partenkirchen',
      'Landkreis Miesbach',
      'Landkreis Oberallgäu',
      'Landkreis Ostallgäu',
      'Landkreis Rosenheim',
      'Landkreis Traunstein',
      'Landkreis Weilheim-Schongau',
    ],
  },
  {
    country: 'AT',
    avalanche: EUREGIO_AVALANCHE,
    names: [
      'Achensee',
      'Hall-Wattens',
      'Innsbruck',
      'Kitzbüheler Alpen',
      'Kufsteinerland',
      'Sellraintal',
      'Stubaital',
      'Wilder Kaiser',
      'Zillertal',
      'Bezirk Imst',
      'Bezirk Innsbruck-Land',
      'Bezirk Kitzbühel',
      'Bezirk Kufstein',
      'Bezirk Reutte',
      'Bezirk Schwaz',
    ],
  },
  {
    country: 'AT',
    avalanche: SALZBURG_AVALANCHE,
    names: ['Pinzgau', 'Bezirk Zell am See'],
  },
];

const SOUTH_TYROL = 'Südtirol';
const LIVE_ID = 'odh:';

/**
 * The region of a live run is its tourist association in South Tyrol. When the source names none,
 * the data layer writes "Südtirol", but such a run can also be in Switzerland: that is not known.
 */
const isInSouthTyrol = (id: string, region: string): boolean =>
  id.startsWith(LIVE_ID) !== (region === SOUTH_TYROL);

function pagesFor({ id, country, region }: Destination): [Pages?, Pages?] {
  // A run from OpenStreetMap names its village first: "Sachrang, Landkreis Rosenheim".
  const name = region.normalize('NFC').replace(/^.*, /, '');
  if (country === 'IT') {
    return isInSouthTyrol(id, name) ? [EUREGIO_AVALANCHE, SOUTH_TYROL_WEATHER] : [];
  }
  const area = AREAS.find((entry) => entry.country === country && entry.names.includes(name));
  return [area?.avalanche, NATIONAL_WEATHER[country]];
}

/** The authorities that warn in the region of the place. Coordinates are never used to guess it. */
export function officialWarnings(place: Destination, lang: UiLang): OfficialWarnings {
  const [avalanche, weather] = pagesFor(place).map(
    (pages) => pages?.[lang === 'de' ? 'de' : 'other'],
  );
  return { avalanche: avalanche ?? null, weather: weather ?? null };
}
