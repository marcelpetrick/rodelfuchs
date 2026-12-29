# Architecture

This page shows the parts of RodelFuchs and how they work together. There is no server of our own:
everything runs in the browser of the visitor. The diagrams follow the C4 model and match the code of v0.15.0.
Check them after each larger change.

## System context (C4 level 1)

Purpose: who uses RodelFuchs, and which systems does it need? Scope: the whole system.

```mermaid
flowchart TB
  family["Family<br/>(person)<br/>plans a sledding trip"]
  rodel["RodelFuchs<br/>(software system)<br/>map of snow and sledding places"]
  snow["Snow and weather services<br/>(external)<br/>Land Tirol, South Tyrol, GeoSphere,<br/>Open Data Hub, Open-Meteo"]
  tiles["Map tile server<br/>(external)"]
  heights["Terrain Tiles on Amazon S3<br/>(external)<br/>height of the ground"]
  operators["Operator websites<br/>(external)<br/>status and prices of today"]
  authorities["Warning services<br/>(external)<br/>official avalanche and weather warnings"]
  google["Google Maps<br/>(external)<br/>directions and ratings"]
  github["GitHub<br/>(external)<br/>code, releases, Pages, feedback"]

  family -->|"opens the map (HTTPS)"| rodel
  rodel -->|"reads observations and forecasts (HTTPS, CORS)"| snow
  rodel -->|"loads map pictures (HTTPS)"| tiles
  rodel -->|"loads heights, only while the snow map is on (HTTPS, CORS)"| heights
  family -->|"checks the status by following a link"| operators
  family -->|"checks official warnings by following a link"| authorities
  family -->|"plans the route or reads ratings by following a link"| google
  family -->|"reports a missing place or wrong data"| github
  github -->|"serves the files of the page"| rodel
```

The page only links to Google Maps. It loads nothing from there and copies no rating. It also only links to the warning services and does not read them.

## Containers (C4 level 2)

Purpose: which parts run where? Scope: inside RodelFuchs.

```mermaid
flowchart TB
  family["Family (person)"]
  subgraph browser["Browser of the visitor"]
    page["Page<br/>(TypeScript, Leaflet)<br/>map, list, details, filters, prices"]
    worker["Web worker<br/>(TypeScript)<br/>fetches, checks and converts data"]
    painter["Snow map worker<br/>(TypeScript)<br/>calculates depths and paints tiles, no network"]
    cache[("IndexedDB<br/>last good observations")]
    settings[("localStorage<br/>language, theme, settings")]
    session[("sessionStorage<br/>forecast of the 120 fields, one hour")]
  end
  pages["GitHub Pages<br/>(static files)<br/>page, place registry, SBOM, version.json"]
  sources["Snow and weather services (external)"]
  tiles["Map tile server (external)"]
  heights["Terrain Tiles on Amazon S3 (external)"]

  family -->|"uses"| page
  page -->|"loads program and registry (HTTPS)"| pages
  page -->|"sends requests (messages)"| worker
  worker -->|"answers source by source (messages)"| page
  worker -->|"asks (HTTPS, CORS)"| sources
  page -->|"loads pictures (HTTPS)"| tiles
  page -->|"loads heights while the snow map is on (HTTPS, CORS)"| heights
  page -->|"asks Open-Meteo for the weather on the map and at a point, and GeoSphere for the history of an open station (HTTPS, CORS)"| sources
  page -->|"sends station values and height files (messages)"| painter
  painter -->|"answers with painted tiles and values (messages)"| page
  page -->|"keeps the choices"| settings
  page -->|"keeps the forecast of the fields"| session
  worker -->|"keeps the last good data"| cache
```

The worker has a fallback. When it cannot start, does not answer in time or breaks, the page runs the same
code in its main thread (`createHost` in `src/data/protocol.ts`). Then the page itself asks the sources and
writes the cache. The sources panel shows which of the two is active.

The page plans when to ask again (`src/data/client.ts`): every 15 minutes while it is visible. When the weather service
reports its limit, the page asks once more after 60 to 75 seconds, only for the missing places.

