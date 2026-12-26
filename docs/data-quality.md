# Data quality

RodelFuchs shows what is known, how old it is and where it comes from. An unknown value stays unknown. This page explains the rules. The code is in [src/domain](../src/domain).

## Every value has a source

Status, price, snow, own sled and family each carry these fields:

| Field        | Meaning                                                             |
| ------------ | ------------------------------------------------------------------- |
| `value`      | The value. `null` = unknown. Unknown is never "0", "free" or "open" |
| `sourceUrl`  | The page with the value                                             |
| `observedAt` | The time that the source gives. `null` = the source gives no time   |
| `fetchedAt`  | The time at which the page was read                                 |
| `validUntil` | The end that the source names, else `null`                          |
| `evidence`   | How strong the value is, see below                                  |
| `notes`      | A short remark in German and English                                |

## How strong a snow value is

Strongest first:

| Evidence       | Meaning                                   |
| -------------- | ----------------------------------------- |
| `direct`       | Measured at the hill or run               |
| `trail-report` | The operator reports it for this run      |
| `station`      | Measured by a snow station near the place |
| `resort`       | Reported by a ski area for its slopes     |
| `model`        | Calculated by a weather model             |
| `unknown`      | No value                                  |

1. The strongest fresh value wins.
2. A fresh weak value beats an old strong value.
3. When every value is old, the strongest one is shown and marked as old.

**A station counts only when it is near**: at most 15 km away and at most 300 m higher or lower. When several stations fit, 100 m of height count like 3 km of distance. A station without a height is not used.

## Snow filter

- **Strict**: only a fresh `direct` or `trail-report` value counts as confirmed.
- **Estimated**: every fresh value counts, also from stations, ski areas and models.

On 24 December 2026 no source gave a depth for a sled run. So no place from the registry passes the strict filter by itself.

## Snow map

