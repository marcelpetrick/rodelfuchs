# Architecture

The page has no server of its own. Everything runs in the browser of the visitor.
The diagrams follow the C4 model. They show the plan of 2026-12-24; check them after each larger change.

## System context (C4 level 1)

Purpose: who uses RodelFuchs, and which systems does it need? Scope: the whole system.

```mermaid
flowchart TB
  family["Family<br/>(person)<br/>plans a sledding trip"]
  rodel["RodelFuchs<br/>(software system)<br/>map of snow and sledding places"]
  snow["Snow and weather services<br/>(external)<br/>Land Tirol, South Tyrol, GeoSphere,<br/>Open Data Hub, Open-Meteo"]
  tiles["Map tile server<br/>(external)"]
  operators["Operator websites<br/>(external)<br/>status and prices of today"]
  github["GitHub<br/>(external)<br/>code, releases, Pages, feedback"]

  family -->|"opens the map (HTTPS)"| rodel
  rodel -->|"reads observations and forecasts (HTTPS, CORS)"| snow
  rodel -->|"loads map pictures (HTTPS)"| tiles
  family -->|"checks the status by following a link"| operators
  family -->|"reports a missing place or wrong data"| github
  github -->|"serves the files of the page"| rodel
```

## Containers (C4 level 2)

Purpose: which parts run where? Scope: inside RodelFuchs.

```mermaid
flowchart TB
  family["Family (person)"]
  subgraph browser["Browser of the visitor"]
    page["Page<br/>(TypeScript, Leaflet)<br/>map, list, details, filters, prices"]
    worker["Web worker<br/>(TypeScript)<br/>fetches, checks and converts data"]
    cache[("IndexedDB<br/>last good observations")]
    settings[("localStorage<br/>language, theme, settings")]
  end
  pages["GitHub Pages<br/>(static files)<br/>page, place registry, SBOM, version.json"]
  sources["Snow and weather services (external)"]
  tiles["Map tile server (external)"]

  family -->|"uses"| page
  page -->|"loads program and registry (HTTPS)"| pages
  page -->|"sends requests (messages)"| worker
  worker -->|"answers source by source (messages)"| page
  worker -->|"asks (HTTPS, CORS)"| sources
  page -->|"loads pictures (HTTPS)"| tiles
  page -->|"keeps the choices"| settings
  worker -->|"keeps the last good data"| cache
```

## Build and release

Purpose: how does a tag become the public page? Scope: GitHub Actions.

```mermaid
flowchart LR
  tag["Tag vX.Y.Z"] -->|"starts"| build["Build once"]
  tag -->|"starts"| checks["checks"]
  build -->|"gives the same files to"| browser["e2e-chrome, e2e-firefox"]
  checks -->|"must be green"| release["GitHub release"]
  browser -->|"must be green"| release
  release -->|"then"| deploy["GitHub Pages"]
  deploy -->|"then"| smoke["Check the public page"]
```

## Parts of the code

| Folder                            | Task                                                                             |
| --------------------------------- | -------------------------------------------------------------------------------- |
| `src/contract`                    | Types shared by all parts                                                        |
| `src/data`                        | Sources, web worker, cache                                                       |
| `src/domain`                      | Registry, distance, prices, filters; no network and no page                      |
| `src/ui`, `src/map`, `src/i18n`   | Page, map, texts                                                                 |
| `tests/unit`, `tests/integration` | Tests of single parts and of parts together                                      |
| `tests/e2e`                       | Tests of the built page in Chrome and Firefox ([how](workflow.md#browser-tests)) |
| `scripts`                         | Checks, SBOM, release files, smoke checks                                        |
