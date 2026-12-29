# RodelFuchs 🦊

[![CI](https://github.com/marcelpetrick/rodelfuchs/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/marcelpetrick/rodelfuchs/actions/workflows/ci.yml)
[![Licence: GPL v3 or later](https://img.shields.io/badge/licence-GPL--3.0--or--later-blue)](LICENSE)
[![Latest release](https://img.shields.io/github/v/release/marcelpetrick/rodelfuchs)](https://github.com/marcelpetrick/rodelfuchs/releases/latest)
[![Coverage: lines](https://img.shields.io/endpoint?url=https%3A%2F%2Fmarcelpetrick.github.io%2Frodelfuchs%2Fbadges%2Flines.json)](docs/workflow.md)
[![Coverage: branches](https://img.shields.io/endpoint?url=https%3A%2F%2Fmarcelpetrick.github.io%2Frodelfuchs%2Fbadges%2Fbranches.json)](docs/workflow.md)
[![Page](https://img.shields.io/website?url=https%3A%2F%2Fmarcelpetrick.github.io%2Frodelfuchs%2F&label=page)](https://marcelpetrick.github.io/rodelfuchs/)
[![SBOM: SPDX](https://img.shields.io/badge/SBOM-SPDX_2.3-blue)](https://marcelpetrick.github.io/rodelfuchs/sbom.spdx.json)
[![SBOM: CycloneDX](https://img.shields.io/badge/SBOM-CycloneDX_1.5-blue)](https://marcelpetrick.github.io/rodelfuchs/sbom.cdx.json)

**Where is snow today, and where can the kids sled?** One map for families south of Munich.
Free, in your browser, without login or app.

## 👉 [Open the map](https://marcelpetrick.github.io/rodelfuchs/)

_Deutsch: Die Rodelkarte für Familien südlich von München, mit Schneehöhen, Rodelplätzen und Preisen._

[![The map with sledding places, snow stations and suggestions for today](docs/img/desktop.png)](https://marcelpetrick.github.io/rodelfuchs/)

## What you get

- ❄️ **Live snow.** Your browser reads open data from Austria and South Tyrol.
- 🛷 **68 places with sources**, 18 of them local tips. Plus about 190 runs from OpenStreetMap, marked "not checked".
- 🗺️ **Snow map.** One tap colours the mountains by depth, calculated between the stations and marked as calculated.
- 🌦️ **Weather on the map.** The forecast of rain and snow for the next 48 hours, with the height where rain turns into snow. Or choose new snow, temperature or gusts.
- 🔍 **Honest values.** `~` is an estimate, `?` is unknown, and old values say so.
- 👨‍👩‍👧 **Made for families.** The price for your family where we know it, and filters for free places and small children.
- 🌧️ **A plan for today.** Rain moves a place down. If nothing is confirmed, you see which websites are worth a look.
- 🔎 **Find a place by its name**, also without accents or by its Italian name.
- 📈 **Measured snow of the last days** for many stations: is it growing or melting?
- 📣 **It tells you when something fails.** You see which data does not load, why, and when the page tries again.
- 📅 **The next days.** The details of a place show the forecast for up to six days.
- 🌍 **Five languages**: German, English, French, Spanish and Italian. Light and dark, phone and desktop.

[![The snow map: colours show the calculated depth, hatching means that nothing is known](docs/img/snow-map.png)](https://marcelpetrick.github.io/rodelfuchs/#map=8/47.30/11.50&layers=dn)

_The snow map. White valleys are bare, hatched areas have no data._

[![The weather map: the temperature for the next afternoon, one number in each field](docs/img/weather.png)](https://marcelpetrick.github.io/rodelfuchs/#map=8/47.30/11.50&layers=w&weather=temperature)

_The weather map with the temperature. It also shows rain and snow, new snow and gusts. Choose the hour and the view, or tap a point for its own forecast._

| On a phone                                                           | In the dark                                                     |
| -------------------------------------------------------------------- | --------------------------------------------------------------- |
| <img src="docs/img/phone.png" alt="The map on a phone" width="240"/> | <img src="docs/img/dark.png" alt="The dark theme" width="520"/> |

## Use it

1. Open the map and look at the list "Wohin heute?" (where to go today). From 4 pm it plans for tomorrow.
2. Tap a filter, a card or a marker to see the details.
3. **Open the official website before you drive.** Only the operator knows if a run is open today.

The snow at a station is not the snow on the run, and nothing here promises that a run is safe.
RodelFuchs gives no avalanche advice. Distances are straight lines, not driving distances.
Something wrong or missing?
[Suggest a place](https://github.com/marcelpetrick/rodelfuchs/issues/new?template=missing-place.yml) or
[report an error](https://github.com/marcelpetrick/rodelfuchs/issues/new?template=wrong-data.yml).

## Run it yourself

You need Linux, Git and Node.js 26.

```bash
git clone https://github.com/marcelpetrick/rodelfuchs.git
cd rodelfuchs
npm ci
npm run dev          # the page with live data
./localPipeline.sh   # every check, the build and the browser tests
```

The pipeline needs [some more programs](docs/workflow.md#what-you-need). It is good when the last line says
`Pipeline part "all" passed.`

## How it is made

A static page in TypeScript with Leaflet. No server, no cookies, no tracking. The map and data servers
see your IP address, as with every website. The server of the heights sees it only while the snow map is on. Each release is tested in Chrome and Firefox.

[All documents](docs/README.md) · [Releases with checksums](https://github.com/marcelpetrick/rodelfuchs/releases) ·
[Deployments](https://github.com/marcelpetrick/rodelfuchs/deployments/github-pages) (may need a GitHub login) ·
[Packages](package.json) · [Security](.github/SECURITY.md)

## Licence and credits

The code is under [GPL-3.0-or-later](LICENSE). Data, map and libraries keep [their own licences](docs/licences.md).
Snow and weather: Land Tirol, Landeswetterdienst Südtirol, GeoSphere Austria, Open Data Hub Südtirol, Open-Meteo.
Map, and points in `registry/` that come from it: © OpenStreetMap contributors, [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/), not GPL.
