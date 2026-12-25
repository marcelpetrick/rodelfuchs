# Requirements

Each line has a stable ID, its source, a priority and a check that anyone can repeat.
"V" is [vision.md](../vision.md) with the section, "P" is the feedback log in [plan.md](plan.md), "A" is
[AGENTS.md](../AGENTS.md). Later sections of the vision win over earlier ones.
Priority: **must** = needed for the family trip on 2026-12-25, **should** = soon after, **could** = later.

The last column names the check that proves it. `e2e:` is a case in
[suite.test.ts](../tests/e2e/suite.test.ts). `open` means: no proof yet, or the part is not merged yet.
So far the `e2e:` cases have passed only on the stand-in page and only in Firefox. They count as proof when
both browser jobs are green on the real page.

## Page and map

| ID      | Requirement                                                  | Source   | Priority | Accepted when                                                               | Check                                        |
| ------- | ------------------------------------------------------------ | -------- | -------- | --------------------------------------------------------------------------- | -------------------------------------------- |
| REQ-001 | Public page without login, install, payment or own server    | V2, V10  | must     | The Pages URL opens in a fresh browser profile                              | `npm run smoke`, `npm run live-smoke`        |
| REQ-002 | Works under the project path and after a direct reload       | V8, V17  | must     | No missing file under `/rodelfuchs/`                                        | e2e: a direct reload works                   |
| REQ-003 | Map can be zoomed and moved                                  | P        | must     | Button, wheel and drag change the map                                       | e2e: the map zooms and pans                  |
| REQ-004 | Overview of where to go sledding                             | P, V2    | must     | At least ten different places on the map and in the list                    | open                                         |
| REQ-005 | Phone and desktop layout, from 320 px                        | P, V22   | must     | No horizontal overflow at 320, 390, 768, 1440 px                            | e2e: no horizontal overflow                  |
| REQ-006 | Snow depth on the marker; `~` for a model, `?` for unknown   | V2, V16  | must     | Each kind of value has its own label; status does not depend on colour only | open                                         |
| REQ-007 | A marker or card opens the detail with the official link     | V2       | must     | The link opens the operator page in a new tab                               | e2e: a card opens the detail (new tab: open) |
| REQ-008 | Link to external driving directions                          | V2       | must     | The detail has a navigation link                                            | open                                         |
| REQ-009 | Marker clusters, legend, scale, fit to results, reset        | V16, V22 | should   | Each control works with mouse, touch and keyboard                           | open                                         |
| REQ-010 | Straight-line distance in km from the centre of Munich       | P, V2    | must     | A known place is right to 1 km; the text never says driving distance        | open                                         |
| REQ-011 | Layers for stations and places can be switched separately    | V19, V22 | must     | Each switch hides only its own markers                                      | open                                         |
| REQ-012 | Attribution of map and data is always visible                | V3, V16  | must     | Seen in both themes and on a phone                                          | open                                         |
| REQ-013 | Search, own location only on request, address keeps the view | V22      | could    | No location prompt before the user asks                                     | open                                         |
| REQ-014 | Compare up to four places; favourites; printable summary     | V16, V22 | could    | Works without an account                                                    | open                                         |

## Snow, status and honest data

