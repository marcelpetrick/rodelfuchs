# RodelFuchs 🦊

[![CI](https://github.com/marcelpetrick/rodelfuchs/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/marcelpetrick/rodelfuchs/actions/workflows/ci.yml)
[![Licence: GPL v3 or later](https://img.shields.io/badge/licence-GPL--3.0--or--later-blue)](LICENSE)
[![Latest release](https://img.shields.io/github/v/release/marcelpetrick/rodelfuchs)](https://github.com/marcelpetrick/rodelfuchs/releases/latest)
[![Coverage: lines](https://img.shields.io/endpoint?url=https%3A%2F%2Fmarcelpetrick.github.io%2Frodelfuchs%2Fbadges%2Flines.json)](docs/workflow.md)
[![Coverage: branches](https://img.shields.io/endpoint?url=https%3A%2F%2Fmarcelpetrick.github.io%2Frodelfuchs%2Fbadges%2Fbranches.json)](docs/workflow.md)
[![Page](https://img.shields.io/website?url=https%3A%2F%2Fmarcelpetrick.github.io%2Frodelfuchs%2F&label=page)](https://marcelpetrick.github.io/rodelfuchs/)
[![SBOM: SPDX](https://img.shields.io/badge/SBOM-SPDX_2.3-blue)](https://marcelpetrick.github.io/rodelfuchs/sbom.spdx.json)
[![SBOM: CycloneDX](https://img.shields.io/badge/SBOM-CycloneDX_1.5-blue)](https://marcelpetrick.github.io/rodelfuchs/sbom.cdx.json)

**Open the map: <https://marcelpetrick.github.io/rodelfuchs/>**

RodelFuchs is a public map for families who plan a sledding trip south of Munich.
It shows snow depths, sledding places, prices and links to the operators.
It needs no login, no app and no server of its own.

_Deutsch: RodelFuchs ist eine öffentliche Karte für Familien, die südlich von München rodeln wollen.
Sie zeigt Schneehöhen, Rodelplätze, Preise und die Seiten der Betreiber._

![The map with the list of places and the quick filters](docs/img/desktop.png)

| On a phone                                              | Dark                                               |
| ------------------------------------------------------- | -------------------------------------------------- |
| ![Suggestions for today on a phone](docs/img/phone.png) | ![The dark theme with a filter](docs/img/dark.png) |

## Use it

1. Open the map. German comes first; you can switch to English.
2. Zoom and move the map. Click a marker or an entry in the list to see its details.
3. Tap a quick filter: free, for small children, local tip, recommended more than once.
4. Read where a snow value comes from. `~` means that it is an estimate: from a station nearby, a ski area or a model, not from the hill. `?` means that nobody knows.
5. **Open the official website before you drive.** Only the operator knows if a run is open today.

## What it cannot do

- It gives no promise that a run is open or safe. It gives no avalanche advice.
- Many operators publish their status only on their own page, and a browser may not read it from here.
  RodelFuchs then shows a value with the date of the check, or "unknown".
- A snow depth from a weather station is not the snow depth on the sledding run.
- Distances are straight lines, not driving distances.

## Data sources

Your browser asks the public sources directly. The list with licences, limits and test results is in
[docs/source-audit.md](docs/source-audit.md). How the project treats the data is in
[docs/data-quality.md](docs/data-quality.md), and the places are in
[docs/destinations.md](docs/destinations.md). The data and the map pictures keep their own licences.

The project has no tracking and sets no cookies. Your settings stay in your browser.
The data sources and the map server see your IP address, as with every website.

## Where to find what

| What                                  | Where                                                                                                                                                                     |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Public page                           | <https://marcelpetrick.github.io/rodelfuchs/>                                                                                                                             |
| Version and commit of the public page | [version.json](https://marcelpetrick.github.io/rodelfuchs/version.json)                                                                                                   |
| Components of the public page (SBOM)  | [sbom.spdx.json](https://marcelpetrick.github.io/rodelfuchs/sbom.spdx.json) (SPDX), [sbom.cdx.json](https://marcelpetrick.github.io/rodelfuchs/sbom.cdx.json) (CycloneDX) |
| Components with exact versions        | [package.json](package.json), [package-lock.json](package-lock.json)                                                                                                      |
| Releases with zip, SBOM and checksums | [Releases](https://github.com/marcelpetrick/rodelfuchs/releases)                                                                                                          |
| GitHub Pages deployments              | [Deployments](https://github.com/marcelpetrick/rodelfuchs/deployments/github-pages)                                                                                       |
| Pipeline runs                         | [CI](https://github.com/marcelpetrick/rodelfuchs/actions/workflows/ci.yml), [Release](https://github.com/marcelpetrick/rodelfuchs/actions/workflows/release.yml)          |

## Build and test

You need Linux, Git, Node.js 24 with npm, Python 3, curl, ShellCheck,
Google Chrome with a matching chromedriver, and Mozilla Firefox.

```bash
git clone https://github.com/marcelpetrick/rodelfuchs.git
cd rodelfuchs
npm ci
npm run dev          # local page with live data
./localPipeline.sh   # every check, the build and the browser tests
```

The last line of `localPipeline.sh` says `Pipeline part "all" passed.` when everything is good.
More in [docs/workflow.md](docs/workflow.md).

## Documents

[Requirements](docs/requirements.md) · [Architecture](docs/architecture.md) ·
[Decisions](docs/decisions.md) · [Operations](docs/operations.md) · [Workflow](docs/workflow.md) ·
[Release checklist](docs/release-checklist.md) · [Timeline](docs/timeline.md) ·
[Plan](docs/plan.md) · [Changelog](docs/CHANGELOG.md) · [Security](.github/SECURITY.md)

## Help

- A place is missing: [suggest it](https://github.com/marcelpetrick/rodelfuchs/issues/new?template=missing-place.yml).
- Something is wrong: [tell us](https://github.com/marcelpetrick/rodelfuchs/issues/new?template=wrong-data.yml).

## Licence

The code is under [GPL-3.0-or-later](LICENSE). Data, map pictures and libraries keep their own licences: [list](docs/licences.md).

The points of the places in `registry/` that come from OpenStreetMap are © OpenStreetMap contributors and available under the [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The GPL does not cover them.
