# Release checklist

Copy this list for each release into "Results" and fill in what you saw. Write "not checked" when you
did not check something. Never write a result that you did not see.

## List

| Check                                                        | Evidence to write down                    |
| ------------------------------------------------------------ | ----------------------------------------- |
| CI on `main` is green                                        | link to the run                           |
| Release workflow is green, with the check of the public page | link to the run                           |
| `version.json` shows the version and commit of the tag       | commit                                    |
| Release page lists zip, `SHA256SUMS`, SBOM and changelog     | link                                      |
| `npm run live-smoke` in Chrome                               | browser version, number of loaded sources |
| `npm run live-smoke` in Firefox                              | browser version, number of loaded sources |
| Pictures at 390 px and 1440 px look right, light and dark    | files                                     |
| Five snow values compared with the page of their source      | station, value there, value here, time    |
| Three official links open the right page                     | links                                     |
| Three family prices compared with the price list             | place, price there, price here            |
| Check on a real phone                                        | device and browser, or "not checked"      |
| Known limits are in the README or on the page                | list                                      |

## Results

No release yet.
