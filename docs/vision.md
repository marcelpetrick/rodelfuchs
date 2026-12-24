# RodelFuchs — Project Vision

**Project name:** RodelFuchs  
**Repository:** `rodelfuchs`  
**Specification:** `RodelFuchs Vision.md`  
**Deployment:** GitHub Pages

The project name RodelFuchs is confirmed. Use it consistently in the UI, documentation, repository metadata and fox mascot branding. This consolidated specification supersedes earlier naming proposals.

## 1. Purpose and origin

Create a public, mobile-friendly map for families planning sledding excursions south of Munich towards the Alps. The original research on 24 December 2026 requested ten child-friendly destinations, at least 20 cm of snow on the ground, permission to bring personal sleds, a geographic overview, current opening status, and the total cost for two adults and two children under ten. The follow-up PDF added clickable operator and navigation links. Replace this manual research workflow with a continuously updated, transparent information service.

The initial geographic focus is Upper Bavaria, Allgäu and Tyrol; South Tyrol is an optional extension. Munich is the default origin; Trudering can be selected as an origin preset. Prefer destinations within roughly two hours by car, but allow longer trips. Support both short free sledding hills and official natural sledding trails, distinguishing them clearly. Do not assume a ski resort permits sledding on its pistes.

## 2. User experience

- Open the GitHub Pages URL without login, installation, API credentials or payment.
- Show a responsive interactive map centered on Munich and the northern Alps, with an adjacent destination list on desktop and a collapsible list on mobile.
- Display snow depth directly on each marker (e.g. `35 cm`); use `~35 cm` for estimates and `?` for missing values. A marker outline and icon indicate open, closed, partially open or unknown status; do not rely on color alone.
- Clicking a marker selects its destination and displays a compact popup with snow depth, measurement location and time, operating status, family price, walking ascent, trail length, child suitability, own-sled permission and source links. Provide a prominent **Official website** link opening the operator's page in a new tab, plus a navigation link. Also provide a direct website link on the marker popup so users need no additional navigation within the app.
- Default filter: at least 20 cm of confirmed snow at the sledding location, currently open, own sleds permitted, family suitable. Show unverified candidates separately through an explicit toggle; do not silently relax the threshold when fewer than ten qualify.
- Filters: minimum snow depth, evidence quality, open status, maximum family price, distance from origin, country, short hill versus long trail, lift versus walking ascent, age suitability and own-sled permission.
- Family calculator: default two adults and two children aged 6 and 9 (editable ages or birth years). Distinguish single ascent, day pass and free access. Include compulsory parking, tolls and lift tickets where known; exclude rental by default. Display ranges or incomplete totals when necessary. Do not equate missing prices with zero.
- Sort by distance, price, snow depth or freshness. Distances are straight-line estimates unless a routing provider supplies driving distance/time. Provide external driving directions.
- Use a modern light-mode design, restrained palette, accessible typography, responsive layouts, marker clustering where useful and a clear legend. German UI first, English optional. Use metric units and EUR.
- Display last successful update, per-field timestamps and a visible stale-data warning. A refresh button fetches upstream browser-compatible sources again, respecting cache and rate limits.

## 3. Architecture

Static TypeScript application using Vite, Leaflet and OpenStreetMap-compatible raster tiles. A small framework is optional; vanilla TypeScript is sufficient for MVP. TypeScript collectors run in visitors’ browsers using public CORS-enabled APIs. Publish the frontend, source registry and optional static fallback data through GitHub Pages. GitHub Actions builds and tests the application; scheduled data collection is not required for the browser-only MVP. No dedicated server, database, login or visitor API key is required.

```mermaid
flowchart LR
  A[Public CORS-enabled APIs] --> B[Browser TypeScript adapters]
  C[Curated destination registry] --> B
  B --> D[Normalize and validate]
  D --> E[In-memory data and local cache]
  E --> F[Browser application]
  F --> G[Leaflet map and family calculator]
  H[OSM-compatible tile provider] --> G
  G --> I[Operator and navigation links]
```

Use a configurable tile URL and attribution. For low-volume usage, standard OSM tiles may be suitable subject to their usage policy; do not bulk download, prefetch or implement offline tile caching. For higher traffic select a compliant provider with appropriate quotas. Keep attribution visible. References: https://leafletjs.com/ ; https://operations.osmfoundation.org/policies/tiles/ ; https://www.openstreetmap.org/copyright ; https://docs.github.com/en/pages ; https://vite.dev/guide/static-deploy.html . These are implementation references, not claims that a provider has approved this project.

## 4. Research and collection methodology

The manual research compared operator snow reports, official sledding status, tourism pages, weather station observations, tariffs and map locations. It found that ski-area snow depth, natural ground snow and actual sledding-trail conditions differ significantly. Preserve this distinction in the automated system.

For each destination curate its official website, trail and parking coordinates, status page, snow source and tariff source. Prefer documented public APIs, structured feeds and official HTML. Parse permitted CORS-enabled HTML with DOMParser where needed; browser automation is outside the runtime architecture. Do not bypass authentication, access controls or anti-bot mechanisms. Check terms, robots guidance, rate limits and data reuse rights. Store factual extracted values, not copied articles or images. If a source cannot be collected legitimately, provide a link and mark the field unknown or maintain it manually.

