# Plan

Status: 2026-12-25 11:00 CET. v0.5.0 with the SBOM in SPDX and CycloneDX is public. The review of the whole code gave 16 findings: 7 are fixed on `main`, 9 are in work. Running: profiling and five languages. Open: decisions and settings of the owner (see [security review](security-review.md) and [licences](licences.md)), and a test on a real phone.

## Verdict

A static page can do the job. The browser reads open snow data directly, without a server.
The first release is a small working map. Small releases follow until the deadline.

## What was measured before the plan (2026-12-24)

| Source                            | Browser access (CORS)  | Content                                                  |
| --------------------------------- | ---------------------- | -------------------------------------------------------- |
| avalanche.report station file     | yes, `*`               | 261 stations, 146 with snow depth, minutes old           |
| South Tyrol weather service       | yes, `*`               | 40 mountain stations, 25 with snow depth                 |
| GeoSphere Austria TAWES           | yes, `*`               | 288 stations, parameter `SCHNEE` in cm                   |
| Open Data Hub South Tyrol         | yes, echoes the origin | 81 sledding entries, 85 snow measuring points            |
| Open-Meteo                        | yes, `*`               | weather and modelled snow depth, many places per request |
| Bright Sky (DWD warnings)         | yes, `*`               | official DWD warnings, no snow depth                     |
| DWD map server                    | yes, `*`               | snow layers still to be checked                          |
| DWD open data files               | **no**                 | cannot be read from a browser                            |
| Operator pages (Firstalm, Kühtai) | **no**                 | curated values with a check date instead                 |

These checks used an `Origin` header from the command line. The check from the deployed page follows after the first deploy.

## Decisions

| ID    | Decision                                                                                                                                                                                                                                                | Reason                                                                                                                                        | Source                |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| D-001 | TypeScript, Vite, Leaflet, no UI framework                                                                                                                                                                                                              | The page is a browser program; the vision gives free choice of stack. Exception to "Shell, Python"                                            | vision, final mandate |
| D-002 | Licence GPL-3.0-or-later                                                                                                                                                                                                                                | The project instructions require it; MIT was only a proposal. Owner confirmed GPL v3 on 2026-12-24                                            | AGENTS.md, owner      |
| D-003 | Deploy only from a version tag                                                                                                                                                                                                                          | The project instructions require it                                                                                                           | AGENTS.md             |
| D-004 | Coverage gate starts at 99 % lines, goal 100 %                                                                                                                                                                                                          | A usable page comes first; the gap is reported                                                                                                | AGENTS.md, vision     |
| D-005 | No mutation tests                                                                                                                                                                                                                                       | Rule of the owner                                                                                                                             | AGENTS.md             |
| D-006 | Snowfall animation over the page, with an off switch, off with reduced motion                                                                                                                                                                           | Replaces the vision's "never over the entire map"                                                                                             | owner, 2026-12-24     |
| D-007 | Pipeline parts: `checks`, `e2e-chrome`, `e2e-firefox`                                                                                                                                                                                                   | The six parts in the instructions belong to a game with touch and scene tests                                                                 | coordinator           |
| D-008 | TypeScript 6.0.3 instead of 7.1.2                                                                                                                                                                                                                       | typescript-eslint 8.77.0 supports only versions below 6.1.0                                                                                   | npm registry          |
| D-009 | Curated status is never shown as current                                                                                                                                                                                                                | Operator pages cannot be read live. Yesterday's "open" is not today's "open"                                                                  | vision, section 4     |
| D-010 | SBOM in SPDX format (`sbom.spdx.json`), made by `npm sbom`; replaced CycloneDX from the vision until D-111 added it again                                                                                                                               | Newer wish of the owner; the project instructions allow SPDX; no extra tool needed                                                            | owner, 2026-12-24     |
| D-011 | Local tips are a separate kind of place with the source of the tip, status "unknown" and no snow promise                                                                                                                                                | A report by a visitor does not prove permission, safety or opening                                                                            | coordinator           |
| D-012 | Places, local tips, prices and recommendations are part of the app build; the page never fetches them. Only snow, weather and open status from open data load live                                                                                      | Works at once and offline; static facts do not need a request                                                                                 | owner, 2026-12-24     |
| D-013 | Only sources with a licence or terms that allow our use. From web pages we take single facts and a link, never text, pictures, ratings or whole lists. Places from OpenStreetMap carry its credit and the ODbL. A source with unclear rights stays out  | Respect copyright, database rights and terms of use                                                                                           | owner, 2026-12-24     |
| D-014 | A place that a filter rules out for sure (too far, not free, other type) leaves the list and the map. A place with an unknown fact stays, with the reason                                                                                               | A filter must shorten the list; an unknown fact must not hide a place silently                                                                | coordinator           |
| D-015 | No Google Maps ratings in the data. The page links to Google Maps, and "recommended more than once" counts independent pages                                                                                                                            | The terms of Google do not allow a copy                                                                                                       | coordinator           |
| D-016 | Named sled runs from OpenStreetMap are a third kind of place, "not checked". They get 40 points less in the ranking, and their weather loads only when somebody looks at them                                                                           | The owner wants more official and unofficial places; one map cannot prove opening or permission; the weather service limits places per minute | owner, 2026-12-25     |
| D-017 | Content-Security-Policy in the built page, as a meta tag                                                                                                                                                                                                | GitHub Pages cannot send headers; a foreign script must not run, whatever a data source answers                                               | coordinator           |
| D-018 | When no place passes the strict filter, the list names up to three places that are worth a call and says what is missing. They need a hill that allows own sleds and suits families, 20 cm of snow by an estimate, and nothing that speaks against them | An empty answer does not help a family; the strict filter itself does not change                                                              | coordinator           |
| D-019 | 2 mm of forecast rain or more between 9 and 16 h costs 25 points in the ranking                                                                                                                                                                         | Rain on snow makes a poor and icy day                                                                                                         | coordinator           |