The snow map (REQ-088, [D-116](decisions.md#decisions)) shows a **calculated** depth between the stations. It is not a measurement. It never changes the snow value, the order or the filters of the places. The code is in [src/domain/snow-field.ts](../src/domain/snow-field.ts).

How it works:

1. It uses only stations with a measured depth, a known height and a value of the last 24 hours. Reports of ski areas do not count: they describe slopes, often with artificial snow. In a trial they made the error a little larger (18.7 cm instead of 18.0 cm).
2. It leaves out a station whose value is extremely far from what the others say: more than 150 cm above or 250 cm below their estimate, and more than 4 times as much or as little. "Too little" gets more room, because wind and sun really clear a place. The worst station goes first, then the test starts again, because one wrong value also makes its neighbours look wrong. The legend says how many stations are left out. On 25 December no station falls out, and none would with two or three times as much snow. Where the others alone give no value for the map, for example on a high summit or low in a valley, the test still compares, but only from 250 cm on, and for a deep station all readings up to 40 km away count. With fewer than three others around, the test takes their deepest reading and can only find too much snow, never too little: two stations cannot prove that a third one is not bare. When no other station is within 40 km, the test looks up to 58 km away. A station without any other up to there is not tested, and alone it gives no value.
3. For each point of a grid of 5 km it looks at the stations up to 40 km away and draws the line "this much more snow per metre of height" through them. Near stations count more.
4. It adds what the nearest stations have more or less than this line.
5. The height of the ground at each point of the map then gives the depth.
6. Two limits hold the result near the readings, because a line through a few stations can run far above or below all of them:
   - Never more than the deepest reading near the point plus 10 %. "Near" is up to 33 km from the corners of the grid, so never more than 40 km from the point. The 10 % leave room for a place that is a little deeper than every station.
   - Never less than a quarter of the smallest reading near the point, with the same meaning of "near". So ground is never shown as bare when every station around it has 5 cm or more.

The coloured picture uses heights one zoom step coarser than the map. The value of a tapped point always uses the finest heights (zoom 11, about 50 m), so it does not change with the zoom.

It shows a hatching and no value in these cases:

| Case                                                               | Reason                                                                                                                                                                    |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fewer than 3 stations up to 40 km away                             | Too little for a line                                                                                                                                                     |
| No station up to about 19 km away                                  | The colour gets weaker before this limit                                                                                                                                  |
| More than about 250 m above the highest of these stations          | Nobody measures there. Up to this limit the depth does not grow above the value at the highest station                                                                    |
| More than about 250 m below the lowest one, when that one has snow | The snow may end somewhere between them. Only when the lowest station measured less than 5 cm, the valley below it can count as bare                                      |
| The map is further out than zoom 8                                 | The heights are too coarse there: a valley would get the snow of its mountains. The page asks to zoom in                                                                  |
| The heights of the ground are not there yet, or did not load       | A download may take 15 seconds. After that the hatching stays, and the page says so once. When the web worker says nothing for 10 seconds, the page calculates without it |

**How good it is.** The test leaves out one station, calculates its depth from the others and compares. Snapshot of 25 December 2026, 17:34 UTC, 215 stations, 202 of them with enough others around:

| Method                             | Mean error | 8 of 10 stations are closer than |
| ---------------------------------- | ---------: | -------------------------------: |
| One value for all                  |      44 cm |                            63 cm |
| Distance to the stations only      |      38 cm |                            65 cm |
| **Snow map** (height and distance) |      18 cm |                            28 cm |

The snow map takes the height of the ground from its tiles, not from the station. The same test with these heights:

| Zoom of the map | Mean error | 8 of 10 stations are closer than |
| --------------- | ---------: | -------------------------------: |
| 8               |    19.5 cm |                          31.7 cm |
| 9               |    18.5 cm |                          30.2 cm |
| 10              |    18.0 cm |                          28.3 cm |
| 12 and closer   |    18.0 cm |                          28.7 cm |

The page repeats the first test with the stations of the moment. The legend shows its mean error plus 10 %, so the number also holds at zoom 8: about 20 cm on 25 December. `tests/unit/domain/snow-field.test.ts` does all of this with the snapshot. The heights at the stations are in `tests/fixtures/map/heights-2026-12-25.json`.

**Limits:** wind, sun, forest and slope are not in the calculation. A single place can be off by half a metre. The map says nothing about avalanches.

## How long a value is fresh

| Value      | Limit                     |
| ---------- | ------------------------- |
| Status     | 6 hours                   |
| Snow depth | 24 hours                  |
| Price      | 30 days after the check   |
| Forecast   | 1 hour after the download |

The order "freshness" uses the time of the last status or snow report. The time of a weather model does not count, because a model is no report from the place.

An old value is marked:

- A snow marker on the map becomes grey and dashed. Its label says "out of date", or "time unknown" when the source gives no time. The details and the comparison say the same.
- An old price gets the mark "out of date" in the details and in the comparison.
- An old forecast gets a warning with its time in the details. After 12 hours it is not shown at all.
- A snow value without a time is dropped 14 days after the download.

A value is also old when its `validUntil` has passed. A status or snow value without `observedAt` is always old, because nobody knows its age. A time more than 15 minutes in the future is an error and does not count as fresh.

## Status

| Last report                | Fresh             | Old                                 |
| -------------------------- | ----------------- | ----------------------------------- |
| open, partly open, planned | shown as reported | shown as **unknown**, marked as old |
| closed                     | closed            | last known closed, marked as old    |
| none                       | –                 | unknown                             |

"Open" from yesterday is not "open" today. "Closed" stays, because a needless trip is worse than a needless phone call. A status that a person checked counts only until midnight in Munich, also when it is younger than 6 hours. So on 25 December no place is shown as open because of the registry. Only a live source can do that.

**A live status is the entry of the operator, not a report of now.** The source gives only the time of the last edit, and an edit of a text also moves it. So the page writes "listed as open" with this time and shows no green sign.

**Known limit:** "closed" also stays after the end that the source named. Alpsee Bergwelt and Alpspitze announced that they open again on 26 December. Their notes say so. The status stays "last known closed" until somebody updates the entry.

## Unknown facts and filters

A filter hides a place only when a known fact rules it out. A place with an unknown fact stays, and the page says what is unknown: the way up, the weather, the price. Runs from OpenStreetMap have an unknown way up, so they stay too.

A place can be free on foot while its lift costs money. The filters "free" and "costs money" both keep it and say that extras cost money.

## Prices

The price is for one visit of the whole family.

| Result  | Meaning                                                                 |
| ------- | ----------------------------------------------------------------------- |
| free    | The source confirms that nothing costs money                            |
| known   | Every part is known                                                     |
| partial | At least one part is missing, often parking. The total is a lower limit |
| unknown | No price found                                                          |

- The lower total is the cheapest valid visit. The higher total uses, for example, a day pass instead of one ride.
- Some lifts set prices by year of birth. The page knows only the age. When two years are possible, the lower total uses the cheaper year and the higher total the other one.
- When somebody has no listed ticket, the lower limit counts the known tickets of all others. The result is "partial".
- When only one of the two possible years of birth has a price, that price is uncertain. It does not count, and the result is "partial".
- Discounts with a guest card are not included.
- A price can have a condition, for example "with a paying adult". The condition is stored with the price.

## Distance

The distance is a straight line from the start point to the place. The drive is longer.

## The same place from two sources

A live place and a registry place are the same when they are at most 3 km apart and have a similar name. The checked facts of the registry stay. For status and snow the newer value wins. A live status that has expired still replaces an older status of the registry: the place then shows "unknown", not the older "closed".

## Limits

- The registry is a hand-checked list. It is not complete.
- An operator can change status and prices at any time.
- The page does not judge avalanche danger, ice or the state of a run.