| ID      | Requirement                                                          | Source               | Priority | Accepted when                                                       | Check                          |
| ------- | -------------------------------------------------------------------- | -------------------- | -------- | ------------------------------------------------------------------- | ------------------------------ |
| REQ-020 | The browser reads live sources directly; no proxy, no secret key     | V19, V22             | must     | The public page loads stations from its own origin                  | `npm run live-smoke`           |
| REQ-021 | All stations of the supported lists show, also with 0 cm             | V19, V22             | must     | 0, missing, measured and modelled values look different             | open                           |
| REQ-022 | Each value has a source, a time and its kind                         | V2, V4               | must     | The detail shows all three                                          | open                           |
| REQ-023 | A regional or modelled value never counts as measured at the run     | V4, V15              | must     | The strict filter refuses such values                               | open                           |
| REQ-024 | Old values are marked; an old "open" is never shown as open today    | V4, V7               | must     | Status older than 6 h and snow older than 24 h are marked           | open                           |
| REQ-025 | One failed source does not stop the others                           | V7, V22              | must     | Error 500, a cut line and broken data each leave the others visible | e2e: one source fails          |
| REQ-026 | The page keeps its data when the network goes away                   | V19, V22             | must     | The markers stay                                                    | e2e: the page keeps its data   |
| REQ-027 | Last good values are kept in the browser and marked as old           | V, cache section     | must     | A second visit shows them at once, with their age                   | open                           |
| REQ-028 | Web workers fetch and read the data                                  | P, V22               | must     | The browser loads a worker script and the count of answers grows    | e2e: the web worker is active  |
| REQ-029 | Refresh by hand with a pause between, and every 15 min while visible | V7, V22              | must     | A second click inside the pause asks no source                      | open                           |
| REQ-030 | State, count and last success of each source are visible             | V7, V22              | must     | The panel shows a failed source as failed                           | e2e: one source fails (partly) |
| REQ-031 | Weather now and forecast; model values are labelled                  | V15                  | should   | The detail shows the next hours and days with the label             | open                           |
| REQ-032 | "Snowing now" is yes, no or unknown                                  | V15                  | should   | Cold weather alone never gives yes                                  | open                           |
| REQ-033 | Rain on snow, thaw and strong gusts are pointed out                  | V15                  | should   | Shown as weather, never as a safety promise                         | open                           |
| REQ-034 | The endpoints are tested in both browsers from the public page       | V, preflight section | must     | The results are in [source-audit.md](source-audit.md)               | `npm run live-smoke`           |
| REQ-035 | Official avalanche and weather warnings are linked                   | V15, V22             | should   | The link opens the page of the authority                            | open                           |
| REQ-036 | Snow history and forecast time slider                                | V22                  | could    | Forecast time and measured time look different                      | open                           |

## Places, prices and filters