## Steps

| Step | Delivers                                                                 | Files                                     | Status              |
| ---- | ------------------------------------------------------------------------ | ----------------------------------------- | ------------------- |
| P0   | Scaffold, shared contract, plan                                          | root, `src/contract`                      | done                |
| P1-A | Live data: providers, web worker, cache                                  | `src/data`                                | done                |
| P1-B | Page: map, list, details, themes, languages, snowfall, foxes             | `src/ui`, `src/map`, `src/i18n`, `public` | done                |
| P1-C | Destination registry, prices, filters, distance                          | `registry`, `src/domain`                  | done                |
| P1-D | Pipeline, release, browser tests, SBOM, project documents                | `.github`, `scripts`, `tests/e2e`, `docs` | done                |
| P2   | Merge, first release v0.1.0, check the public page in Chrome and Firefox | all                                       | done                |
| P3   | Reviews in a fresh context: code, design and usability, facts, security  | all                                       | done                |
| P4   | Fixes and features in small releases                                     | all                                       | running             |
| P5   | GitHub description and topics, maintenance pass, release checklist       | docs                                      | waits for the owner |
| P6   | SBOM in both formats (v0.5.0)                                            | `scripts`, release                        | done                |
| P7   | Profiling, whole-code review, fixes                                      | all                                       | running             |
| P8   | Five languages with a flag menu                                          | `src/i18n`, `src/ui`                      | running             |

## Owner feedback log

| Date       | Wish                                                                                                             | Step       |
| ---------- | ---------------------------------------------------------------------------------------------------------------- | ---------- |
| 2026-12-24 | Usable page by 08:00 on 2026-12-25                                                                               | P2         |
| 2026-12-24 | Many GitHub releases                                                                                             | P2, P4     |
| 2026-12-24 | Review of design and usability                                                                                   | P3         |
| 2026-12-24 | Overview map of where to go sledding                                                                             | P1-B       |
| 2026-12-24 | Fitting, pretty look; snowfall animation with an off switch                                                      | P1-B       |
| 2026-12-24 | Links between page, SBOM, used components, releases and Pages deploys                                            | P1-B, P1-D |
| 2026-12-24 | Proof that the web workers work                                                                                  | P1-A, P1-D |
| 2026-12-24 | Tool: straight-line distance in km from the centre of Munich                                                     | P1-B, P1-C |
| 2026-12-24 | Map can be zoomed and panned; layout for phone and desktop                                                       | P1-B       |
| 2026-12-24 | Dark and light mode                                                                                              | P1-B       |
| 2026-12-24 | Modern web technologies                                                                                          | P1-B       |
| 2026-12-24 | Check the GitHub Pages site in a real browser                                                                    | P2, P3     |
| 2026-12-24 | GPL v3 licence; SBOM in SPDX format                                                                              | P1-D, P2   |
| 2026-12-24 | Watch GitHub issues every 5 minutes; handle requests of the owner                                                | P2 to P5   |
| 2026-12-24 | Filters: free or paid; official run or local tip. Web research for hills that locals recommend                   | P4         |
| 2026-12-24 | Filters for small children and for places with several recommendations; fresh, pretty filter design              | P4         |
| 2026-12-24 | Only free and usable sources, no copyright breach; rights check of every source before v0.1.0                    | P2, P3     |
| 2026-12-24 | Tidy root folder: vision moved to docs, tool settings move to `config/`                                          | P2         |
| 2026-12-24 | Review the whole code and fix the findings                                                                       | P3, P4     |
| 2026-12-25 | More official and unofficial sledding places and hills on the map                                                | P4         |
| 2026-12-25 | Review the current state, fix all bugs                                                                           | P3, P4     |
| 2026-12-25 | Check the security                                                                                               | P3, P4     |
| 2026-12-25 | Maintenance pass                                                                                                 | P5         |
| 2026-12-25 | SBOM on the release page as SPDX and also as CycloneDX                                                           | P6         |
| 2026-12-25 | Performance review with profiling; fix the bottlenecks                                                           | P7         |
| 2026-12-25 | Review the whole code and the architecture; fix all findings                                                     | P7         |
| 2026-12-25 | Five languages (German first, English, French, Spanish, Italian); a menu with a flag; review of the translations | P8         |

## Risks

| Risk                                           | Answer                                                                                                                     |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Few places are confirmed open on Christmas Day | Show an honest "check before you drive" list with the official link and phone page; never relax the strict filter silently |
| Snow depth in Bavaria is missing               | Check the DWD map server; otherwise show the modelled value, marked with `~`                                               |
| A source changes or fails                      | Each source is separate; the last good value stays visible, marked as stale                                                |
| Rain and thaw at low altitude                  | Show the forecast and a rain warning next to the snow depth                                                                |
