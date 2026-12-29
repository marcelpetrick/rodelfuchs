# Source audit

Checked on 2026-12-24 between 22:45 and 23:20 CET. The machine-readable list is [registry/sources.json](../registry/sources.json). The page reads its source names, licences and links from that file.

## Result

| Source                       | Browser access     | Records | With snow depth | Lowest and highest depth | Status              |
| ---------------------------- | ------------------ | ------: | --------------: | ------------------------ | ------------------- |
| avalanche.report stations*   | yes, `*`           |     219 |             119 | 0 cm to 153 cm           | replaced, see below |
| South Tyrol weather service  | yes, `*`           |      40 |              25 | 55 cm to 156 cm          | used                |
| GeoSphere Austria TAWES      | yes, `*`           |     134 |              71 | 0 cm to 76 cm            | used                |
| Open Data Hub, snow reports  | yes, echoes origin |      58 |              51 | 10 cm to 198 cm          | used, "reported"    |
| Open Data Hub, sledding runs | yes, echoes origin |      87 |               – | –                        | used                |
| Open-Meteo                   | yes, `*`           |       – |        modelled | –                        | used, "model"       |

\* Counted on the file of avalanche.report. The page now reads the file of Land Tirol with the same format, see [below](#land-tirol-weather-stations).

After the removal of duplicates the page has 450 stations. 266 of them have a snow depth and 39 of these are 0 cm. The counts are from the live run at 23:19 CET. The oldest measured depth was from 13:50 UTC, the newest from 22:10 UTC. Reports of ski areas were up to four days old.

**There is no measured snow depth for Bavaria.** No open network that a browser may read has it. The page shows the modelled value there and must mark it with `~`.

What "checked" means here:

- Real requests from the command line, with the header `Origin: https://marcelpetrick.github.io`.
- One run of the real parsers against the real servers: `LIVE=1 npx vitest run tests/unit/data/live.test.ts`.
- Requests of Chrome 159 and Firefox 162 from the deployed page v0.1.0 on 2026-12-24: every source answered, 667 records (`scripts/live-smoke.ts`).

## Rules for all sources

| Case                                                | Rule                                                                                                                                                                                                                          |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Region                                              | Latitude 46.3 to 48.5, longitude 9.4 to 13.9. Records outside are dropped (`REGION` in `src/data/config.ts`).                                                                                                                 |
| Missing value                                       | `null`, never 0.                                                                                                                                                                                                              |
| Depth from -5 cm to 0 cm                            | 0 cm. Ultrasonic sensors drift a little around bare ground. Dornbirn at 407 m sent -1 cm at 8 °C.                                                                                                                             |
| Depth below -5 cm or above 1000 cm                  | `null`. The sensor is broken.                                                                                                                                                                                                 |
| Change that would need an impossible depth before   | `null`.                                                                                                                                                                                                                       |
| Reading older than 14 days                          | All values become `null`, also when only a program time stamp exists. Without any time the limit counts from the download. The station stays on the map.                                                                      |
| Time in the future (more than 15 minutes) or absent | `null`, which means "time unknown".                                                                                                                                                                                           |
| Answer without any record                           | Counts as broken. It never replaces the last good records.                                                                                                                                                                    |
| Same station in two networks                        | Merged only for the same kind, up to 150 m apart, 30 m in height and 10 cm in depth, or one of them without a depth. On 2026-12-24 this was one pair: Hochfilzen of HD Tirol (no depth) and of GeoSphere (55 cm), 55 m apart. |

Requests are plain GETs without own headers. Each try has 15 seconds. After a timeout, a broken connection or an HTTP 5xx answer there are two more tries with growing, random pauses. HTTP 4xx, also 429, is not repeated at once. Only [Open-Meteo](#open-meteo) gets one later try after 429. At most four requests run at the same time.

## Land Tirol: weather stations

- **Endpoint:** `https://wiski.tirol.gv.at/lawine/produkte/ogd.geojson`
- **Data set:** [open data portal of Austria](https://www.data.gv.at/katalog/datasets/bb43170b-30fb-48aa-893f-51c60d27056f). A browser may read the file (`*`).
- **Format:** the same as the file of avalanche.report, `https://static.avalanche.report/weather_stations/stations.geojson`. That file was checked first, and the page does not use it. The sample, the units and the times below come from that check. The source audit has no separate count for the file that the page reads.
- **Sample:** `{"id":"02cc…","geometry":{"coordinates":[11.751717,47.181266,2020.0]},"properties":{"HS":122.8,"HSD24":60.2,"LT":-2.0,"date":"2026-12-24T22:40:00+01:00","name":"Lämmerbichlalm","operator":"LWD Tirol"}}`
- **Units:** `HS` cm, `HSD24`/`48`/`72` change of the depth in cm, `LT` °C, `WG` km/h.
- **Unit of the wind:** the file does not name it. It must be km/h: the highest gust in the file is 122. As m/s that would be 439 km/h, more than any wind ever measured.
- **Not used:** `N6`/`N24`/`N48`/`N72`. They are precipitation, not snow depth.
- **History (REQ-036):** the file has no series. The page calculates the depth 24, 48 and 72 hours before the reading: `HS` minus `HSD24`, `HSD48` or `HSD72`. It needs no request.
- **Time:** `date` is the time of the reading, with offset. The oldest reading was from 18:10 UTC, most were minutes old.
- **Update:** every hour.
- **Quota:** none found.
- **Licence:** CC BY 4.0 for the stations of the avalanche service (LWD Tirol) and the hydrographic service (HD Tirol). By name the file contains all 140 stations of LWD Tirol and all 78 of HD Tirol.
- **Why not avalanche.report:** its [terms](https://avalanche.report/more/open-data) cover only the stations of the avalanche services and **exclude stations of other operators**. It also asks for a unique User-Agent, and a page cannot set this header.
- **Filter from the licence:** the page shows only stations whose operator is LWD Tirol, HD Tirol or both. In the file of avalanche.report this left out 42 of 261 stations, for example those of power companies and universities. 27 of these have a snow depth.

## South Tyrol weather service

- **Endpoint:** `https://api-weather.services.siag.it/api/v2/station?categoryId=3&lang=de&format=json`
- **Sample:** `{"code":"74200MS","name":"Seiser Alm Zallinger","altitude":2055.0,"hs":"90","n":"14.8","t":"-1.6","ff":"9.7","lastUpdated":"2026-12-24T22:30:00","latitude":"46,5119"}`
- **Units:** `hs` cm, `t` °C, `ff` km/h. Numbers are text. `--` means missing. Coordinates have a decimal comma.
- **Not used:** `n` is precipitation. The source gives no change of the depth.
- **Time:** `lastUpdated` is the local time of South Tyrol without offset. The code converts it with the rules of `Europe/Rome`. The hour that exists twice in autumn becomes the earlier one, so a reading never looks newer than it is.
- **Update:** every 10 minutes. The answer allows caching for 600 seconds.
- **Quota:** none found. **Licence:** CC0, confirmed in the [data portal of the province](https://data.civis.bz.it/de/dataset/p-bz-southtyrolean-weatherservice-weatherstations).

## GeoSphere Austria (TAWES)

- **Endpoints:** `https://dataset.api.hub.geosphere.at/v1/station/current/tawes-v1-10min` with `parameters=SCHNEE,TL` and `station_ids`, and `…/metadata` for names, positions and heights.
- **Sample:** `{"timestamps":["2026-12-24T21:40+00:00","2026-12-24T21:50+00:00"],"features":[{"properties":{"parameters":{"SCHNEE":{"unit":"cm","data":[null,55.0]}},"station":"11339"}}]}`
- **Units:** `SCHNEE` cm (total depth from the snow gauge), `TL` °C.
- **Time:** UTC. **One answer can hold two time steps** while the newest one is filling up. The code takes the newest step that has a value, with the time of that step.
- **Limits:** the station list is split into parts of 100, so an address stays below 1000 characters.
- **Update:** every 10 minutes.
- **Quota:** 5 requests per second and 240 per hour ([documentation](https://dataset.api.hub.geosphere.at/v1/docs/user-guide/request-limit.html)). One refresh needs 3 requests.
- **Licence:** CC BY 4.0, linked on the [data set page](https://data.hub.geosphere.at/dataset/tawes-v1-10min).
- **History (REQ-036):** `https://dataset.api.hub.geosphere.at/v1/station/historical/tawes-v1-10min?parameters=SCHNEE&station_ids=11339&start=2026-12-22&end=2026-12-29&output_format=geojson`. The format is the one of the sample above, with a value every 10 minutes. A browser may read it (`*`). Measured on 2026-12-29: 7 days are 30 kB in 0.4 s, 30 days are 128 kB in 3 s.
- **End of the history:** `end=2026-12-29` gave points only up to the start of that day in UTC. So the page takes the value of today from the current reading. Just after midnight in Munich the value of the day before can be from its first hour; the list names the time of each reading.
- **Requests for the history:** one when somebody opens a station with a depth, one more for 30 days on request. An answer stays in memory for one hour. After HTTP 429 the page asks for no history for one minute. These requests count for the quota above.
- **Doubtful value, not shown:** Pitztaler Gletscher (station 11316, 2864 m) sends 402 cm. Another station 164 m away measured 218 cm at the same time, and no other automatic station that the page uses sent more than 160 cm. The depth of this station stays `null` until somebody has explained it (`DOUBTFUL_SNOW` in the code).

## Open Data Hub South Tyrol: snow reports

- **Endpoint:** `https://tourism.opendatahub.com/v1/Weather/Measuringpoint?active=true`
- **Sample:** `{"Shortname":"1.600 m - Falzeben","SnowHeight":"65","newSnowHeight":"10","LastUpdate":"2026-12-21T10:27:31.81"}`
- **Meaning:** people in the ski areas enter these depths. The kind is therefore `reported`, not `measured`. Reports can differ a lot from a sensor: Sulden Madritsch reports 100 cm, the sensor at the same place measures 57 cm.
- **Time:** `LastUpdate` is local time without offset. `_Meta.LastUpdate` is only the run of the import program and is not used.
- **Program time stamps:** a program wrote `2026-12-15T00:02:51.25` on many points at once. When three or more points share a time stamp, their time counts as unknown, and a 0 counts as an empty field.
- **Not used:** `newSnowHeight` belongs to the day in `LastSnowDate`, not to the last 24 hours. A depth of 0 together with fresh snow counts as unknown.
- **Update:** by hand, not regular. The newest report was 12 hours old, the oldest with a known time four days.
- **Quota:** the answer names a limit of 10 for anonymous users (`x-rate-limit-limit`). The length of the period is not named. One refresh needs 2 requests for both data sets.
- **Dropped:** 12 of 70 active points have no position in the region.
- **Licence:** CC0, named in each record.

## Open Data Hub South Tyrol: sledding runs

- **Endpoint:** `https://tourism.opendatahub.com/v1/ODHActivityPoi?tagfilter=sledging&active=true&language=de`
- **Filter:** the tag `tobbogan run` (spelled like this in the source) must be present. `rail toboggan run` and `alpine bobsled` must be absent. This leaves out alpine coasters and a zip line. One run in Switzerland is left out because the contract has no country code for it.
- **`IsOpen`:** we conclude from the data that operators set it by hand. No documentation of the field was found. It is not a daily report. Runs still say "open" with a last change in May 2025.
- **`LastChange`:** the last edit of the entry, of any field. It is the best time that exists, but an edit of a text also moves it.
- **Rule (our choice, not from the source):** for 6 hours after `LastChange` the page shows "listed as open" or "listed as closed" with this time, never a plain "open". Then "open" becomes unknown and "closed" becomes "last known: closed". After 48 hours the data layer drops both. On 2026-12-24 the limit of 48 hours left 13 runs open and 74 unknown.
- **`IsPrepared`:** false on 94 of 96 entries, so nobody maintains it. Not used.
- **Access:** `FeetClimb` and `LiftAvailable` count only when they are true.
- **Not in the source:** prices, own sleds, snow depth, suitability for families. They stay unknown.
- **Licence:** CC0, named in each record.

## Open-Meteo

- **Endpoint:** `https://api.open-meteo.com/v1/forecast`
- **Units:** taken from the units block of each answer. `snow_depth` is in m and is converted to cm. An unknown unit gives `null`.
- **Meaning:** a model for a grid cell, not a measurement. The elevation of the place corrects the temperature. It does not correct the snow depth.
- **Time:** the answer does not name the time of the model run. `issuedAt` in the contract therefore holds the time of the request.
- **Fresh snow:** the sum of the hourly snowfall of the last 24, 48 or 72 hours. One missing hour makes the sum unknown.
- **Quota:** fewer than 10,000 calls per day, 5,000 per hour and 600 per minute, per IP address ([terms](https://open-meteo.com/en/terms)). One place costs 1.7 calls (header `X-RateLimit-Cost`, 26 December 2026: 68 for 40 places with 17 values). At the start that is up to 296 calls: 68 checked places, 81 of South Tyrol and up to 25 mapped runs in view. With the 120 of the weather layer it is 416. After HTTP 429 the page says that the source takes no more requests, and asks once more after 60 to 75 seconds, only for the missing places. When somebody moves the map to other mapped runs, it can ask earlier. The page asks for up to 40 places at once, and for a place again only when its forecast is older than 45 minutes.
- **Licence:** CC BY 4.0, free of charge only for non-commercial use. The [licence page](https://open-meteo.com/en/licence) asks for a link next to every place that shows the data.

### Weather on the map

Checked on 2026-12-26 with three requests: two for the fields, one for a point.

- **Fields:** 120 points, 7 values for each hour, 48 hours. Answer: HTTP 200 after 0.3 s, 355 kB before compression, `Access-Control-Allow-Origin: *`.
- **Cost:** 120 calls (`X-RateLimit-Cost: 120.0`). Each point counts. The limit was 600 a minute, and 480 were left.
- **The page asks for less:** `precipitation`, `snowfall`, `temperature_2m`, `snowfall_height` and, since v0.13.0, `wind_gusts_10m`. Measured before the gusts were added: HTTP 200, 240 kB, 28 kB compressed, cost 120 calls, no gap.
- **Frost:** when it snows at the ground of the model, `snowfall_height` is only about 70 m per °C below this ground. The page corrects it ([how](data-quality.md#weather-on-the-map)).
- **One point:** 7 values for each hour, 3 days. Measured with 6, before the gusts were added: HTTP 200, 3.6 kB, cost 1 call, 72 hours without a gap.
- **Snow line:** `snowfall_height` in m was there for all 5,760 hours of the sample.
- **Limit reached:** HTTP 429. The page says so and asks nothing for 60 seconds. We did not see a real answer with 429. If it comes without the CORS header, the page can only say that the forecast does not load.

## Terrain Tiles: heights for the snow map

Checked on 2026-12-25. These are heights of the ground, not snow. The page asks for them only while the snow map is on.

- **Endpoint:** `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png`
- **Browser access:** yes, `Access-Control-Allow-Origin: *`. No key and no login.
- **Format:** PNG with 256 x 256 points. Height in m = red × 256 + green + blue / 256 − 32768. The page reads the file with its own decoder, because a canvas may change the colours a little.
- **Zoom:** one level below the zoom of the map, at most 11. So four pictures of the map share one height tile.
- **Size:** 86 to 158 kB for each tile in the Alps. The first view needs 4 to 9 of them.
- **Age:** the tile that we looked at is from 2017. Mountains do not change much; glaciers do.
- **Quota:** none found. The page loads at most four at once, stops downloads that nobody needs any more and keeps 40 tiles in memory.
- **No promise of service:** when the server does not answer, the page says so once and shows the hatching for "no data".
- **Licence and credits:** see [licences](licences.md#heights-for-the-snow-map).

## Rejected

| Source                                                   | Result of the check                                                                                                                            |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Avalanche service Bavaria                                | `https://api-la-dok.bayern.de/public/weather` refuses other origins: HTTP 400, "NO cors allowed". The owner of the data must allow the access. |
| SLF Switzerland                                          | `https://measurement-api.slf.ch/public/api/imis/measurements` has snow depths, but no CORS header.                                             |
| DWD map server                                           | CORS works. No layer has the snow depth. `TOTSNOW` is modelled snowfall since the start of the model run and would be misleading.              |
| DWD open data files                                      | No CORS header.                                                                                                                                |
| Bavarian flood service (HND) and hydrology service (GKD) | HTML pages without CORS header.                                                                                                                |
| Bright Sky                                               | CORS works, but the answer has no snow depth.                                                                                                  |
| GeoSphere Austria, grid `nwp-v1-1h-2500m`                | Forecast with fields of 2.5 km. On 2026-12-26 the newest run was from 4 November 2026, so it is not usable.                                    |
| DWD radar                                                | Checked on 2026-12-26: it covers only Germany. Many of our places are in Austria and South Tyrol.                                              |

A public proxy could reach some of these. The project does not use one: it would see the visitors, could change the values, and would work around the choice of the data owner.

**Next step for Bavaria:** ask the avalanche service of Bavaria to allow the origin `https://marcelpetrick.github.io`.