The snow map worker starts when somebody switches the snow map on, and ends when it goes off. The page
loads the height files itself, so the security policy covers them. Until they are there, the page hatches the
tiles as "no data". The worker leaves out stations that cannot be right, unpacks the heights, calculates and
paints. Without a worker the page does this work itself (`src/map/snow-calculator.ts`). Nothing of the
result goes back into the places ([D-116](decisions.md#decisions)).

The weather on the map has no worker. When somebody switches it on, the page asks Open-Meteo itself for 120
points (`src/map/weather-source.ts`), so the security policy covers this request. A tap or an open station asks
for one more point. The answers stay in memory for one hour. The answer for the 120 points is also in
sessionStorage, so a reload does not ask again. `src/domain/weather-map.ts` turns the numbers into fields. It
compares the snow line with the ground of each field in `src/domain/block-heights.ts`, a fixed table made by
`scripts/block-heights.ts`. `src/map/weather-layer.ts` draws the fields as SVG
([D-117](decisions.md#decisions)). It has four views: rain and snow, new snow, temperature and gusts. `valueAt` in
`src/domain/weather-map.ts` gives the number of a field. All views use the same download
([D-124](decisions.md#decisions)).

An open snow station also shows how its measured depth changed. For GeoSphere the page asks for the last 7 days, and
for 30 days on request (`src/map/snow-history-source.ts`). For Land Tirol it calculates 72 hours from the values that
are there. Other sources have no history, so nothing shows. `src/domain/snow-history.ts` makes one value a day and
keeps a day without a reading as a gap. `src/ui/snow-history.ts` draws the bars, the sentence and the list. This
source and the forecast share `src/map/answers.ts`: one hour in memory, and a pause after "limit reached" for each service.

`src/ui/app.ts` holds the state of the page and connects the parts. It does not draw the big parts itself: the bar is in
`toolbar.ts`, the legend in `legend.ts`, the distance tool in `distance.ts`, the list in `list.ts`, the details in
`detail.ts` and the filters in `filters.ts`. `windows.ts` opens the windows for the filters, the sources and the
comparison, with the content from `filters.ts` and `info.ts`. They get the state and give wishes back.
`source-notice.ts` draws the notice about sources that do not load and tells a screen reader about each change.

Errors stay in the browser. `report` in `src/ui/report.ts` logs an error to the console and keeps its text
for the technical part of the sources panel. Nothing is sent.

## Build and release

Purpose: how does a version become the public page? Scope: GitHub Actions. There are two ways: a new release, and the
[rollback](operations.md#go-back-to-an-older-version) to a published one.

```mermaid
flowchart TB
  tag["Tag vX.Y.Z"] -->|"starts"| build["Build once"]
  tag -->|"starts"| checks["checks"]
  build -->|"gives the same files to"| browser["e2e-chrome, e2e-firefox"]
  checks -->|"must be green"| release["GitHub release"]
  browser -->|"must be green"| release
  release -->|"then"| deploy["GitHub Pages"]
  deploy -->|"puts the new build online"| page["Public page"]
  smoke["Check the public page"] -->|"compares version and commit"| page
  deploy -->|"then"| smoke
  release -.->|"keeps the zip for"| rollback["Rollback<br/>(started by hand, builds nothing)"]
  rollback -->|"puts the published zip online"| page
```

## Parts of the code

| Folder                            | Task                                                                                                                                   |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `src/contract`                    | Types shared by all parts, and the reader of a download with a size limit                                                              |
| `src/data`                        | Sources, web worker, cache                                                                                                             |
| `src/domain`                      | Registry, distance, prices, filters, search, gusts and thaw, snow between the stations, fields of the forecast; no network and no page |
| `src/ui`, `src/map`, `src/i18n`   | Page, map, texts                                                                                                                       |
| `tests/unit`, `tests/integration` | Tests of single parts and of parts together                                                                                            |
| `tests/e2e`                       | Tests of the built page in Chrome and Firefox ([how](workflow.md#browser-tests))                                                       |
| `scripts`                         | Checks, SBOM, release files, smoke checks                                                                                              |

## Allowed imports

Purpose: which part of the code may use which? Scope: the folders in `src`. An arrow means "imports".

```mermaid
flowchart BT
  main["src/main.ts"] -->|"starts"| ui["src/ui"]
  main -->|"creates the client"| data["src/data"]
  main -->|"passes the functions"| domain["src/domain"]
  ui -->|"calculates with"| domain
  ui -->|"takes texts from"| i18n["src/i18n"]
  ui -->|"draws with"| map["src/map"]
  map -->|"builds elements with ui/dom and ui/format"| ui
  map -->|"calculates with"| domain
  map -->|"takes texts from"| i18n
  domain -->|"types"| contract["src/contract"]
  data -->|"types, reader of downloads"| contract
  i18n -->|"types"| contract
  ui -->|"types"| contract
  map -->|"types, reader of downloads"| contract
```

- `src/contract` imports nothing from the other folders.
- `src/data`, `src/domain` and `src/i18n` import only `src/contract`, files of their own and the
  JSON files in `registry`.
- `src/ui` does not import `src/data`. It gets the client from `src/main.ts`.
- `src/map` and `src/ui` import each other. This cycle is known and may stay: `src/map` uses only
  `src/ui/dom` and `src/ui/format`.

ESLint checks these rules (`config/eslint.config.js`). A forbidden import makes `npm run lint` fail,
also as `import()`.
