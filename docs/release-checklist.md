# Release checklist

This page is the check of each release and its results. Copy the list for each release into "Results" and fill in what you saw. Write "not checked" when you
did not check something. Never write a result that you did not see.

## List

| Check                                                          | Evidence to write down                    |
| -------------------------------------------------------------- | ----------------------------------------- |
| CI on `main` is green                                          | link to the run                           |
| Release workflow is green, with the check of the public page   | link to the run                           |
| `version.json` shows the version and commit of the tag         | commit                                    |
| Release page lists zip, `SHA256SUMS`, both SBOMs and changelog | link                                      |
| `npm run live-smoke` in Chrome                                 | browser version, number of loaded sources |
| `npm run live-smoke` in Firefox                                | browser version, number of loaded sources |
| Pictures at 390 px and 1440 px look right, light and dark      | files                                     |
| Five snow values compared with the page of their source        | station, value there, value here, time    |
| Three official links open the right page                       | links                                     |
| Three family prices compared with the price list               | place, price there, price here            |
| Check on a real phone                                          | device and browser, or "not checked"      |
| Known limits are in the README or on the page                  | list                                      |

## Results

### v0.16.2 (2026-12-30)

| Check                                  | Result                                                                                                                                                                                                                                                             |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| CI on `main`                           | [green](https://github.com/marcelpetrick/rodelfuchs/actions/runs/52746175951). The [run before it](https://github.com/marcelpetrick/rodelfuchs/actions/runs/52743281382) was red in Firefox: a test held a button that the page had drawn again. The test is fixed |
| Release workflow                       | [green](https://github.com/marcelpetrick/rodelfuchs/actions/runs/52747044068), all seven jobs. Its log says that the changelog starts at v0.16.1, from the published releases                                                                                      |
| `version.json`                         | 0.16.2, commit 51364c8                                                                                                                                                                                                                                             |
| Release page                           | [zip, checksums, both SBOMs, changelog](https://github.com/marcelpetrick/rodelfuchs/releases/tag/v0.16.2); all checksums are right                                                                                                                                 |
| Live check, Chrome 159 and Firefox 162 | all good, 691 records                                                                                                                                                                                                                                              |
| Pictures of the public page            | 1440 px, light: right. The Obere Firstalm is no longer the first suggestion: the filter "own sled allowed" is on at the start, and the answer is unknown now                                                                                                       |
| Review                                 | the changelog script was written by one person and read by another; no further review                                                                                                                                                                              |
| Mutation tests                         | not run, by decision of the owner (D-005)                                                                                                                                                                                                                          |
| Real phone, screen reader              | not checked, needs the owner                                                                                                                                                                                                                                       |

### v0.16.1 (2026-12-30)

| Check                                  | Result                                                                                                                             |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| CI on `main`                           | [green](https://github.com/marcelpetrick/rodelfuchs/actions/runs/52738355102)                                                      |
| Release workflow                       | [green](https://github.com/marcelpetrick/rodelfuchs/actions/runs/52739241190), all seven jobs                                      |
| `version.json`                         | 0.16.1, commit 383aef5                                                                                                             |
| Release page                           | [zip, checksums, both SBOMs, changelog](https://github.com/marcelpetrick/rodelfuchs/releases/tag/v0.16.1); all checksums are right |
| Live check, Chrome 159 and Firefox 162 | all good, 691 records                                                                                                              |
| Pictures of the public page            | 1440 px, light: right. The other sizes were not checked again, the layout did not change                                           |
| Dependabot                             | alert 1 (`minimatch`) is fixed, no other alert, no open pull request                                                               |
| Review in a fresh context              | after the release, two reviews: the mails (one high, six medium) and the rest (two medium). The findings are fixed on `main`       |
| Mutation tests                         | not run, by decision of the owner (D-005)                                                                                          |
| Real phone, screen reader              | not checked, needs the owner                                                                                                       |

### v0.16.0 (2026-12-29)

| Check                                              | Result                                                                                                                                                                                                                                                                                                                                             |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CI on `main`                                       | [green](https://github.com/marcelpetrick/rodelfuchs/actions/runs/52529145604); the last [run of the pull request](https://github.com/marcelpetrick/rodelfuchs/actions/runs/52527829586) too. Two runs before it were red: beside a scroll bar the comparison was too wide, and a test measured the list while it was still sliding. Both are fixed |
| Release workflow                                   | [green](https://github.com/marcelpetrick/rodelfuchs/actions/runs/52530804757), all seven jobs                                                                                                                                                                                                                                                      |
| `version.json`                                     | 0.16.0, commit 131d180                                                                                                                                                                                                                                                                                                                             |
| Release page                                       | [zip, checksums, both SBOMs, changelog](https://github.com/marcelpetrick/rodelfuchs/releases/tag/v0.16.0); all checksums are right                                                                                                                                                                                                                 |
| Live check, Chrome 159 and Firefox 162             | all good, 693 records                                                                                                                                                                                                                                                                                                                              |
| Pictures of the public page                        | 1440 px (light, dark, snow map, temperature) and 390 px (light) look right, with real data. After many checks in a row the weather service refused, and the new notice said so                                                                                                                                                                     |
| Coverage                                           | lines 100 % (4984 of 4984), branches 99.77 % (3559 of 3567)                                                                                                                                                                                                                                                                                        |
| Review in a fresh context                          | two reviews of the branch; all findings of high or medium severity are fixed. The fixes of the second review were read by the coordinator only; they have tests                                                                                                                                                                                    |
| Snow values, links and prices against their source | not checked again for the release. 29 opening reports were read at their source on 29 December                                                                                                                                                                                                                                                     |
| The forecast against real weather                  | not checked                                                                                                                                                                                                                                                                                                                                        |
| Mutation tests                                     | deferred by the owner                                                                                                                                                                                                                                                                                                                              |
| Real phone, screen reader                          | not checked, needs the owner                                                                                                                                                                                                                                                                                                                       |

### v0.15.0 (2026-12-28)

| Check                                  | Result                                                                                                                                                                                                                                                                   |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| CI on `main`                           | [green](https://github.com/marcelpetrick/rodelfuchs/actions/runs/52411245941); the last [run of the pull request](https://github.com/marcelpetrick/rodelfuchs/actions/runs/52410420543) too. Its first run was red: at 320 px the header was too wide with the wide font |
| Release workflow                       | [green](https://github.com/marcelpetrick/rodelfuchs/actions/runs/52412031988)                                                                                                                                                                                            |
| `version.json`                         | 0.15.0, commit 41df66b                                                                                                                                                                                                                                                   |
| Release page                           | [zip, checksums, both SBOMs, changelog](https://github.com/marcelpetrick/rodelfuchs/releases/tag/v0.15.0); all checksums are right                                                                                                                                       |
| Live check, Chrome 159 and Firefox 162 | all good, 693 records                                                                                                                                                                                                                                                    |
| Pictures of the public page            | 1440 x 900 px and 360 x 225 px look right. The weather was missing in the first one, because the service refused after many checks; the page said so                                                                                                                     |
| Review in a fresh context              | three rounds: eight findings (four medium), five (two medium), one low. All fixed                                                                                                                                                                                        |
| The forecast against real weather      | not checked                                                                                                                                                                                                                                                              |
| Mutation tests                         | deferred by the owner                                                                                                                                                                                                                                                    |
| Real phone, screen reader              | not checked, needs the owner                                                                                                                                                                                                                                             |

### v0.14.0 (2026-12-28)

| Check                                               | Result                                                                                                                                                                                 |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CI on `main`                                        | [green](https://github.com/marcelpetrick/rodelfuchs/actions/runs/52349304330); the [run of the pull request](https://github.com/marcelpetrick/rodelfuchs/actions/runs/52347390780) too |
| Release workflow                                    | [green](https://github.com/marcelpetrick/rodelfuchs/actions/runs/52350045733), all seven jobs                                                                                          |
| `version.json`                                      | 0.14.0, commit dc07df9                                                                                                                                                                 |
| Release page                                        | [zip, checksums, both SBOMs, changelog](https://github.com/marcelpetrick/rodelfuchs/releases/tag/v0.14.0); all checksums are right                                                     |
| Live check, Chrome 159 and Firefox 162              | all good, 693 records                                                                                                                                                                  |
| Pictures of the public page                         | the map, new snow and temperature at 1440 px look right, with real data                                                                                                                |
| Review in a fresh context                           | four reviews of the whole code, then one of the fixes with six findings (two medium). All fixed. The last fixes had no further review; they have tests                                 |
| The new stop for a second build of a public release | not run on GitHub, only read                                                                                                                                                           |
| The forecast against real weather                   | not checked                                                                                                                                                                            |
| Mutation tests                                      | deferred by the owner                                                                                                                                                                  |
| Real phone, screen reader                           | not checked, needs the owner                                                                                                                                                           |

### v0.13.0 (2026-12-28)

| Check                                  | Result                                                                                                                                       |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| CI on `main`                           | [green](https://github.com/marcelpetrick/rodelfuchs/actions/runs/52201011862); both runs of the branch were green too                        |
| Release workflow                       | [green](https://github.com/marcelpetrick/rodelfuchs/actions/runs/52201700308), all seven jobs                                                |
| `version.json`                         | 0.13.0, commit 95cd4c9                                                                                                                       |
| Release page                           | [zip, checksums, both SBOMs, changelog](https://github.com/marcelpetrick/rodelfuchs/releases/tag/v0.13.0); all checksums are right           |
| Live check, Chrome 159 and Firefox 162 | all good, 693 records                                                                                                                        |
| Pictures of the public page            | the four views of the weather map at 1440 px in the light theme look right, with real data                                                   |
| Review in a fresh context              | six findings: one high (a test that fails each afternoon), two medium, three low. All fixed. The fixes had no second review; they have tests |
| The forecast against real weather      | not checked                                                                                                                                  |
| Snow values, prices, links             | not checked again                                                                                                                            |
| Mutation tests                         | deferred by the owner                                                                                                                        |
| Real phone, screen reader              | not checked, needs the owner                                                                                                                 |

### v0.12.0 (2026-12-28)

| Check                                | Result                                                                                                                                                                                                       |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| CI on `main`                         | [green](https://github.com/marcelpetrick/rodelfuchs/actions/runs/52194623860). Two runs of the branch were red in Firefox: one test clicked on the map while the list still slid over it. The test now waits |
| Release workflow                     | [green](https://github.com/marcelpetrick/rodelfuchs/actions/runs/52195151694), all seven jobs                                                                                                                |
| `version.json`                       | 0.12.0, commit a9455fe                                                                                                                                                                                       |
| Release page                         | [zip, checksums, both SBOMs, changelog](https://github.com/marcelpetrick/rodelfuchs/releases/tag/v0.12.0); all checksums are right                                                                           |
| Live check, Chrome 159               | all good, 693 records                                                                                                                                                                                        |
| Live check, Firefox 162              | the right version, but not all good: the first run lost an element while the page drew it again, and in the second one Open-Meteo refused with HTTP 429 after our own two checks                             |
| Review in a fresh context            | four findings, one of medium severity (Tab never left the map), all fixed. Only the coordinator read the fixes a second time; they have tests                                                                |
| Pictures, snow values, prices, links | not checked again                                                                                                                                                                                            |
| Mutation tests                       | deferred by the owner                                                                                                                                                                                        |
| Real phone, screen reader            | not checked, needs the owner                                                                                                                                                                                 |

### v0.11.0 (2026-12-27)

| Check                                  | Result                                                                                                                                                                                                                                                                                                                 |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CI on `main`                           | [green](https://github.com/marcelpetrick/rodelfuchs/actions/runs/52125555768). The [first run of the branch](https://github.com/marcelpetrick/rodelfuchs/actions/runs/52113740069) was red: 98.98 % branch coverage, and a browser test that needed forecasts stored before a fast reload. Both fixed before the merge |
| Release workflow                       | [green](https://github.com/marcelpetrick/rodelfuchs/actions/runs/52125986431), all seven jobs, now with the five pictures of the page                                                                                                                                                                                  |
| `version.json`                         | 0.11.0, commit 688449c                                                                                                                                                                                                                                                                                                 |
| Release page                           | [zip, checksums, both SBOMs, changelog](https://github.com/marcelpetrick/rodelfuchs/releases/tag/v0.11.0); all checksums are right                                                                                                                                                                                     |
| Live check, Chrome 159 and Firefox 162 | The first run found one problem: Open-Meteo answered one request with HTTP 503. The next run was all good, 693 records                                                                                                                                                                                                 |
| Pictures of the public page            | 1440 px in light and dark look right; 390 px not looked at                                                                                                                                                                                                                                                             |
| Review in a fresh context              | six findings of low severity, all fixed. The fixes had no second review; they have tests                                                                                                                                                                                                                               |
| Mutation tests                         | deferred by the owner                                                                                                                                                                                                                                                                                                  |
| Snow values, prices, links             | checked on the same day for v0.10.0, see below                                                                                                                                                                                                                                                                         |
| Real phone                             | not checked, needs the owner                                                                                                                                                                                                                                                                                           |

### v0.10.0 (2026-12-27)

| Check                                   | Result                                                                                                                                                  |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CI on `main`                            | [green](https://github.com/marcelpetrick/rodelfuchs/actions/runs/52110034475)                                                                           |
| Release workflow                        | [green](https://github.com/marcelpetrick/rodelfuchs/actions/runs/52110511342), all seven jobs                                                           |
| `version.json`                          | 0.10.0, commit ebab5d6                                                                                                                                  |
| Release page                            | [zip, checksums, both SBOMs, changelog](https://github.com/marcelpetrick/rodelfuchs/releases/tag/v0.10.0); all checksums are right                      |
| Live check, Chrome 159 and Firefox 162  | all good, 693 records                                                                                                                                   |
| Pictures of the public page             | 1440 px in light and dark, the snow map, the weather, and 390 px in light look right; 390 px in dark not checked                                        |
| Coverage                                | lines 100 %, branches 99.06 %                                                                                                                           |
| Reviews in a fresh context              | two; nine findings of low severity, all fixed                                                                                                           |
| Mutation tests                          | deferred by the owner                                                                                                                                   |
| Snow values                             | eight stations of all four networks compared with the raw answer of their server: the same value, or 1 cm apart when the readings were 10 minutes apart |
| Family prices                           | twelve price pages read: every price that the pages show is the same here. Not seen: the price of a single ride at Rosskopf, and some age limits        |
| Links                                   | 274 addresses opened: one was gone (a mapped run near Großvolderberg). Fixed for v0.11.0                                                                |
| Opening reports                         | five were out of date. Fixed for v0.11.0                                                                                                                |
| Forecast compared with the real weather | not checked                                                                                                                                             |
| Real phone                              | not checked, needs the owner                                                                                                                            |

### v0.9.0 (2026-12-26)

| Check                                   | Result                                                                                                                                                                                                                                                                                |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CI on `main`                            | [green](https://github.com/marcelpetrick/rodelfuchs/actions/runs/52014007350)                                                                                                                                                                                                         |
| Release workflow                        | [green](https://github.com/marcelpetrick/rodelfuchs/actions/runs/52014388843), all seven jobs                                                                                                                                                                                         |
| `version.json`                          | 0.9.0, commit 3d3e42c                                                                                                                                                                                                                                                                 |
| Release page                            | [zip, checksums, both SBOMs, changelog](https://github.com/marcelpetrick/rodelfuchs/releases/tag/v0.9.0); all checksums are right                                                                                                                                                     |
| Live check, Chrome 159 and Firefox 162  | The first run failed in both browsers and the second in Chrome: Open-Meteo answered some requests with an error. Later runs, one browser at a time and then both, were all good with 693 records. Likely cause, not proven: the limit of 600 calls a minute; one visit used about 280 |
| Pictures of the public page             | 390 and 1440 px in light look right; dark not checked                                                                                                                                                                                                                                 |
| Reviews in a fresh context              | all findings fixed, except the old picture of the snow map in the README                                                                                                                                                                                                              |
| Mutation tests                          | deferred by the owner                                                                                                                                                                                                                                                                 |
| Rollback workflow                       | tried on GitHub before this release: to v0.8.0 and back to v0.8.1, both green                                                                                                                                                                                                         |
| Forecast compared with the real weather | not checked                                                                                                                                                                                                                                                                           |
| Snow values, family prices              | not checked again                                                                                                                                                                                                                                                                     |
| Links to the official warnings          | all eight addresses answered with HTTP 200                                                                                                                                                                                                                                            |
| Real phone                              | not checked, needs the owner                                                                                                                                                                                                                                                          |

### v0.8.1 (2026-12-26)

| Check                                  | Result                                                                                                                                                                  |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CI on `main`                           | [green](https://github.com/marcelpetrick/rodelfuchs/actions/runs/51953269173)                                                                                           |
| Release workflow                       | [green](https://github.com/marcelpetrick/rodelfuchs/actions/runs/51953676908), all seven jobs                                                                           |
| `version.json`                         | 0.8.1, commit 5e751b3                                                                                                                                                   |
| Release page                           | [zip, checksums, both SBOMs, changelog](https://github.com/marcelpetrick/rodelfuchs/releases/tag/v0.8.1); all checksums are right; the page has the same two SBOM files |
| Live check, Chrome 159 and Firefox 162 | all good, 693 records                                                                                                                                                   |
| Coverage                               | lines 100 %, branches 99.08 %                                                                                                                                           |
| Mutation tests                         | deferred by the owner                                                                                                                                                   |
| Dependencies                           | all current except TypeScript (D-008); `npm audit`: 0 findings. Dependabot alerts are switched off, so not checked                                                      |
| Documents                              | 150 relative and 212 external links read; one broken link in AGENTS.md waits for the owner. All five diagrams and all README pictures show on GitHub                    |
| Rollback workflow                      | not tried on GitHub yet                                                                                                                                                 |
| Real phone                             | not checked, needs the owner                                                                                                                                            |

### v0.8.0 (2026-12-26)

| Check                                   | Result                                                                                                                                                                                                                                                                         |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| CI on `main`                            | [green](https://github.com/marcelpetrick/rodelfuchs/actions/runs/51950829664). The [run before](https://github.com/marcelpetrick/rodelfuchs/actions/runs/51947612426) was red: with the wide font of the runners the weather did not fit on small phones. Fixed before the tag |
| Release workflow                        | [green](https://github.com/marcelpetrick/rodelfuchs/actions/runs/51951188640), all seven jobs                                                                                                                                                                                  |
| `version.json`                          | 0.8.0, commit 3f7fbcc                                                                                                                                                                                                                                                          |
| Release page                            | [zip, checksums, both SBOMs, changelog](https://github.com/marcelpetrick/rodelfuchs/releases/tag/v0.8.0); all checksums are right; the page has the same two SBOM files                                                                                                        |
| Live check, Chrome 159 and Firefox 162  | all good, 693 records                                                                                                                                                                                                                                                          |
| Weather on the public page, Chrome      | fields, slider, and the forecast of a point with the real forecast; no message in the console                                                                                                                                                                                  |
| Pictures of the public page             | 320, 390 and 1440 px in light, 1440 px in dark                                                                                                                                                                                                                                 |
| Reviews in a fresh context              | two rounds. All findings of high and medium severity are fixed, the low ones too. The last fixes had no third review; they have tests                                                                                                                                          |
| Forecast compared with the real weather | not checked                                                                                                                                                                                                                                                                    |
| Rollback workflow                       | not tried on GitHub yet                                                                                                                                                                                                                                                        |
| Snow values, family prices, links       | not checked again                                                                                                                                                                                                                                                              |
| Real phone                              | not checked, needs the owner                                                                                                                                                                                                                                                   |

### v0.7.1 (2026-12-26)

| Check                                  | Result                                                                                                                                                                  |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CI on `main`                           | [green](https://github.com/marcelpetrick/rodelfuchs/actions/runs/51937898841)                                                                                           |
| Release workflow                       | [green](https://github.com/marcelpetrick/rodelfuchs/actions/runs/51938140354), all seven jobs                                                                           |
| `version.json`                         | 0.7.1, commit 1c053c7                                                                                                                                                   |
| Release page                           | [zip, checksums, both SBOMs, changelog](https://github.com/marcelpetrick/rodelfuchs/releases/tag/v0.7.1); all checksums are right; the page has the same two SBOM files |
| Live check, Chrome 159 and Firefox 162 | all good, 693 records                                                                                                                                                   |
| Snow map on the public page, Chrome    | 0 cm in Innsbruck, Mayrhofen, Kufstein, Lienz and Landeck, 8 cm in Garmisch, "no data" in Munich; the same at zoom 8 and 11                                             |
| Review in a fresh context              | one round, no high finding; one medium and three low ones fixed                                                                                                         |
| Real phone                             | not checked, needs the owner                                                                                                                                            |

## Earlier releases

### v0.7.0 (2026-12-25)

| Check                                  | Result                                                                                                                                                                                                       |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| CI on `main`                           | [green](https://github.com/marcelpetrick/rodelfuchs/actions/runs/51848242206)                                                                                                                                |
| Release workflow                       | [green](https://github.com/marcelpetrick/rodelfuchs/actions/runs/51848574678), all seven jobs                                                                                                                |
| `version.json`                         | 0.7.0, commit 1526450                                                                                                                                                                                        |
| Release page                           | [zip, checksums, both SBOMs, changelog](https://github.com/marcelpetrick/rodelfuchs/releases/tag/v0.7.0); all checksums are right; the page has the same two SBOM files                                      |
| Live check, Chrome 159 and Firefox 162 | all good, 693 records                                                                                                                                                                                        |
| Snow map on the public page, Chrome    | 0 cm in Innsbruck, Mayrhofen, Kufstein, Lienz and Landeck, 12 cm in Garmisch, "no data" in Munich; the same at zoom 8 and 11                                                                                 |
| Pictures of the public page            | 320, 390 and 1440 px in light, 1440 px in dark                                                                                                                                                               |
| Reviews in a fresh context             | three rounds. All findings of high and medium severity are fixed; five low ones are in the [plan](plan.md#next)                                                                                              |
| Open question                          | One browser test for the snow map failed once in Firefox before the release and passed in all later runs. The likely cause, a web worker that never answers, now has a limit of 10 seconds. It is not proven |
| Rollback workflow                      | not tried on GitHub yet                                                                                                                                                                                      |
| Snow values, family prices, links      | not checked again                                                                                                                                                                                            |
| Real phone                             | not checked, needs the owner                                                                                                                                                                                 |

### v0.6.1 (2026-12-25)

| Check                                   | Result                                                                                                                                                                  |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CI on `main`                            | [green](https://github.com/marcelpetrick/rodelfuchs/actions/runs/51833406513)                                                                                           |
| Release workflow                        | [green](https://github.com/marcelpetrick/rodelfuchs/actions/runs/51835720570), all seven jobs                                                                           |
| `version.json`                          | 0.6.1, commit 714261b                                                                                                                                                   |
| Release page                            | [zip, checksums, both SBOMs, changelog](https://github.com/marcelpetrick/rodelfuchs/releases/tag/v0.6.1); all checksums are right; the page has the same two SBOM files |
| Live check, Chrome 159 and Firefox 162  | all good, 693 records                                                                                                                                                   |
| Pictures of the public page             | 320, 390 and 1440 px in light, 1440 px in dark; no sideways scrolling                                                                                                   |
| Family prices and closures              | Blomberg, Wallberg, Serles, Pinnisalm and Elfer compared with the page of the operator on 25 December, 19:21                                                            |
| Review of the change in a fresh context | 2 medium and 4 low findings. Five fixed; the family field of Blomberg stays open with the reason in [destinations](destinations.md#known-weak-points)                   |
| Rollback workflow                       | not tried on GitHub yet                                                                                                                                                 |
| Snow values, links                      | not checked again                                                                                                                                                       |
| Real phone                              | not checked, needs the owner                                                                                                                                            |

### v0.6.0 (2026-12-25)

| Check                                         | Result                                                                                                                                                                                                                                                                                               |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CI on `main`                                  | [green](https://github.com/marcelpetrick/rodelfuchs/actions/runs/51777182809). The [run before](https://github.com/marcelpetrick/rodelfuchs/actions/runs/51772225332) was red: "About" did not fit into the toolbar at 900 px with the fonts of the runner. Fixed, with a test that uses a wide font |
| Release workflow                              | [green](https://github.com/marcelpetrick/rodelfuchs/actions/runs/51779226106), all seven jobs                                                                                                                                                                                                        |
| `version.json`                                | 0.6.0, commit 46195e3                                                                                                                                                                                                                                                                                |
| Release page                                  | [zip, checksums, both SBOMs, changelog](https://github.com/marcelpetrick/rodelfuchs/releases/tag/v0.6.0); all checksums are right; the page has the same two SBOM files                                                                                                                              |
| Live check, Chrome 159 and Firefox 162        | all good, 693 records                                                                                                                                                                                                                                                                                |
| Languages on the public page                  | all five switched in Chrome; the texts were compared with the German ones, but no native speaker has read them                                                                                                                                                                                       |
| Pictures of the public page                   | 320, 390 and 1440 px in light, 1440 px in dark; no sideways scrolling                                                                                                                                                                                                                                |
| Review of the whole change in a fresh context | 1 medium and 5 low findings, all fixed before the release. The fixes were checked with tests, not with a second review                                                                                                                                                                               |
| Coverage                                      | lines 100 %, branches 99.09 %                                                                                                                                                                                                                                                                        |
| Rollback workflow                             | not tried on GitHub yet                                                                                                                                                                                                                                                                              |
| Snow values, family prices, links             | not checked again; the place data did not change                                                                                                                                                                                                                                                     |
| Real phone                                    | not checked, needs the owner                                                                                                                                                                                                                                                                         |

### v0.5.0 (2026-12-25)

| Check                                  | Result                                                                                                                                              |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| CI on `main`                           | [green](https://github.com/marcelpetrick/rodelfuchs/actions/runs/51760974299)                                                                       |
| Release workflow                       | [green](https://github.com/marcelpetrick/rodelfuchs/actions/runs/51760977984), all seven jobs, after a wait of about 35 minutes for a free runner   |
| `version.json`                         | 0.5.0, commit 47ef6ea                                                                                                                               |
| Release page                           | [zip, checksums, both SBOMs, changelog](https://github.com/marcelpetrick/rodelfuchs/releases/tag/v0.5.0); all checksums are right                   |
| SBOM                                   | SPDX 2.3 and CycloneDX 1.5; the same files on the release, in the zip and on the page. Checked with our own rules, not against the official schemas |
| Live check, Chrome 159 and Firefox 162 | all good, 693 records                                                                                                                               |
| Pictures of the public page            | 1440 px only; the look did not change since v0.4.0                                                                                                  |
| Snow values, family prices, links      | not checked again; the place data did not change                                                                                                    |
| Real phone                             | not checked, needs the owner                                                                                                                        |

### v0.4.0 (2026-12-25)

| Check                                         | Result                                                                                                                           |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| CI on `main`                                  | [green](https://github.com/marcelpetrick/rodelfuchs/actions/runs/51704501115)                                                    |
| Release workflow                              | [green](https://github.com/marcelpetrick/rodelfuchs/actions/runs/51704502881), all seven jobs, with the check of the public page |
| `version.json`                                | 0.4.0, commit 40f7229                                                                                                            |
| Release page                                  | [zip, checksums, SBOM, changelog](https://github.com/marcelpetrick/rodelfuchs/releases/tag/v0.4.0)                               |
| Live check, Chrome 159 and Firefox 162        | all good, 693 records                                                                                                            |
| Pictures of the public page                   | 320, 390 and 1440 px, light and dark, no sideways scrolling; back from a place leads to the list                                 |
| Review of the whole change in a fresh context | 11 findings, all fixed before the release                                                                                        |
| Coverage                                      | lines 100 %, branches 99.1 %; the gate for branches is now 99 %                                                                  |
| Snow values, family prices, links             | not checked again; the place data did not change                                                                                 |
| Real phone                                    | not checked, needs the owner                                                                                                     |

Known limit: the weather service allows 600 places per minute for one internet address, and one first visit needs about 250. After several visits from one address in a minute the page says "Wetter fehlt gerade" and tries again after 15 minutes.

### v0.3.0 (2026-12-25)

| Check                                  | Result                                                                                                                           |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| CI on `main`                           | [green](https://github.com/marcelpetrick/rodelfuchs/actions/runs/51698905268)                                                    |
| Release workflow                       | [green](https://github.com/marcelpetrick/rodelfuchs/actions/runs/51698907927), all seven jobs, with the check of the public page |
| `version.json`                         | 0.3.0, commit 5afe02b                                                                                                            |
| Release page                           | [zip, checksums, SBOM, changelog](https://github.com/marcelpetrick/rodelfuchs/releases/tag/v0.3.0)                               |
| Live check, Chrome 159 and Firefox 162 | all good, 693 records                                                                                                            |
| Pictures of the public page            | 320, 390 and 1440 px, light and dark, no sideways scrolling. On a phone the credit line covers the scale                         |
| Links of the 16 new places             | all 26 answer                                                                                                                    |
| Snow values, family prices             | not checked again; the values from v0.2.0 did not change                                                                         |
| Real phone                             | not checked, needs the owner                                                                                                     |

### v0.2.0 (2026-12-24)

| Check                                     | Result                                                                                                                              |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| CI on `main`                              | [green](https://github.com/marcelpetrick/rodelfuchs/actions/runs/51682458927)                                                       |
| Release workflow                          | [green](https://github.com/marcelpetrick/rodelfuchs/actions/runs/51682462022), with the check of the public page                    |
| `version.json`                            | 0.2.0, commit 912e92b                                                                                                               |
| Release page                              | [zip, checksums, SBOM, changelog](https://github.com/marcelpetrick/rodelfuchs/releases/tag/v0.2.0)                                  |
| Live check, Chrome 159 and Firefox 162    | all good, 677 records                                                                                                               |
| Pictures of the public page               | 320, 390 and 1440 px, light and dark, no sideways scrolling                                                                         |
| Five snow values (page = source, rounded) | Raucheggen 65 cm (source 64.9), Dresdner Hütte 55, Obertilliach 18, Graun Schöneben 69, Campill Kreuzkofeljoch 87; 2026-12-25 00:01 |
| Links                                     | 77 of 78 links in the place data answer; `www.blombergbahn.de` did not answer from here                                             |
| Three family prices                       | Ladurns 17/12 €, Obere Firstalm parking 8/11 €, Alpsee 21/15/7 €: equal to the pages of the operators                               |
| Real phone                                | not checked, needs the owner                                                                                                        |

### v0.1.0 (2026-12-24)

| Check                     | Result                                                                                                           |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| CI on `main`              | red on 17c8811: a reset connection ended the Chrome test run after 17 of 17 passed tests. Fixed in 1247c2b       |
| Release workflow          | [green](https://github.com/marcelpetrick/rodelfuchs/actions/runs/51679885742), with the check of the public page |
| `version.json`            | 0.1.0, commit 7dd42a1                                                                                            |
| Release page              | [zip, checksums, SBOM, changelog](https://github.com/marcelpetrick/rodelfuchs/releases/tag/v0.1.0)               |
| Live check, Chrome 159    | all good, 667 records                                                                                            |
| Live check, Firefox 162   | all good, 667 records                                                                                            |
| Pictures                  | 390 px and 1440 px light, 1440 px dark, seen before the release with live data                                   |
| Five snow values compared | not checked                                                                                                      |
| Three official links      | not checked                                                                                                      |
| Three family prices       | not checked                                                                                                      |
| Real phone                | not checked, needs the owner                                                                                     |