| ID      | Requirement                                                                                            | Source           | Priority | Accepted when                                                                                                          | Check                                                                            |
| ------- | ------------------------------------------------------------------------------------------------------ | ---------------- | -------- | ---------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| REQ-040 | At least ten checked places with official page and position                                            | V5, V17          | must     | Each place in [destinations.md](destinations.md) has a source and a date                                               | open                                                                             |
| REQ-041 | Default filter: 20 cm confirmed, open, own sled, family                                                | V2, V22          | must     | Closed, old and unknown places do not pass                                                                             | open                                                                             |
| REQ-042 | The filter never gets weaker silently; estimates have their own mode                                   | V2, V15          | must     | Zero results stay zero results, with a hint                                                                            | open                                                                             |
| REQ-043 | The filter does not hide the stations                                                                  | V22              | must     | Stations stay while no place passes                                                                                    | open                                                                             |
| REQ-044 | The page says why a place does not pass                                                                | V22              | must     | Each reason has a German and an English text                                                                           | open                                                                             |
| REQ-045 | Family price for 2 adults and children of 6 and 9; ages can change                                     | V2, V6           | must     | Sums are checked against real price lists                                                                              | open                                                                             |
| REQ-046 | An unknown price is never shown as free                                                                | V2, V17          | must     | Unknown, free and known look different                                                                                 | open                                                                             |
| REQ-047 | Filters for snow, price, distance, country, kind, lift                                                 | V2               | must     | Each filter changes the list as described                                                                              | open                                                                             |
| REQ-048 | Sort by distance, price, snow, freshness                                                               | V2               | should   | Unknown values come last                                                                                               | open                                                                             |
| REQ-049 | Filters: free, costs money, official run, local tip, small children, recommended by at least two pages | P (D-011)        | must     | Each filter works alone and with others; an unknown price is never free                                                | `tests/unit/ui/quick.test.ts`, `tests/unit/domain/trips.test.ts`                 |
| REQ-080 | Local tips with the pages that recommend them, as fixed data in the app                                | P (D-012, D-013) | must     | Each tip has a source link, an OpenStreetMap point and the status "unknown"                                            | `tests/unit/domain/registry.test.ts`, [list](destinations.md#local-tips-req-080) |
| REQ-081 | More sled runs from OpenStreetMap, marked as not checked, with its credit                              | P (D-016)        | must     | Each run has a link to its OpenStreetMap entry, no status, no price; it comes after checked places with the same facts | `tests/unit/domain/osm-runs.test.ts`, `tests/unit/ui/quick.test.ts`              |
| REQ-082 | The page may load only its own files and the named data servers                                        | P (D-017)        | must     | The built page has a Content-Security-Policy without "unsafe"; the browser tests pass with it                          | `tests/unit/csp.test.ts`, browser tests                                          |

## Language, look and access for all

| ID      | Requirement                                                    | Source      | Priority | Accepted when                                                           | Check                                       |
| ------- | -------------------------------------------------------------- | ----------- | -------- | ----------------------------------------------------------------------- | ------------------------------------------- |
| REQ-050 | German first, English complete, choice is kept                 | V22         | must     | The switch works and survives a reload; no text is missing              | e2e: langSwitch works (missing texts: open) |
| REQ-051 | Light and dark theme, choice is kept                           | P, V22      | must     | The switch works and survives a reload                                  | e2e: themeSwitch works                      |
| REQ-052 | Snowfall animation with an off switch                          | P (D-006)   | must     | The switch works and survives a reload                                  | e2e: snowfallSwitch works                   |
| REQ-053 | No animation when the system asks for less motion              | D-006, V16  | must     | With reduced motion the snowfall is off                                 | open                                        |
| REQ-054 | Fox pictures: hero, mascot, sledding scene, favicon, preview   | V, addendum | must     | The pictures load on the public page; their origin is in the asset list | open                                        |
| REQ-055 | Keyboard, focus, contrast, labels (WCAG 2.2 AA)                | V22         | must     | axe-core finds nothing serious; a person checks the keyboard            | e2e: axe-core (keyboard: open)              |
| REQ-056 | Tooltips with mouse, keyboard and touch, in both languages     | V22         | should   | Each control explains itself                                            | open                                        |
| REQ-057 | No tracking, no cookies; privacy and data limits are explained | V7, V22     | must     | The page sets no cookie; the text is under "About"                      | open                                        |
| REQ-058 | Design and usability are reviewed                              | P           | must     | The findings and their answers are written down                         | open                                        |

## Project

| ID      | Requirement                                                             | Source              | Priority | Accepted when                                                 | Check                                      |
| ------- | ----------------------------------------------------------------------- | ------------------- | -------- | ------------------------------------------------------------- | ------------------------------------------ |
| REQ-060 | Usable public page by 2026-12-25, 08:00 CET                             | P, V, final mandate | must     | The release checklist is done before that time                | [checklist](release-checklist.md)          |
| REQ-061 | Many small GitHub releases                                              | P                   | must     | Each group of features gets its own release                   | release page                               |
| REQ-062 | Links between page, SBOM, components, releases and deployments          | P                   | must     | README, release text and page link to them                    | README, release text (page: open)          |
| REQ-063 | One script runs every check; CI calls the same script                   | A                   | must     | A finding in any step makes the run red                       | `./localPipeline.sh`                       |
| REQ-064 | Tests in the installed Chrome and Firefox; paths and versions are shown | V, final mandate    | must     | The log of each browser job names path and version            | jobs `e2e-chrome`, `e2e-firefox`           |
| REQ-065 | CI never needs a live source                                            | V9                  | must     | A request without a planned answer makes the test fail        | e2e: check after each case                 |
| REQ-066 | Release with zip, checksums, SBOM and changelog, only from a tag        | A                   | must     | The release page lists the four files                         | job `GitHub release`                       |
| REQ-067 | The public page is checked after each deploy                            | V, final mandate    | must     | Version, files and SBOM answer with HTTP 200                  | job `Check the public page`                |
| REQ-068 | Coverage of own code: 99 % of lines, goal 100 % of everything           | A, V (D-004)        | must     | Below the gate the run is red                                 | job `checks`                               |
| REQ-069 | Licence GPL-3.0-or-later; licences of all packages fit                  | A (D-002)           | must     | Header in each source file; each package is on the list       | `scripts/repo-checks.ts`                   |
| REQ-070 | One version everywhere                                                  | A                   | must     | VERSION, package files, release list and tag are equal        | `scripts/repo-checks.ts`, job `Build once` |
| REQ-071 | People can suggest places and report wrong data                         | V14, V22            | must     | Two forms, German and English                                 | [forms](../.github/ISSUE_TEMPLATE)         |
| REQ-072 | Check on a real phone                                                   | V, final mandate    | should   | A person opens the page on a phone and writes the result down | open, needs the owner                      |

## Not planned

| Wish                                   | Reason                                               |
| -------------------------------------- | ---------------------------------------------------- |
| Data jobs on a server or in CI         | V19 forbids them; the browser asks the sources       |
| Mutation tests                         | The owner does not want them (D-005)                 |
| A snow map calculated between stations | V19: few stations must not look like a full snow map |
