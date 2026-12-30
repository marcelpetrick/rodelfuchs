# Plan

This page shows what runs now, what comes next and what waits for the owner.

## Now

Status: 2026-12-29. **v0.16.1 is public** ([proof](release-checklist.md#v0161-2026-12-30)): security settings on GitHub, five mails ready to send, first alert fixed (P19). What only a person can do is in [Open for the owner](#open-for-the-owner).

What happened on 2026-12-26:

- v0.7.1: better check of the snow stations.
- v0.8.0: weather on the map. Two reviews and the first CI run found real mistakes; all were fixed before the tag.
- v0.8.1: Node.js 26, corrected documents, and the wide font of GitHub in the local pipeline (D-115).

## Next

1. The [check of the stations](data-quality.md#snow-map) finds no wrong 0 cm at usual depths. Since P13 a single one no longer makes the valley below it bare (D-121). To test a sharper rule we need snapshots of days with deep snow.
2. Done on 2026-12-26: the [rollback workflow](operations.md#go-back-to-an-older-version) ran on GitHub, [to v0.8.0](https://github.com/marcelpetrick/rodelfuchs/actions/runs/52005347657) and [back to v0.8.1](https://github.com/marcelpetrick/rodelfuchs/actions/runs/52005413564).
3. Close the gaps in the [requirements](requirements.md#how-to-read-the-check).
4. Done on 2026-12-26: v0.8.0 and v0.8.1 were reviewed in a fresh context. Three findings of medium severity: covered zoom buttons at 360 to 389 px, a hidden slider on a phone held sideways, and no check that the wide font is in use. All are fixed in P13.
5. The commits c95d37c and 969e786 name REQ-062, which does not fit. The right reference is D-118 for the first and D-115 for the second.

## P19: security settings, mails and corrections

Wishes of the owner, 2026-12-30: switch on what Dependabot offers, prepare the mails, do the rest of the maintenance pass without mutation tests.

| Task                                                                             | Requirement      | Done when                                                        |
| -------------------------------------------------------------------------------- | ---------------- | ---------------------------------------------------------------- |
| Alerts, security updates, private reports, protection of `main` and `v*` (D-138) | REQ-058          | GitHub shows each setting as on, and the first alert is fixed    |
| Five [mails](mails.md) with reason, address and text                             | REQ-058          | A review in a fresh context compared each fact with the registry |
| The moved page of Bacheralm, and "own sled" at the Obere Firstalm set to unknown | REQ-081, REQ-024 | The page of each source was read again                           |
| The changelog starts at the last published release                               | REQ-066          | A tag without a release does not hide a change                   |

## P18: snow history and maintenance

Wish of the owner, 2026-12-29: finish what is left, run the maintenance pass, update the documents, publish a release. Nothing was lost by the restart of the computer: v0.15.0 was public and every branch was merged.

| Task                                                         | Requirement | Done when                                                                       |
| ------------------------------------------------------------ | ----------- | ------------------------------------------------------------------------------- |
| Snow history of a station, with measured values only (D-130) | REQ-036     | Tests in five languages, one browser test, checked with live data               |
| Windows for filters, sources and comparison out of `app.ts`  | REQ-055     | The same tests pass without a change                                            |
| Tests for the branches without one                           | A           | Each new test fails when its behaviour breaks                                   |
| Read-only checks: code, security, public page, documents     | REQ-058     | No finding of high or medium severity is open                                   |
| Dependencies                                                 | A           | Each pin is the latest stable version, or the reason is written down            |
| Notice when a source or the map pictures do not load (D-131) | REQ-091     | Tests in five languages, two browser tests                                      |
| The own position stays out of the address (D-132)            | REQ-013     | Each way to a map view is tested with three positions                           |
| Opening reports of 29 December                               | REQ-024     | Each report was read on the page of its source                                  |
| Usability review, and its findings built (D-133 to D-137)    | REQ-092     | Each finding of high or medium severity is fixed, or the reason is written down |

Risks: the history shares the limit of GeoSphere (240 requests an hour) with the normal refresh, so it loads only for a station that somebody opens. Two tasks change `app.ts`; their parts do not overlap, and the combined checks run after the merge.

## P17: the last open questions of the page

Wish of the owner, 2026-12-28: get everything done and finished. Three questions waited for an answer. The coordinator took the obvious one for each and said so:

| Question                                           | Answer                                                                                                       | Requirement |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ----------- |
| Does the map follow "only favourites"?             | Yes, by the same rule as the list (D-127)                                                                    | REQ-014     |
| What follows a "closed" whose end date has passed? | "Unknown" (D-128)                                                                                            | REQ-024     |
| May the page scroll in very low windows?           | Yes, up to 300 px of height and below 900 px of width (D-129). Phones held sideways get room for the credits | REQ-055     |

Also: typescript-eslint 8.79.0. TypeScript 7 waits, because the linter supports only versions below 6.1.

A review in a fresh context found eight more faults. Three were in the new low layout, and three were older: a station lost its forecast without a connection, a station that loaded late took over the list, and "show all places" could zoom in instead of out. Two more rounds followed. All findings are fixed.

Not done then: moving the windows for sources, filters and the comparison out of `app.ts`. P18 did it (`src/ui/windows.ts`).

## P16: review of the whole code

Wish of the owner, 2026-12-28: review all the code and the architecture, fix everything, update the documents, then release. Requirement: REQ-058.

Four reviews in a fresh context read the data and the domain, the map and the forecast, the page, and the documents with the scripts and the pipeline. They ran each finding against the real code where that was possible. Nothing was of high severity.

**Medium, all fixed:**

- An old forecast passed the filters "fresh snow" and "snowing now" (D-126).
- When the connection came back during a download, the failed sources waited up to 15 minutes.
- New data moved the focus of the keyboard from a link to the title of the panel.
- A repeated release of a public tag could put another build online. The release job now stops before that.
- Five places had a newer check than the list of sources said.

**Low, fixed:**

- Weather: unknown rain looked dry; an open window kept an old forecast; the hour could lag; the sentence hid gaps; "still loading" could stay for ever.
- Page: "20 cm" failed a limit of 20 cm; a reload lost the open station; the comparison counted places that are gone; the bar of the browser ignored the theme; a link kept the reader's own favourites filter and lost the start point of the distance.
- Tools: a half unpacked tool counted as installed; the browser tests answered hosts that the page may not ask; the version of ShellCheck was not in the log (D-125).
- Documents: old numbers and versions in seven pages. Tests now compare three of these lists with the data.

**Architecture:** `src/ui/app.ts` was one function of 1,500 lines. The bar, the legend, the distance tool and the entry of the history are now files of their own.

A second review in a fresh context then read the fixes. It found six faults in them, two of medium severity: a reload lost the places of a link, and "back" kept the start point of the sender. All six are fixed.

The windows for sources, filters and the comparison followed in P18 (`src/ui/windows.ts`).

## P15: more views of the weather map

Wish of the owner, 2026-12-28. Requirement: REQ-090. Decision: [D-124](decisions.md#decisions).

The [vision](vision.md) asks for new snow, temperature and wind on the map. The layer of v0.8.0 had only rain and snow of one hour.

| Part                                                                 | Done when                                                     |
| -------------------------------------------------------------------- | ------------------------------------------------------------- |
| New snow from now to the chosen hour                                 | One missing hour makes the sum unknown                        |
| Temperature and gusts of the chosen hour                             | Each field shows its number, so colour is never the only sign |
| One control for the four views, kept in the settings and in the link | Old links work; no overlap at six sizes in five languages     |

Not in this step: 72 hours (the slider ends at 48), and temperature for each height inside a field.

## P14: check after the release

Goal: what the page and the documents say is true today. Then release v0.11.0.

| Part                                                                      | Requirement      | State                                                                       |
| ------------------------------------------------------------------------- | ---------------- | --------------------------------------------------------------------------- |
| The button of the filter window says how many places are left             | REQ-058          | done                                                                        |
| Compare opening reports, prices, snow values and links with their sources | REQ-024, REQ-045 | done: prices and snow values are right; five reports and one link corrected |
| Security check in a fresh context                                         | REQ-057          | done: eight findings, five fixed; three are settings of the owner           |
| Documents compared with the code                                          | REQ-058          | done: twelve corrected                                                      |
| Check of the pictures on the public page                                  | REQ-054          | done                                                                        |
| Packages: no install scripts, katex 0.19.4                                | REQ-058          | done; all others are current, except TypeScript (D-008)                     |
| Walk through the page with the keyboard only                              | REQ-055          | done: 15 findings, 14 fixed in v0.12.0; the last one in v0.15.0 (D-129)     |

## P13: open ends and issue 4

Goal: every open point of "Next" is closed or has a written reason. Then release v0.9.0.

| Part                                                                | Requirement         | Done when                                                      |
| ------------------------------------------------------------------- | ------------------- | -------------------------------------------------------------- |
| Review the last fixes of v0.8.0 and all of v0.8.1                   | REQ-089, D-118      | No finding of high or medium severity is open                  |
| Links to official warnings; gusts and thaw next to the rain warning | REQ-035, REQ-033    | Tests in five languages; each address was opened once          |
| A station that wrongly reports bare ground, with few neighbours     | REQ-088             | A measured rule, or numbers that show why there is none        |
| Missing proofs, as unit tests and browser tests                     | see the word "open" | Each new test fails when its behaviour breaks                  |
| Review of design and usability, written down                        | REQ-058             | `docs/design-review.md` has the findings and answers           |
| Correct AGENTS.md: jobs, decisions and links of another project     | D-119               | Every link and number fits this project                        |
| Search, and tooltips on touch                                       | REQ-013, REQ-056    | After the first parts, because they change the same files      |
| Try the rollback workflow once on GitHub                            | operations          | The public page shows the older version, then the newest again |

Not in this step: snow history (REQ-036). It came with P18, from sources that give the last days themselves.

## P11: weather on the map

Wish: [issue 4](https://github.com/marcelpetrick/rodelfuchs/issues/4). Requirement: REQ-089. Decision: [D-117](decisions.md#decisions).

Order of the work, each step with its test first:

1. `src/domain/weather-map.ts`: the grid of 120 points, reading the answer, rain or snow, sums of a day.
2. `src/map/weather-source.ts`: downloads, one hour in memory, the limit of the service.
3. `src/map/weather-layer.ts`: 120 fields with patterns, the snow line in metres, hatching for "no data".
4. `src/ui/weather-map.ts`: switch, time slider, legend, window at a point, forecast of a station.
5. Settings, link, one coloured layer at a time, five languages, styles, browser tests, documents.

Holes that we looked for, and the answers:

| Risk                                                                   | Answer                                                                                                                                     |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Rain in the valley and snow above lie in one field of about 28 km      | The low and the high ground of each field decide. Between them the field has its own look and names the line                               |
| The snow line looks sharper than it is                                 | The page says "about" and names 200 m. This is our assumption. "Snow" needs a line 200 m below the valley                                  |
| 120 points and up to 296 calls of the start come near 600 a minute     | One download an hour. After "limit reached" the page asks nothing for a minute and says so                                                 |
| A field shows the model at its centre, not its average                 | The legend says so. A tap asks for the exact point                                                                                         |
| An hour in the forecast is the hour before the named time              | The window writes "13–14 h"                                                                                                                |
| The first picture, a failure and an old forecast look like dry weather | Everything without a value is hatched. An old forecast says so, after 12 hours it is gone                                                  |
| Two coloured layers on each other                                      | Switching one on switches the other off. When a link names both, the snow map wins                                                         |
| The data client in `src/data` is outside the files of this task        | The page downloads the forecast itself, like the heights. So the security policy covers it. The fields stay in sessionStorage for the hour |
| In hard frost the service gives a snow line that is far too high       | The page corrects it with the temperature. It never says "rain" where it snows at the centre                                               |

## Open for the owner

| What                                                              | Why                                                             | More                                                                     |
| ----------------------------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Send the five mails: one to Land Tirol, one to each of four sites | The terms of Land Tirol ask for it; four imprints limit the use | [Mails](mails.md): why, addresses and texts                              |
| Open the page on a real phone                                     | All checks so far used a small window on a computer             | REQ-072                                                                  |
| Find native speakers for French, Spanish and Italian              | Nobody has read these texts yet                                 | [Translations](translations.md#sentences-to-check-with-a-native-speaker) |
| Print every card or stop at 60? A full list is about 45 pages     | Today every card is printed, as REQ-086 says                    | [Requirements](requirements.md)                                          |

## Risks

| Risk                                         | Answer                                                                                               |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| No place is confirmed open                   | Name up to three places that are worth a look at the website. Never relax the strict filter silently |
| Nobody measures snow in Bavaria for browsers | Show the modelled value, marked with `~` ([why](source-audit.md#rejected))                           |
| A source changes or fails                    | Each source is separate. The last good value stays, marked as old                                    |
| Rain and thaw at low altitude                | Rain counts in the order and is named. Since P13 the detail names thaw (D-120)                       |

## Owner feedback log

Every wish of the owner, with the step that handles it.

| Date       | Wish                                                                                                                         | Step         |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------ |
| 2026-12-24 | Usable page by 08:00 on 2026-12-25                                                                                           | P2           |
| 2026-12-24 | Many GitHub releases                                                                                                         | P2, P4       |
| 2026-12-24 | Review of design and usability                                                                                               | P3           |
| 2026-12-24 | Overview map of where to go sledding                                                                                         | P1-B         |
| 2026-12-24 | Fitting, pretty look; snowfall animation with an off switch                                                                  | P1-B         |
| 2026-12-24 | Links between page, SBOM, used components, releases and Pages deploys                                                        | P1-B, P1-D   |
| 2026-12-24 | Proof that the web workers work                                                                                              | P1-A, P1-D   |
| 2026-12-24 | Tool: straight-line distance in km from the centre of Munich                                                                 | P1-B, P1-C   |
| 2026-12-24 | Map can be zoomed and panned; layout for phone and desktop                                                                   | P1-B         |
| 2026-12-24 | Dark and light mode                                                                                                          | P1-B         |
| 2026-12-24 | Modern web technologies                                                                                                      | P1-B         |
| 2026-12-24 | Check the GitHub Pages site in a real browser                                                                                | P2, P3       |
| 2026-12-24 | GPL v3 licence; SBOM in SPDX format                                                                                          | P1-D, P2     |
| 2026-12-24 | Watch GitHub issues every 5 minutes; handle requests of the owner                                                            | P2 to P5     |
| 2026-12-24 | Filters: free or paid; official run or local tip. Web research for hills that locals recommend                               | P4           |
| 2026-12-24 | Filters for small children and for places with several recommendations; fresh, pretty filter design                          | P4           |
| 2026-12-24 | Only free and usable sources, no copyright breach; rights check of every source before v0.1.0                                | P2, P3       |
| 2026-12-24 | Tidy root folder: vision moved to docs, tool settings move to `config/`                                                      | P2           |
| 2026-12-24 | Review the whole code and fix the findings                                                                                   | P3, P4       |
| 2026-12-25 | More official and unofficial sledding places and hills on the map                                                            | P4           |
| 2026-12-25 | Review the current state, fix all bugs                                                                                       | P3, P4       |
| 2026-12-25 | Check the security                                                                                                           | P3, P4       |
| 2026-12-25 | Maintenance pass                                                                                                             | P5           |
| 2026-12-25 | SBOM on the release page as SPDX and also as CycloneDX                                                                       | P6           |
| 2026-12-25 | Performance review with profiling; fix the bottlenecks                                                                       | P7           |
| 2026-12-25 | Review the whole code and the architecture; fix all findings                                                                 | P7           |
| 2026-12-25 | Five languages (German first, English, French, Spanish, Italian); a menu with a flag; review of the translations             | P8           |
| 2026-12-25 | Documents that "pop", crisp and nice to read                                                                                 | P9           |
| 2026-12-25 | GitHub description, topics and link to the page                                                                              | P5           |
| 2026-12-25 | Second review of the whole code; fix all findings                                                                            | P7           |
| 2026-12-25 | Look for new facts about the places and new weather data                                                                     | P4           |
| 2026-12-25 | A snow map: the calculated snow depth between the stations                                                                   | P10          |
| 2026-12-26 | Run the maintenance pass: dependencies, documents, badges, pipeline                                                          | P12          |
| 2026-12-26 | Weather on the map: rain is a problem, snow is fun; as a layer with a time slider and for each station (issue 4)             | P11          |
| 2026-12-26 | Up to eight subagents at once; later the same day: at most four                                                              | P13          |
| 2026-12-26 | Fix all open points; finish issue 4, comment on it and close it with a pull request                                          | P13          |
| 2026-12-26 | Review each branch before the merge; run the maintenance pass from time to time, without mutation tests                      | P13          |
| 2026-12-27 | Up to eight subagents at once again; plan ahead                                                                              | P14          |
| 2026-12-28 | Finish the features of the weather map, then publish a release                                                               | P15          |
| 2026-12-28 | Review all the code and the architecture, fix everything, update the documents, publish a release                            | P16          |
| 2026-12-28 | Get everything done and finished; free the disk space of this project                                                        | P17          |
| 2026-12-29 | Finish what is left with up to eight subagents for this project, run the maintenance pass, publish a release                 | P18          |
| 2026-12-29 | Review the whole user interface: is it intuitive? Build what the review finds                                                | P18, REQ-092 |
| 2026-12-29 | Say it on the page when a source does not load: "we want to be informed"                                                     | P18, REQ-091 |
| 2026-12-30 | Switch on the security settings on GitHub; never run mutation tests, they take too long; do the rest of the maintenance pass | P19, D-138   |
| 2026-12-30 | Prepare the mails with their addresses, say why they are needed, and keep them as a document                                 | P19          |

## Steps

| Step | Delivers                                                                                 | Files                                     | Status |
| ---- | ---------------------------------------------------------------------------------------- | ----------------------------------------- | ------ |
| P0   | Scaffold, shared contract, plan                                                          | root, `src/contract`                      | done   |
| P1-A | Live data: providers, web worker, cache                                                  | `src/data`                                | done   |
| P1-B | Page: map, list, details, themes, languages, snowfall, foxes                             | `src/ui`, `src/map`, `src/i18n`, `public` | done   |
| P1-C | Destination registry, prices, filters, distance                                          | `registry`, `src/domain`                  | done   |
| P1-D | Pipeline, release, browser tests, SBOM, project documents                                | `.github`, `scripts`, `tests/e2e`, `docs` | done   |
| P2   | Merge, first release v0.1.0, check the public page in Chrome and Firefox                 | all                                       | done   |
| P3   | Reviews in a fresh context: code, design and usability, facts, security                  | all                                       | done   |
| P4   | Fixes and features in small releases                                                     | all                                       | done   |
| P5   | GitHub description and topics, maintenance pass, release checklist                       | docs                                      | done   |
| P6   | SBOM in both formats (v0.5.0)                                                            | `scripts`, release                        | done   |
| P7   | Profiling, whole-code review, fixes                                                      | all                                       | done   |
| P8   | Five languages with a flag menu                                                          | `src/i18n`, `src/ui`                      | done   |
| P9   | Documents that are crisp and correct, fixes in the pipeline                              | `docs`, `README.md`, `.github`            | done   |
| P10  | Layer with the calculated snow depth between the stations                                | `src`, `docs`                             | done   |
| P11  | Layer with the forecast of rain and snow, and the forecast of a point                    | `src`, `docs`                             | done   |
| P12  | Maintenance: Node.js 26, documents, the same font in the local pipeline as on GitHub     | `docs`, `config`, pipeline                | done   |
| P13  | Open ends, official warnings, gusts and thaw, search                                     | all                                       | done   |
| P14  | Check after the release: facts, links, security, documents, keyboard                     | all                                       | done   |
| P15  | New snow, temperature and gusts on the weather map                                       | `src`, `docs`                             | done   |
| P16  | Review of the whole code, the documents and the pipeline                                 | all                                       | done   |
| P17  | Last open questions of the page: favourites on the map, very low windows, ended closures | all                                       | done   |
| P18  | Snow history, notice for failed sources, usability, privacy, maintenance                 | all                                       | done   |
| P19  | Security settings on GitHub, mails to the data owners, first alert fixed (v0.16.1)       | `docs`, settings                          | done   |

## Decisions

All decisions are in [decisions.md](decisions.md).

## History: before the first release

The question on 2026-12-24 was: can a static page do the job? Yes, the browser reads open snow data without a server.
These first checks came from the command line. The [source audit](source-audit.md) has the newer numbers.

| Source                            | Browser access (CORS)  | Content                                                  |
| --------------------------------- | ---------------------- | -------------------------------------------------------- |
| avalanche.report station file     | yes, `*`               | 261 stations, 146 with snow depth, minutes old           |
| South Tyrol weather service       | yes, `*`               | 40 mountain stations, 25 with snow depth                 |
| GeoSphere Austria TAWES           | yes, `*`               | 288 stations, parameter `SCHNEE` in cm                   |
| Open Data Hub South Tyrol         | yes, echoes the origin | 81 sledding entries, 85 snow measuring points            |
| Open-Meteo                        | yes, `*`               | weather and modelled snow depth, many places per request |
| Bright Sky (DWD warnings)         | yes, `*`               | official DWD warnings, no snow depth                     |
| DWD map server                    | yes, `*`               | snow layers to be checked; later: none fits              |
| DWD open data files               | **no**                 | cannot be read from a browser                            |
| Operator pages (Firstalm, Kühtai) | **no**                 | curated values with a check date instead                 |
