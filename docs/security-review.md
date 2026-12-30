# Security review

This page shows what we checked for security, what is open and what the limits are.
As of 30 December 2026, for v0.16.1. How to report a problem: [SECURITY.md](../.github/SECURITY.md).

- 27 December 2026: check of the whole project. Its findings are fixed in v0.11.0. The table shows its results.
- 29 December 2026: check of the own position and of what the browser stores. Its two findings are fixed in v0.16.0, see [below](#change-for-the-own-position-v0160). We also looked again for `innerHTML`, `eval` and `document.write` in `src` and at the commits of the actions. We did not repeat the other rows.

| Check                                         | Result                                                                                                                                                                                                          |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Known problems in packages                    | `npm audit`: 0. The override for `katex` (Markdown linter only) is still needed: the linter asks for 0.16, the fix came with 0.18.2                                                                             |
| Secrets in the whole Git history              | none found with patterns for GitHub, AWS, Google, Slack and private keys                                                                                                                                        |
| Foreign text on the page                      | becomes plain text; no `innerHTML`, `eval` or `document.write` in `src`                                                                                                                                         |
| Links from data                               | only `http://` and `https://`, opened with `noopener`                                                                                                                                                           |
| Content-Security-Policy                       | for the page: own files, map tiles, five data servers and one folder with heights; no "unsafe". The build fails when the policy cannot be written into the page. It does not cover the web worker, see "Limits" |
| Install scripts of packages                   | off (`.npmrc`), on every machine and in the pipeline                                                                                                                                                            |
| Size of an answer                             | the page stops reading after 8 MB, for a height tile after 1 MB. The largest real answer has 1 MB                                                                                                               |
| Stored records                                | checked again before use. A broken one counts as "nothing stored"                                                                                                                                               |
| Workflows                                     | actions fixed to a commit, read-only by default, no secrets, no `pull_request_target`                                                                                                                           |
| Downloaded tools                              | fixed version with a checked SHA-256                                                                                                                                                                            |
| Secret scanning and push protection on GitHub | on                                                                                                                                                                                                              |

## Change for the snow map (REQ-088)

| Point          | State                                                                                                                                                                                                                                                                                                 |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Policy         | `connect-src` also allows `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/`. Only this folder, because the same host serves files of anybody                                                                                                                                                 |
| Redirects      | A browser does not compare the folder after a redirect. The host could then send another of its files. The page would only try to read it as heights                                                                                                                                                  |
| Foreign files  | The decoder accepts one kind of PNG with 256 x 256 points and stops at anything else, before it unpacks the file. The file itself is loaded first: at most 1 MB and 15 seconds. The result is only numbers                                                                                            |
| Privacy        | Amazon sees the IP address of the visitor and which part of the map is open, but only while the snow map is on and the map is at zoom 8 or closer. A tap asks for the tile of that point, about 13 km wide. A shared link can switch the snow map on. The page names Amazon in its text about privacy |
| New web worker | It gets its files from the page and never uses the network                                                                                                                                                                                                                                            |

## Change for the weather on the map (REQ-089)

| Point               | State                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Policy              | Not changed. The page asks `https://api.open-meteo.com`, which was allowed before                                                                                                                                                                                                                                                                                                                                                              |
| Foreign data        | The page reads only numbers with the expected unit. Anything else becomes "no data". A download ends after 15 seconds                                                                                                                                                                                                                                                                                                                          |
| Privacy             | Open-Meteo already gets the IP address of each visitor. New: it gets the point that somebody taps while the layer is on, and the position of a station that somebody opens. A shared link can switch the layer on. The text about privacy says that these points go to Open-Meteo                                                                                                                                                              |
| Load on the service | One request for 120 points an hour. After a failure the page waits 15 minutes, or until the connection is back, or until somebody presses "Noch einmal" or switches the layer on. After the limit it asks nothing for 60 seconds                                                                                                                                                                                                               |
| Storage             | The page uses the answer for the 120 fields for one hour. It stays in sessionStorage until the tab is closed, a new download replaces it, or somebody presses "clear cache". It is the same for every visitor. Single points are not stored, because they tell where somebody has looked. Since v0.16.0 this is also true for the forecasts of runs from OpenStreetMap. Stored content goes through the same check as an answer of the service |

## Change for the search and the retry (v0.10.0)

| Point    | State                                                                                                                                                                                                                                                |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Policy   | Not changed. No new server                                                                                                                                                                                                                           |
| Search   | It runs in the page. The text is not sent, not stored and not in the address. A pasted link clears it. It shows as plain text                                                                                                                        |
| Position | The start point is now also in the window "Filter". The browser asks for the position only after somebody chooses "Mein Standort". It is not stored. Up to v0.15.0 a shared link could give it away, see [below](#change-for-the-own-position-v0160) |
| Retry    | After the limit of Open-Meteo, one more request after 60 to 75 seconds, only for places without a fresh forecast. While the tab is hidden, it waits                                                                                                  |

## Change for the own position (v0.16.0)

| Point                           | State                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Finding 1, medium, since v0.1.0 | "Luftlinie" on an open place showed the own position and the place together. The address then named the middle of the map and the place. Both together gave the position to a few metres. It was in a copied link and in the history of the browser                                                                                                                   |
| Position                        | The map still shows the whole line. The address, the history and a copied link keep the last view before it, also after a zoom, a small move, another window size, another language or another start point. A new view goes into the address only when it does not depend on the position: the start view, all places, a place that the page shows on the map, a link |
| Distance filter                 | With "Mein Standort" and a largest distance, "all places" shows the places around the visitor. The page treats this view in the same way                                                                                                                                                                                                                              |
| Way back to a public view       | The map jumps there and does not slide. After a slide it stops up to a pixel beside its goal, and that small rest came from the view before                                                                                                                                                                                                                           |
| Old links                       | A link that somebody copied before v0.16.0 stays as it is. The page cannot change it                                                                                                                                                                                                                                                                                  |
| Finding 2, low                  | The browser kept the forecasts of runs from OpenStreetMap. The page asks for them only when somebody opens such a run or looks at its region, so the storage told where                                                                                                                                                                                               |
| Single points                   | The page does not store these forecasts any more and removes the old ones at the next start. The forecasts of the checked places stay for offline use: the page loads them for every visitor                                                                                                                                                                          |
| Tests                           | `tests/unit/ui/position.test.ts` runs each way for three positions and compares the address, the history, the storage and the copied link. `tests/unit/data/engine.test.ts` checks the stored forecasts                                                                                                                                                               |

## Settings on GitHub

Switched on by order of the owner on 30 December 2026 (D-138) and read back from GitHub:

| Setting on GitHub                         | State | What it does                                                                                                                            |
| ----------------------------------------- | ----- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Private vulnerability reporting           | on    | SECURITY.md links to it                                                                                                                 |
| Dependabot alerts and security updates    | on    | tells us about new problems between releases and opens a pull request with the fix                                                      |
| Protection of `main` and of the tags `v*` | on    | nobody can delete `main` or rewrite its history, and nobody can move or delete a release tag. Normal pushes and new tags work as before |

The first alert came at once: a medium one in `minimatch` 11.0.22 ([GHSA-p9q2-3w37-w9wr](https://github.com/advisories/GHSA-p9q2-3w37-w9wr)). Only the lint tools use it; it is not on the public page. v0.16.1 has 11.0.31.

## Maintenance pass

Mutation tests: deferred by the owner ([D-005](decisions.md)). All other steps of the pass are in the [release checklist](release-checklist.md).

## Limits

- The protection of `main` and `v*` stops only deleting and rewriting. Somebody with a stolen token that may write can still push a commit and a new tag, and so publish a release.
- A policy in a meta tag counts for the page, not for a web worker: a worker needs the policy as a header, and GitHub Pages cannot send one. The worker runs only our own code from our own address and reads the five data servers.
- GitHub Pages cannot send headers. So there is no protection against framing (`frame-ancestors`). The page has no login and no action that a frame could misuse.
- Also without the weather layer, Open-Meteo gets the position of a run from OpenStreetMap that somebody opens, and of up to 25 of them on the visible part of the map. The page says so.
- All pages under the same `github.io` address share the storage of the browser.
- The map tiles and the data servers see the IP address of the visitor. The page says so.
- The server of the map tiles sees which part of the map is open. While the map shows the line from the own position, this part contains the position, but the page never sends the position itself. Open-Meteo gets the unchecked runs in this part, when there are at most 25.
- A favourite stays in the storage until somebody removes it, also when it is a run from OpenStreetMap.
- This was a review of our own code and settings, not a penetration test.
