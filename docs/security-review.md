# Security review

This page shows what we checked for security, what is open and what the limits are.
Checked on 27 December 2026 for v0.10.0. The findings of that check are fixed in v0.11.0. How to report a problem: [SECURITY.md](../.github/SECURITY.md).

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

| Point               | State                                                                                                                                                                                                                                                                                                                                                            |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Policy              | Not changed. The page asks `https://api.open-meteo.com`, which was allowed before                                                                                                                                                                                                                                                                                |
| Foreign data        | The page reads only numbers with the expected unit. Anything else becomes "no data". A download ends after 15 seconds                                                                                                                                                                                                                                            |
| Privacy             | Open-Meteo already gets the IP address of each visitor. New: it gets the point that somebody taps while the layer is on, and the position of a station that somebody opens. A shared link can switch the layer on. The text about privacy says that these points go to Open-Meteo                                                                                |
| Load on the service | One request for 120 points an hour. After a failure the page waits 15 minutes, or until the connection is back, or until somebody presses "Noch einmal" or switches the layer on. After the limit it asks nothing for 60 seconds                                                                                                                                 |
| Storage             | The page uses the answer for the 120 fields for one hour. It stays in sessionStorage until the tab is closed, a new download replaces it, or somebody presses "clear cache". It is the same for every visitor. Single points are not stored, because they tell where somebody has looked. Stored content goes through the same check as an answer of the service |

## Change for the search and the retry (v0.10.0)

| Point    | State                                                                                                                                                                        |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Policy   | Not changed. No new server                                                                                                                                                   |
| Search   | It runs in the page. The text is not sent, not stored and not in the address. A pasted link clears it. It shows as plain text                                                |
| Position | The start point is now also in the window "Filter". The browser asks for the position only after somebody chooses "Mein Standort". It is not stored and not in a shared link |
| Retry    | After the limit of Open-Meteo, one more request after 60 to 75 seconds, only for places without a fresh forecast. While the tab is hidden, it waits                          |

## Open, needs the owner

Checked again on 29 December 2026: private reporting is off, and `main` is not protected. The other settings were not checked again.

| Setting on GitHub                         | State | Why                                          |
| ----------------------------------------- | ----- | -------------------------------------------- |
| Private vulnerability reporting           | off   | SECURITY.md links to it                      |
| Dependabot alerts and security updates    | off   | tells us about new problems between releases |
| Protection of `main` and of the tags `v*` | off   | a stolen token could push a release          |

## Maintenance pass

Mutation tests: deferred by the owner ([D-005](decisions.md)). All other steps of the pass are in the [release checklist](release-checklist.md).

## Limits

- A policy in a meta tag counts for the page, not for a web worker: a worker needs the policy as a header, and GitHub Pages cannot send one. The worker runs only our own code from our own address and reads the five data servers.
- GitHub Pages cannot send headers. So there is no protection against framing (`frame-ancestors`). The page has no login and no action that a frame could misuse.
- Also without the weather layer, Open-Meteo gets the position of a run from OpenStreetMap that somebody opens, and of up to 25 of them on the visible part of the map. The page says so.
- All pages under the same `github.io` address share the storage of the browser.
- The map tiles and the data servers see the IP address of the visitor. The page says so.
- This was a review of our own code and settings, not a penetration test.