Snow evidence priority: direct sledding-hang measurement; official trail-specific report; nearby ground-snow station with elevation and distance; regional resort valley/mountain report; modeled snow depth. Consider DWD, GeoSphere Austria, regional avalanche/weather services and Open-Meteo (https://open-meteo.com/) as potential sources, subject to validation of coverage, terms and data definitions. Modeled snow depth is not a direct measurement. Never use snowfall totals, snow water equivalent or piste snow as interchangeable with ground depth. Never infer opening solely from snow depth or lift operating hours.

Use operator-reported trail status, explicit opening hours and temporary closures. Distinguish `open`, `closed`, `partial`, `unknown` and `scheduled`; record applicable date/time and Europe/Berlin local time (Italy and Austria share this time zone offset). Do not carry yesterday's open status forward as current. Report free access only with supporting evidence. Record price validity, currency, tariff age rules, birth-year rules, family discounts, required lift rides and parking/road fees. Treat conflicting sources as conflicts, preferring current trail-specific official information and retaining provenance.

## 5. Initial destination registry and historical research snapshot

The following is a historical seed dataset from the 24 December 2026 research/PDF, **not current verified information**. All snow values are regional or reference values, not direct measurements at the sledding hill. Revalidate every URL, coordinate, tariff, permission and status before publishing as live data. The Spitzingsattel is a trailhead for Firstalm, not a proven separate sledding destination; model it as an access point unless an independent hill is verified. Expand the registry to at least ten distinct verified locations; do not fabricate qualifying destinations.

| Destination | Historical snow | Historical family cost | Historical status / notes | Official or research source |
|---|---|---|---|---|
| Obere Firstalm, Spitzingsee | 50–60 cm regional | €8–11 parking; no separate fee identified | 2.5 km; 45 min ascent; temporarily closed after afternoon preparation began | [Operator](https://mondscheinrodeln.de/) |
| Spitzingsattel, Schliersee | 50–60 cm regional | €8–11 parking | Trailhead; separate hill not verified | [Parking](https://www.spitzingsee-schliersee.de/parkplatz-spitzingsattel/) |
| Siblialm / Sutten, Rottach-Egern | 50–60 cm regional | Toll/parking unknown | Closed in prior research | [Parking/operator](https://www.alpenbahnen-spitzingsee.de/de/parken.html) |
| Zugspitzplatt, Grainau | 124 cm mountain | €187 online / €202 ticket office | Short family hill; lift required; status unconfirmed; under six historically free | [Sledding](https://zugspitze.de/de/Unsere-Bergwelten/Winter/Rodeln), [tariffs](https://zugspitze.de/tarife) |
| Oberjoch / Buchelalpe | 50–70 cm regional | Parking unknown | Approx. 1 h ascent; status unconfirmed | [Tourism](https://www.oberjoch.info/wintererlebnisse/rodeln/) |
| Ofterschwang | 40–60 cm regional | €102.40 day pass | 1 km trail; status unconfirmed | [Trail](https://www.go-ofterschwang.de/rodelbahn.html), [tariffs](https://go-ofterschwang.de/preise-betriebszeiten-winter.html) |
| Kühtai, Austria | 64–92 cm regional | No trail fee identified; parking unknown | 1.4 km easy replacement trail reported open | [Operator](https://www.kuehtai.info/winter/abseits-der-pisten/rodeln/) |
| Pinnisweg, Stubai | ~37 cm reference | Unknown | Local snow and status unconfirmed | [Tourism](https://www.stubai.at/) |
| Allrissalm, Pflersch, Italy | ~37 cm reference | Parking unknown | 3.1 km; approx. 1 h ascent; status unconfirmed | [Tourism](https://www.sterzing-ratschings.com/de/aktiv-genuss/skiurlaub/skihuetten/13-allriss-alm.html) |
| Ladurns, Pflersch, Italy | ~37 cm reference | €34–58 single ascent / €82–140 day | 6.5 km; status unconfirmed; historical child birth-year discount | [Tariff research URL — legacy path, revalidate](https://www.ladurns.it/de/winter/preise-wintersaison-202122) |

Additional historical snow source: [Spitzingsee snow report](https://sdds4.intermaps.com/alpenplus/detail_spitzingsee.aspx). Previously excluded due to closure or insufficient reported snow: Wallberg, Lenggries, Sudelfeld, Balderschwang, Mittenwald, Eibsee, Oberammergau and Garmisch valley. Include these in future monitoring if independently verified as appropriate sledding destinations. The original research could not establish ten open locations with 20 cm directly at the hill.

## 6. Data model

Use JSON Schema plus TypeScript types (e.g. Zod). Separate static registry, observations and calculated prices. Use stable IDs and WGS84 coordinates; verify trail start, trail end and parking separately. A destination can have multiple access points and trails.

```ts
type Evidence = 'direct' | 'trail-report' | 'station' | 'resort' | 'model' | 'unknown';
type Status = 'open' | 'closed' | 'partial' | 'scheduled' | 'unknown';
type Observation<T> = {
  value: T | null;
  sourceUrl: string;
  observedAt: string | null; // ISO 8601 with offset
  fetchedAt: string;
  validUntil: string | null;
  evidence: Evidence;
  notes?: string;
};
interface Destination {
  id: string;
  name: string;
  country: 'DE' | 'AT' | 'IT';
  website: string;
  location: { lat: number; lon: number; elevationM?: number };
  parking?: { lat: number; lon: number; name: string };
  kind: 'hill' | 'trail';
  lengthM?: number;
  ascentMinutes?: number;
  difficulty: 'easy' | 'moderate' | 'hard' | 'unknown';
  ownSledAllowed: Observation<boolean>;
  familySuitable: Observation<boolean>;
  snow: Observation<{ depthCm: number; location: string; elevationM?: number; distanceToTrailM?: number }>;
  status: Observation<Status>;
  tariffs: Observation<Tariff[]>;
}
interface Tariff {
  product: 'single-ascent' | 'day-pass' | 'entry' | 'parking' | 'toll';
  amountCents: number;
  currency: 'EUR';
  unit: 'person' | 'vehicle' | 'family';
  minAge?: number;
  maxAge?: number;
  minBirthYear?: number;
  maxBirthYear?: number;
  required: boolean;
  conditions?: string;
}
```

Extend the schema for family bundles, accompanied-child rules, tariff validity dates, status scope, alternative observations and source errors. Store integer cents; price calculation must select a valid combination, not add mutually exclusive tickets. Use null for unknown, never sentinel zero. Preserve raw factual observations where permitted for debugging and auditing.

## 7. Updates and reliability

- Fetch live sources on page load and periodically while visible; proposed refresh interval 15 minutes, subject to provider quotas and observation cadence.
- Collect sources with bounded concurrency, timeout, retries/backoff and conditional HTTP requests when supported. Isolate adapter failures. Validate all records and coordinate ranges before publishing.
- Optionally ship `data/latest.json` as a static fallback with schema version, generated timestamp, per-source success/failure metadata and last successful observations. Keep the last known good data on failures, visibly marked stale. Do not overwrite good values with parser errors or fabricated values.
- Proposed freshness limits: status 6 hours, snow 24 hours, tariffs 30 days or earlier explicit expiry. These are configurable product defaults, not source guarantees. Unknown observation timestamps cannot satisfy strict freshness requirements.
- The frontend periodically revalidates upstream API data while open; distinguish request time from observation time.
- Display failure summary and source provenance; use GitHub Actions logs and workflow status for maintenance. No personal data collection, analytics or location permission by default. Optional geolocation requires explicit browser permission; process it locally.

## 8. Repository structure

```text
vision.md
README.md
LICENSE
package.json
package-lock.json
tsconfig.json
vite.config.ts
src/
  map/
  filters/
  pricing/
  data/
  ui/
collectors/
  adapters/
  normalize/
  run.ts
registry/destinations.json
schemas/
public/data/latest.json
tests/
  fixtures/
  unit/
  integration/
  e2e/
docs/
  architecture.md
  sources.md
  data-quality.md
  operations.md
.github/workflows/
  ci.yml
  update-and-deploy.yml
```

Configure Vite base path for a GitHub project Pages URL, not only root hosting. Use relative dataset URLs. GitHub Actions builds and deploys a Pages artifact using minimal permissions (`contents: read`, deployment job `pages: write`, `id-token: write`). Pin third-party actions to reviewed versions/SHAs. Ensure code and data updates cannot race. Keep secrets out of frontend and repository. Sanitize upstream strings and restrict external links to safe HTTP(S) URLs.

## 9. Development and quality gates

Use strict TypeScript, ESLint, formatting, reproducible npm installs, conventional atomic commits, automated tests and CI. Unit-test parsing, evidence ranking, staleness, filtering, price calculation, age/birth-year boundaries and unknown data. Use saved legally reusable fixtures or synthetic fixtures; CI must not depend on live websites. Add Playwright tests for mobile and desktop, map selection, external links, filters and deployment under a subpath. Test source failures, malformed data, contradictory status, snow below threshold and missing tariffs. Aim for 99% line and branch coverage of application logic; report mutation score, target 80% where practical. Include dependency/security scanning and a CycloneDX SBOM. Use an explicit open-source license (MIT proposed; data and tiles retain their own licenses).

## 10. Delivery phases and acceptance criteria

1. **Static MVP:** curate and verify coordinates, create the map, historical seed dataset explicitly labeled historical, filters, source links and family price calculator. Deploy to GitHub Pages.
2. **Live MVP:** implement adapters for the most useful official sources (Firstalm/Spitzingsee, Kühtai, Zugspitze first), then expand to at least ten distinct destinations. Fetch updates at runtime and show per-field provenance and freshness.
3. **Expansion:** more local free hills, station/model fallback, additional languages, optional routing integration, accessibility and performance improvements.

Acceptance: public Pages URL works without backend or login; all markers show snow or unknown; clicking provides operator and navigation links; family cost is reproducible and includes known compulsory charges; closed, stale and unverified destinations cannot pass strict default filtering; no regional snow estimate is presented as a direct trail measurement; source failures remain visible; mobile UI works; map attribution is present; CI passes. A result count below ten is acceptable when the evidence does not support ten matches.

## 11. Open decisions and limitations

Final license, tile provider, exact geographic radius and refresh frequency are proposed rather than confirmed. Exact child ages are configurable because only under-ten was specified. The historical research did not verify every source or tariff independently, and no new live source audit was performed while writing this vision. The project must validate source accessibility, licensing, coordinates and current conditions during implementation. GitHub Pages provides static hosting, not a scraping backend; direct browser API retrieval is the chosen design. This document is a specification, not an implemented or deployed application.

## 14. Expanded product vision — comprehensive coverage south of Munich

The product is not limited to the ten historical candidates. Build a continually maintained registry of public sledding hills and official sledding trails throughout the Alpine corridor south of Munich, including Upper Bavaria, the Allgäu, Austrian Alps (Vorarlberg, Tyrol, Salzburg and adjacent regions), and northern Italy including South Tyrol. Include nearby low-elevation foothills and urban public sledding hills south of Munich. Use a configurable geographic polygon and distance/routing filters rather than an arbitrary ten-result cap. Default to a practical two-hour driving radius; allow expansion to three hours or the entire registry. Geographic coverage is an ongoing goal, not a claim that every hill has been discovered. Show coverage statistics and last discovery date by region. Exclude private property and unauthorized ski-piste sledding.

### Discovery and registry maintenance

- Discover candidates from municipal tourism directories, operator listings, regional sledding directories and OpenStreetMap features such as `piste:type=sled`. OSM is a discovery source, not evidence of opening or safety. Respect ODbL attribution and applicable database obligations; keep source provenance and review licensing before combining datasets.
- Schedule weekly discovery in winter and monthly discovery otherwise. Deduplicate by coordinates, names, aliases and trail geometry. Distinguish trailhead, parking, start, finish and actual hill. Require human review of new candidates before they become verified destinations. Accept community corrections through a GitHub issue template without requiring visitors to sign in to browse.
- Track elevation at start and finish, ascent length and elevation gain, descent length, difficulty, lift availability, public transport, parking, toilets, warming huts, opening hours, restrictions and official safety notices. Unknown fields remain unknown. Provide links to official webcams where permitted; do not hotlink images without permission.

## 15. Weather and snow intelligence

For each location obtain current conditions and hourly forecasts for the next 48 hours and daily outlook for seven days, subject to provider availability. Candidate providers: Open-Meteo, DWD and GeoSphere Austria; validate geographic coverage, licensing, quotas, elevation handling and definitions before implementation. Batch coordinates and cache results in the browser; never issue a separate weather request per marker on every page load.

Store observation time, forecast issue time, valid time, coordinates, elevation, provider and whether each value is measured or modeled. Weather fields: temperature, feels-like temperature, precipitation type, snowfall rate/amount, modeled ground snow depth, wind and gusts, freezing level where available, visibility, rain probability and official severe-weather warnings. Normalize snow depth to centimeters, temperature to Celsius and wind to km/h. Distinguish snowfall accumulation from snow depth and precipitation probability from observed snowfall. Do not treat forecast snow as already present on the ground.

Define `snowingNow` as a tri-state field: yes, no, unknown. Derive it from recent explicit observed precipitation type where available; otherwise use the current modeled weather interval and label it modeled. Do not infer snowing solely from subzero temperature or a daily snow forecast. Add `snowExpectedNext24hCm`, `snowExpectedNext48hCm`, and a time series for forecast display. Flag rain-on-snow, thaw/refreeze and strong gusts as weather indicators, not definitive safety assessments. Display official closure and hazard notices prominently. Never infer avalanche safety from weather data; link to regional official bulletins where relevant.

Add a date/time selector for today, tomorrow and upcoming days. Forecast mode must visibly distinguish predicted conditions from current observations. Future opening status remains unknown unless an operator explicitly publishes a schedule. Include a "snowing now" filter and a "fresh snow expected" filter, alongside the original minimum 20 cm requirement. A regional or modeled 20 cm value cannot satisfy the strict confirmed-at-hill filter; provide a separate estimated-snow mode.

## 16. Visual design and interaction

Design a polished, predominantly light-mode winter atlas, not a generic administrative dashboard. Use snow-white surfaces, slate typography, ice-blue accents, restrained shadows, rounded panels and high-contrast status symbols. Optional dark mode should follow system preference. Use German as the default interface language, with English as an optional locale. Use responsive layouts, keyboard navigation, accessible labels and reduced-motion support.

Desktop: full-height map with a compact top toolbar and a left results panel (approximately 320–380 px). Mobile: full-screen map, compact filter chips and a draggable bottom sheet with a list/map switch. Keep Munich visible as an origin marker when practical. Provide fit-results, reset filters, locate-me (explicit permission), and shareable URL state. No tracking or account is required.

Example marker design (illustrative, not live data): a white rounded marker with large `42 cm`, a small snowflake when snowing now, and a green check for confirmed open. A second line can show `€8 family` at sufficiently high zoom. Closed markers use a crossed-circle symbol; unknown status uses a question mark. Estimates carry `~`; missing depth shows `?`. Use clustering at low zoom, showing count of destinations rather than inventing a representative snow depth. Provide an always-visible legend. Selected markers open a detail popup with the official website as the primary link; navigation, weather and source links are secondary. The marker must remain keyboard operable; do not force external navigation before users can inspect details.

When snowfall is reported, optionally display subtle animated snowflakes inside the destination weather card, never over the entire map by default. Animation must stop with reduced-motion preference and must not imply actual snowfall at other locations. Add a weather overlay toggle for snowfall/precipitation or snow depth only if a licensed, appropriately attributed gridded source is available; show timestamp, legend, resolution and modeled/observed distinction. Do not fabricate a continuous snow coverage layer by interpolating sparse resort reports. Terrain/hillshade is an optional compliant tile layer. Preserve OSM attribution in all modes.

Destination detail panel: large snow-depth figure and evidence label, current temperature and precipitation icon, operating status and update age, family cost with tariff breakdown, trail difficulty, ascent requirements, own-sled permission, next 24-hour weather strip, official website, webcam and directions. A comparison view should allow up to four selected destinations side by side. Include a favorites list stored locally and an optional printable/shareable excursion summary with timestamp and clickable sources. No personal data needs to leave the browser for favorites or family configuration.

## 17. Extended implementation and acceptance criteria

- Separate `destinations.json`, `conditions.json`, `weather.json` and tariff data or equivalent typed snapshots; join by stable destination ID. Include schema version and generation timestamps. Publish atomically after validation; retain last successful data on partial failure and flag individual stale fields.
- Refresh condition/weather data in the browser every 15 minutes while visible, subject to provider limits. Cache tariffs longer, revalidate at season transitions, and allow manual refresh. Data updates must not require a deployment.
- Add source health monitoring: adapter success rate, missing fields, last success, parsing errors, stale destinations and quota usage. A failed source must not silently convert a closed or unknown location to open or a missing price to free.
- Test timezone/DST, precipitation-type mapping, snow-depth units, modeled versus observed classification, stale data, family tariff boundaries, filtering, clustering, map popup links, mobile layouts and reduced-motion behavior. Use fixture-based collector tests and mock network calls; validate live adapters separately. Test deployment under a GitHub Pages repository subpath.
- MVP acceptance: public Pages URL; at least ten distinct curated destinations (not necessarily ten qualifying today); current data with source timestamps; strict 20 cm filter; open/closed/unknown states; family price for two adults and two configurable under-ten children with own sleds; map labels; clickable operator and navigation links; current weather and snowfall indicator; mobile usability; no backend or login.
- Expansion acceptance: automated regional discovery with review queue, documented geographic coverage, forecast views, comparison, weather layers where licensed, source-health dashboard and transparent freshness. Do not promise exhaustive coverage or guaranteed safe conditions.

## 18. Open decisions and limitations

Proposed defaults requiring owner approval: geographic expansion to the entire Alpine corridor south of Munich, German-first UI, TypeScript/Vite/Leaflet, MIT for original code (third-party data retains its own terms), 15-minute browser refresh, and configurable family ages defaulting to six and nine. The initial historical research is a seed only. Live endpoints, source permissions, exact trail coordinates, tariff rules, weather accuracy and coverage must be validated during implementation. No website has been implemented or deployed by this specification.


## 19. Browser-only regional snow observation network (mandatory)

This requirement supersedes any remaining references to scheduled collectors, server-side scraping, or CI-generated live datasets. GitHub Actions is for build, tests and deployment only. No proxy, serverless function, webhook receiver or private API key is required or permitted in the core architecture.

### Geographic coverage and map layers

- Discover every accessible published snow-depth observation station in the configured region, not merely stations near sledding destinations. Initial view covers southern Bavaria and the Alpine corridor into Austria and northern Italy; allow expansion southward without a fixed destination count. Query by bounding box where supported, with pagination and deduplication.
- Provide independent toggleable layers for measured ground snow depth, modeled gridded snow depth, satellite snow-cover extent (where licensed and available), current snowfall, and sledding destinations. Include stations reporting zero snow. Use distinct marker shapes and a legend; show numeric centimeters directly at station markers. A station popup links to the original published report and displays elevation, observation timestamp, provider and measurement type.
- Never present a model grid or satellite snow-cover classification as measured centimeters. No claim of exhaustive coverage where providers have gaps. Do not interpolate sparse stations into a purported measured snow map.

### Candidate upstream sources (implementation validation required)

| Source | Intended use | Reference |
|---|---|---|
| DWD Open Data | German station observations, including snow depth where available | https://opendata.dwd.de/ |
| GeoSphere Austria Data Hub | Austrian station observations and weather datasets | https://data.hub.geosphere.at/ |
| South Tyrol open data | Regional weather and snow observations | https://opendata.bz.it/ |
| Avalanche warning services | Published high-elevation station measurements and hazard notices | https://www.lawinenwarndienst-bayern.de/ ; https://lawinen.report/ |
| Open-Meteo | Modeled snow depth, current weather and forecast; not a measured station network | https://open-meteo.com/en/docs |
| Official resort and tourism websites | Trail-specific snow, opening status and tariffs | Registry of official source URLs |

These are candidate sources, not verified browser-compatible endpoints. Before implementation, identify documented REST/JSON, CSV, GeoJSON, OGC or other public feeds; verify CORS from the actual GitHub Pages origin, licensing, authentication, station coverage, measurement definitions and rate limits. If a provider offers compressed public data, decode it locally with browser-compatible libraries where permitted. Do not embed secret API credentials. Webhooks are not a suitable default because a static page has no always-on receiving endpoint; use HTTP polling or a documented browser-compatible streaming API instead.

### Runtime workflow

1. Load static station/source configuration and sledding registry from GitHub Pages.
2. Fetch independent upstream feeds in parallel with bounded concurrency, AbortController timeouts and exponential backoff. Batch requests by region/provider; debounce map movement. Prefer viewport queries or cached regional datasets rather than one request per marker.
3. Normalize observations into typed records: station ID, coordinates, elevation, depthCm (nullable), measurement kind, observedAt, fetchedAt, source URL and quality flags. Preserve original units and provenance where useful.
4. Merge and deduplicate, update the map incrementally, and associate nearby stations with destinations using distance and elevation difference. Nearby measurements are contextual evidence, never direct trail measurements.
5. Cache last successful observations locally using IndexedDB or equivalent, respecting provider terms. Mark stale values visibly. Refresh on page load, manual request and periodically while the page is visible; pause background polling. Respect upstream cadence and quotas.
6. Retrieve prices and opening status through permitted browser-accessible feeds when available. Otherwise display dated curated information or unknown and link to the operator. Do not use opaque no-cors responses, public CORS proxies or security bypasses.

### Acceptance tests

- A deployed GitHub Pages session retrieves fresh observations without a new build, CI run or server component.
- Network inspection demonstrates direct browser requests to approved sources; no secret credentials are exposed.
- Stations without nearby sledding destinations appear on the snow layer, including zero-depth stations.
- Source failures, CORS errors, offline mode and stale observations are clearly distinguished from zero snow and closed trails.
- Measured and modeled data are separately filterable and visibly distinguishable. The original strict 20 cm sledding filter remains available.
- Actual endpoint compatibility and geographic coverage are documented in a source matrix before any provider is marked supported. Browser-only operation may limit automatic access to some published operator pages; this limitation must remain visible rather than silently substituting invented data.

## 22. Expanded product requirements — regional snow explorer

This section supersedes earlier conflicting UI defaults. The default map must show the regional snow situation, not only verified open sledding destinations. The 20 cm threshold remains the default for the family sledding recommendation filter, not a restriction on displaying measurement stations. Include all discoverable public stations in the configured region, including zero-depth and unavailable observations. Cover the Alpine region south of Munich across Bavaria, Austria and northern Italy; make the geographic bounds configurable and extend discovery as the viewport changes. Do not impose a ten-location limit. Use a separate verified catalogue for known public sledding hills and official trails; snow alone does not establish access, safety or permission to sled.

### Map layers and evidence

- Independently toggle measured station depths, operator reports, modeled snow depth, interpolated snow coverage, current snowfall, forecast fresh snow (24/48/72 hours), temperature, estimated snow line, terrain/elevation, official weather and avalanche warnings, webcams, parking and sledding destinations.
- Label each station with centimetres, observation time, altitude and provider. Clicking reveals station metadata, history where available and original source link. Use distinct marker shapes for stations and destinations; distinguish measured, reported, modeled and interpolated values in the legend. Show zero explicitly; missing is unknown. Cluster at low zoom, preserve individual readings at high zoom.
- Optional snow coverage raster or interpolation must show uncertainty, avoid extrapolation across large gaps or major elevation differences, and never imply measurements where none exist. Do not interpolate across incompatible observations or mix artificial piste snow with natural ground measurements. Hide unsupported areas. Provide a measurement-only view.
- Destination detail: actual or nearby snow evidence with distance/elevation difference, status, own-sled permission, child suitability, hill/trail length, ascent, access, family price, parking, official website and navigation. Never infer permission or opening from snow depth. Unverified snow exploration areas must not be presented as safe sledding recommendations.
- Add snow depth history (24h/7d/30d where available), trend arrows, fresh snow versus total depth, forecast time slider, elevation profile where supported, and comparison of selected destinations. Clearly separate forecast time from observation time.

### Browser-only live data pipeline and workers

- On page open, render the map shell immediately, load cached data with visible age, then fetch current public CORS-enabled endpoints. Discover stations from provider metadata or station catalogues, not a fixed hand-picked list. Prefer batch endpoints and request only relevant geographic bounds. No backend, scraping proxy, private credentials or scheduled data generation required. GitHub Actions only builds, tests and deploys.
- Use dedicated TypeScript Web Workers (Vite worker modules) for fetching, parsing, schema validation, normalization, deduplication, spatial indexing, interpolation and filtering as appropriate. Network requests may also run asynchronously on the main thread if a provider or browser requires it. DOM and Leaflet rendering remain on the main thread. Use typed worker messages with request IDs, progress, partial results, errors and cancellation. Avoid blocking UI; cap concurrency, deduplicate requests, cancel obsolete viewport queries and use transferable buffers for large grids where useful.
- Show per-provider progress and a summary such as `3/5 sources loaded`, station counts and last successful refresh. Publish results progressively; one failed source must not prevent other sources from rendering. A completed worker run does not mean every upstream observation is fresh. Distinguish retrieval timestamp, observation timestamp and forecast validity.
- Refresh while visible (proposed 15 minutes, subject to provider cadence and limits), on return to a stale tab, and via manual refresh with cooldown. Pause unnecessary background polling. Apply timeouts, bounded retries with backoff, HTTP cache headers and rate-limit handling. IndexedDB stores last successful observations and source metadata; use stale-while-revalidate with prominent stale labels. Optional service worker caches application shell for offline use, never misrepresents cached data as live. Provide graceful fallback if workers are unavailable.
- Validate actual endpoint URLs, CORS from deployed GitHub Pages origin, licensing, station coverage, units, timestamps and refresh cadence before claiming integration. Where operator sites cannot be fetched, show official links and explicitly dated static metadata or unknown status; do not bypass CORS. No guarantee of universal coverage or real-time measurements.

### Internationalization, accessibility and appearance

- German (`de-DE`) is the default UI language, English (`en-GB`) is fully supported. Provide a persistent DE/EN switch. All UI strings, errors, loading messages, map legends, filters, tooltips, accessibility labels and empty states must use translation keys. Preserve official place names. Format dates, numbers and EUR using Intl; show local observation timezone and use UTC internally.
- Light and dark themes plus optional system preference. Persist explicit choice locally, prevent theme flash, and use matching licensed map tiles or a compatible basemap style. Ensure readable markers, overlays, legends and contrast in both themes. Keep attribution visible. Modern winter palette with orange fox mascot accent, cool blue snow layers, restrained animation. Show subtle snowfall only when supported by current weather data for the selected area; respect reduced-motion and offer an animation toggle. Mascot is optional and must not obstruct the map.
- Every interactive UI item has a localized explanatory tooltip on mouse hover and keyboard focus; on touch provide equivalent help via tap/info affordance, without blocking primary actions. Tooltips supplement accessible labels, never replace them. Provide keyboard navigation, visible focus, screen-reader announcements for refresh completion, accessible alternative station/destination list, non-color status indicators and WCAG 2.2 AA contrast/interaction targets.

### Responsive layouts and trip planning

- Mobile-first, responsive down to 320 CSS px: full-width map, compact toolbar, bottom sheet for details and filters, safe-area padding, large touch targets, no horizontal overflow. Desktop: map and resizable sidebar with sortable list and detail pane. Support portrait/landscape, tablets, keyboard/mouse and touch. Test real mobile viewport sizes and slow connections.
- Add location search, optional user-initiated geolocation (no tracking), origin preset Munich, distance/radius filters, map fit-to-results, reset view, clustering, map scale, fullscreen and shareable URL state (coordinates, zoom, layers, filters, language). Favorites and recently viewed places remain local. External navigation links; do not call straight-line distance driving time. Optional route estimates only from validated permitted services.
- Family calculator retains two adults and two children under ten as default, editable ages, own sleds, parking and required lifts, clear distinction between free, unknown and estimated price. Add budget filter, short hill vs long trail, walk-up vs lift, child age suitability, opening hours and weather at planned arrival if available. Compare destinations and provide printable/shareable summary with source timestamps. Show why a result qualifies or fails filters.
- Add feedback link to suggest a missing sledding location or report stale data (e.g. GitHub issue template, no backend). Provide privacy notice, source attribution and data limitations. Do not collect location or analytics by default.

### Acceptance criteria for this expansion

1. German is default; every user-facing string and tooltip has an English translation. Both themes persist and work with accessible contrast.
2. At 320, 390, 768 and 1440 px, map and controls remain usable without horizontal overflow; touch users can access help and details.
3. A fresh page visit fetches live data in the browser, displays progressive results and source-specific progress, and remains interactive during parsing. Simulated timeout, malformed response, CORS failure and offline mode show honest partial/stale states.
4. All available stations from supported catalogues in the configured region appear independently of sledding locations; zero, missing, measured and modeled values are visibly distinct. Snow coverage never falsely claims direct measurement.
5. The 20 cm family filter does not hide the regional station layer by default. Official sledding links, opening status, family costs and snow evidence are accessible from markers and list entries.
6. Unit tests cover normalization, worker messaging, cache expiry, interpolation bounds, translation completeness, tariffs and filters; browser tests cover mobile/desktop, themes, languages, tooltips, source failures, keyboard access and deployed-origin CORS checks. Use deterministic fixtures for CI and separate live smoke tests. Measure rendering and worker performance on representative mobile devices.

Proposed enhancements (not yet implemented): forecast timeline, favorites, comparisons, offline shell, terrain overlays and optional snowfall animation. Provider availability, licensing, geographic completeness and live endpoint compatibility remain implementation validation tasks.

## Final delivery mandate — Christmas Day 2026

**Deadline: 25 December 2026, 08:00 CET (Europe/Berlin; 07:00 UTC).** The objective is a usable, publicly deployed product for the family's Christmas Day excursion, not merely a prototype or a passing local build. This section takes precedence over conflicting earlier implementation guidance.

### Execution and technology freedom

The implementation agent has full discretion to choose the simplest domain-appropriate frontend stack, libraries, build tools and test tooling. Earlier technology choices are proposals, not mandates, except for browser-only runtime, JavaScript/TypeScript compatibility, public GitHub Pages hosting and live upstream retrieval without a dedicated backend. Prefer proven libraries and avoid unnecessary framework complexity. Record architecture decisions and trade-offs. Prioritize a working end-to-end vertical slice with genuine snow observations, then complete the remaining requirements; explicitly report any unmet requirements rather than hiding them.

### Release and verification gates

- Implement, review, fix findings, and independently cross-check requirements against the delivered product. Maintain a traceability matrix mapping every mandatory requirement to implementation and test evidence.
- Require 100% statement, line, function and branch coverage of first-party executable application code, including workers, adapters, tariff calculation, localization and error paths. Exclude only generated/vendor code with documented justification. Coverage is not a substitute for meaningful assertions; do not lower thresholds or remove tests to pass. If any gate fails, report it as a release blocker.
- Use deterministic fixtures for unit/integration tests and separate live smoke tests against real provider endpoints. Verify observation timestamps, units, coordinates, elevation, snow-depth semantics, source attribution and CORS from the deployed origin. Cross-check representative readings and tariffs against the original published sources. Unknown or stale data must be labeled honestly.
- Run end-to-end tests in the installed Google Chrome and Mozilla Firefox browsers on the development system, recording actual executable paths and versions. Use compatible automation (e.g. Selenium/WebDriver for installed browsers, or Playwright for supported browser builds); do not substitute bundled Chromium for installed Chrome or a patched Firefox build for installed Firefox without separately testing the installed browsers. Test both desktop and mobile viewport sizes (320, 390, 768, 1440 CSS pixels), portrait/landscape, touch interactions and keyboard navigation. Test on a real smartphone if accessible; otherwise document emulation and the missing physical-device verification.
- E2E scenarios: clean visit to public URL, progressive live worker loading, map pan/zoom, station discovery, layer toggles, snow threshold, marker details, operator links, family tariffs, DE/EN, dark/light/system themes, tooltips on hover/focus and touch help, persisted settings, refresh, stale cache, offline, timeout, malformed responses, partial provider failure and recovery. Confirm no uncaught errors, broken assets or horizontal overflow. Test GitHub Pages repository subpath and direct reload.
- GitHub Actions must install locked dependencies, lint, type-check, execute tests and enforce coverage, build production assets, upload Pages artifact and deploy through the official Pages deployment workflow with minimal permissions. Run on the default branch and support manual dispatch. Verify successful workflow and public HTTPS URL after deployment; perform post-deployment smoke tests in both browsers. Publish test and coverage reports as artifacts and record deployed commit SHA. Never report success based solely on a local build.
- Review security, accessibility, performance, API rate limits, source licenses, map attribution, mobile usability and factual accuracy. Fix findings and rerun affected tests plus final regression suite. Record residual limitations and actual verification evidence in a release checklist. If access, credentials, upstream failures or time prevent completion, report the exact blocker and the last verified state. No fabricated test results or promises of unattended completion.

## LinkedIn report — chronological narrative notes

These are writing prompts, not claims that implementation or deployment has already succeeded. Convert planned features to past tense only after verification.

1. Christmas Eve: a practical question for the next morning — where can we take the children sledding south of Munich?
2. The constraints: at least 20 cm of snow, two adults, two children under ten, our own sleds.
3. Start with manual research across snow reports, weather stations, operator websites and maps.
4. Discover that ski-piste snow, natural ground snow and regional measurements are not interchangeable.
5. Collect ten candidate destinations, opening status, family prices and navigation links into a PDF.
6. Realize that a static PDF becomes outdated as soon as the weather or opening status changes.
7. Ask whether a simple static website could solve the recurring problem instead.
8. Turn the initial question into a product concept: RodelFuchs, a regional snow and sledding explorer.
9. Expand from known sledding hills to all available snow measurement stations south of Munich.
10. Investigate public weather and snow APIs and their browser compatibility, licensing and freshness.
11. Choose the technology according to the domain rather than framework fashion; keep the runtime browser-only.
12. Use an interactive map with OpenStreetMap-compatible tiles and independent information layers.
13. Show measured snow depths directly on the map, distinguishing estimates, forecasts and missing data.
14. Add current snowfall, weather forecasts, terrain and known sledding destinations with official links.
15. Calculate family costs and filter by snow depth, opening status, suitability and own-sled permission.
16. Use Web Workers and progressive loading so the interface remains responsive while live data arrives.
17. Make the product usable on phones and desktops, with German/English, light/dark mode and contextual tooltips.
18. Treat the overnight Christmas deadline as a real product delivery constraint, not an excuse to skip quality.
19. Cross-test Chrome and Firefox, enforce full first-party coverage, review results and automate GitHub Pages deployment with GitHub Actions.
20. Reflect on whether routine web frontend development is largely a solved engineering problem: the harder work is defining the product, validating real-world data and proving that the delivered system works. Close with the verified public URL and actual outcome, if available.

## Mandatory visual identity and generated assets (release addendum)

Before the 25 December 2026, 08:00 CET release, generate and integrate original illustrations of cheerful red foxes riding traditional wooden sleds downhill through snowy Alpine landscapes. Use an available image-generation service or an installed Claude-compatible image/illustration skill if authorized and available. If unavailable, create original SVG illustrations programmatically; do not block release or claim AI generation occurred when it did not.

- Create at least three distinct illustrations: wide winter hero, compact fox mascot for loading/empty states, and a playful downhill sledding scene for the about page. Provide a recognizable fox favicon and social-sharing preview. Keep the mascot visually consistent, with warm orange fur contrasting with cool winter blues.
- Integrate assets into the actual deployed interface, not just documentation. Preserve map-first usability and mobile screen space; avoid overlays that obscure controls or data. Support light/dark themes, responsive sizing, German/English alternative text, and reduced-motion preferences. Decorative images use empty alt text.
- Store generated assets locally under the project's asset directory, optimized as WebP/AVIF or SVG as appropriate, with explicit dimensions and lazy loading for noncritical illustrations. Do not require runtime image-generation calls, credentials or paid services. Do not commit secrets. If an optional runtime generator is ever added, it must be separate from the mandatory browser-only product and must not expose API keys.
- Document asset provenance, generation tool, prompts or source code, date, usage rights and any third-party license in an asset manifest. Use only assets permitted for public redistribution.
- Verify all asset URLs on the deployed GitHub Pages project path, HTTP success, image decoding, favicon, social preview metadata, responsive rendering and both themes. Add automated E2E checks in Chrome and Firefox, including mobile viewports, and visually inspect screenshots for clipping, contrast and layout shifts. Test fallback behavior for unavailable assets. Keep existing full code coverage and release gates intact.
- The final release report must list the actual generation method, committed asset paths, test evidence and any limitations. No unverified claims about generated graphics or successful deployment.

## Mandatory source preflight and persistent browser cache (latest requirements)

Before implementing adapters, create `docs/source-audit.md` and a machine-readable source registry. Record exact endpoints, sample response, coordinates, units, observation time, update cadence, license, attribution, quotas, authentication, CORS headers, redirects, schema, and Chrome/Firefox fetch results from the deployed GitHub Pages origin. A successful curl request is not sufficient. Record failures honestly; do not use public CORS proxies, embedded secrets, or opaque no-cors responses. Browser-only retrieval remains mandatory. Where operator information cannot be fetched, retain a dated manually verified reference with official link and mark live status unavailable; never invent prices or opening status.

### Documentation-level preflight, 2026-12-24

- DWD: https://opendata.dwd.de/ — investigate recent station snow observations and metadata; exact endpoint and browser access unverified.
- GeoSphere Austria: https://dataset.api.hub.geosphere.at/v1/docs and https://data.hub.geosphere.at/en/dataset/klima-v2-1h — station datasets with snow parameters and quality flags; discover exact current endpoint and units. https://data.hub.geosphere.at/dataset/?tags=Schnee lists ten-minute/hourly datasets. Browser access unverified.
- South Tyrol mountain stations: https://api-weather.services.siag.it/api/v2/station?categoryId=3&lang=de&format=json — documented JSON, `hs` snow depth in cm, temperature and wind, CC0. Metadata: https://data.civis.bz.it/de/dataset/p-bz-southtyrolean-weatherservice-weatherstations/resource/3a34cbe9-32e6-48bf-9388-06db0cf799ee . Actual response and CORS unverified.
- Open-Meteo: https://open-meteo.com/en/docs/dwd-api — modeled snow depth, weather and snowfall, not station measurements. Check usage terms and convert units according to response metadata.
- South Tyrol tourism: https://databrowser.opendatahub.com/dataset-overview/f15d894a-b77f-43cf-a802-e1590fc38068 — daily sledding status and snow report dataset; access listed as limited. Swagger https://tourism.api.opendatahub.com/swagger/index.html#/Weather/get_v1_Weather_SnowReport . Do not assume anonymous access.
- Firstalm: https://www.tegernsee-schliersee.de/a-rodelbahn?PageSpeed=noscript — published status, length 2.5 km, update timestamp and rental EUR 7 (not an own-sled fee). https://www.mondscheinrodeln.de/ operator. Verify parking and own-sled fees separately.
- Kühtai: https://www.kuehtai.info/winter/abseits-der-pisten/rodeln/ — published replacement trail open, easy, 1.4 km at research time. No confirmed own-sled fee. Ski pass prices must not be substituted for sledding tariffs.
- Audit every previously listed destination, including exact parking, mandatory lift fares, age brackets, holiday exceptions, own-sled permission, trail status, source timestamp and direct source link. Expand station coverage across the entire target region independently of destination discovery. Consider official avalanche stations and additional regional networks. No provider has yet passed actual deployed-origin browser tests in this preliminary audit.

### Cache implementation and acceptance tests

Use IndexedDB for normalized observations, station metadata, tariffs and trail status; localStorage for language, theme, family settings, favorites and layer preferences; Cache API for permitted application assets. No cookies required. Render last-known data immediately, then refresh progressively via Web Workers. Store observation time separately from fetch time and expiry. Provider-specific freshness thresholds must respect publication cadence. Use conditional HTTP requests when supported; obey rate limits, bounded concurrency, exponential backoff and jitter. Deduplicate simultaneous requests across tabs where practical. Validate data before atomic cache replacement; never overwrite valid observations with malformed responses. Preserve last-known data on failure with conspicuous stale status, and never label old open status as current. Provide manual refresh, source diagnostics, cache size limits, schema migration, clear-cache action, and graceful operation when storage is denied or full. Do not cache restricted data contrary to provider terms. Test cold start, warm start, offline, timeout, malformed data, CORS denial, partial failure, quota exhaustion, schema migration, reload, stale data and recovery in Chrome and Firefox, desktop and mobile layouts. Verify live deployed origin, not merely mocked tests. Deadline unchanged: 2026-12-25 08:00 CET. No implementation or browser verification is claimed by this documentation update.
