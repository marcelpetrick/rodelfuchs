# Plan

This page shows what runs now, what comes next and what waits for the owner.

## Now

Status: 2026-12-25, 21:00 CET. **v0.6.1 is public** ([proof](release-checklist.md#v061-2026-12-25)): closures and prices of the day, and the fixes of the second review of the whole code.

- Ready for v0.7.0: the snow map (P10, reviewed three times) and the shorter documents (P9).

## Next

1. Small findings of the last review of the snow map (P10), all without effect on the stations of 25 December:
   - A correct high station can fall out when all others are 33 to 40 km away.
   - A wrong station just over 40 km from all others is not tested.
   - With only two or three stations around, the check can leave out the right one.
   - The legend misses the error and the number of stations left out after the web worker breaks.
   - After the computer slept, a healthy worker can count as broken. The values stay right.
2. Try the [rollback workflow](operations.md#go-back-to-an-older-version) once on GitHub. It has never run there.
3. Close the gaps in the [requirements](requirements.md#how-to-read-the-check).

## Open for the owner

| What                                                                                            | Why                                                 | More                                                                     |
| ----------------------------------------------------------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------ |
| Switch on private vulnerability reporting, Dependabot alerts, and protection of `main` and `v*` | They were off at the last check                     | [Security review](security-review.md#open-needs-the-owner)               |
| Send two emails: to Land Tirol and to four operators                                            | Their terms ask for it                              | [Licences](licences.md#state-on-25-december-2026-0200-cet), no. 7 and 12 |
| Open the page on a real phone                                                                   | All checks so far used a small window on a computer | REQ-072                                                                  |
| Find native speakers for French, Spanish and Italian                                            | Nobody has read these texts yet                     | [Translations](translations.md#sentences-to-check-with-a-native-speaker) |
| Print every card or stop at 60? A full list is about 45 pages                                   | Today every card is printed, as REQ-086 says        | [Requirements](requirements.md)                                          |
| Correct AGENTS.md: it names D-026, D-030, six CI jobs and `docs/reviews`                        | These parts belong to another project               | [AGENTS.md](../AGENTS.md)                                                |

## Risks

| Risk                                         | Answer                                                                                |
| -------------------------------------------- | ------------------------------------------------------------------------------------- |
| No place is confirmed open                   | Name up to three places that are worth a call. Never relax the strict filter silently |
| Nobody measures snow in Bavaria for browsers | Show the modelled value, marked with `~` ([why](source-audit.md#rejected))            |
| A source changes or fails                    | Each source is separate. The last good value stays, marked as old                     |
| Rain and thaw at low altitude                | Rain counts in the order and is named. Thaw has no own warning yet (REQ-033)          |

## Owner feedback log

Every wish of the owner, with the step that handles it.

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
| 2026-12-25 | Documents that "pop", crisp and nice to read                                                                     | P9         |
| 2026-12-25 | GitHub description, topics and link to the page                                                                  | P5         |
| 2026-12-25 | Second review of the whole code; fix all findings                                                                | P7         |
| 2026-12-25 | Look for new facts about the places and new weather data                                                         | P4         |
| 2026-12-25 | A snow map: the calculated snow depth between the stations                                                       | P10        |

## Steps

| Step | Delivers                                                                 | Files                                     | Status  |
| ---- | ------------------------------------------------------------------------ | ----------------------------------------- | ------- |
| P0   | Scaffold, shared contract, plan                                          | root, `src/contract`                      | done    |
| P1-A | Live data: providers, web worker, cache                                  | `src/data`                                | done    |
| P1-B | Page: map, list, details, themes, languages, snowfall, foxes             | `src/ui`, `src/map`, `src/i18n`, `public` | done    |
| P1-C | Destination registry, prices, filters, distance                          | `registry`, `src/domain`                  | done    |
| P1-D | Pipeline, release, browser tests, SBOM, project documents                | `.github`, `scripts`, `tests/e2e`, `docs` | done    |
| P2   | Merge, first release v0.1.0, check the public page in Chrome and Firefox | all                                       | done    |
| P3   | Reviews in a fresh context: code, design and usability, facts, security  | all                                       | done    |
| P4   | Fixes and features in small releases                                     | all                                       | running |
| P5   | GitHub description and topics, maintenance pass, release checklist       | docs                                      | done    |
| P6   | SBOM in both formats (v0.5.0)                                            | `scripts`, release                        | done    |
| P7   | Profiling, whole-code review, fixes                                      | all                                       | done    |
| P8   | Five languages with a flag menu                                          | `src/i18n`, `src/ui`                      | done    |
| P9   | Documents that are crisp and correct, fixes in the pipeline              | `docs`, `README.md`, `.github`            | done    |
| P10  | Layer with the calculated snow depth between the stations                | `src`, `docs`                             | done    |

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
