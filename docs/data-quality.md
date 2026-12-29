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

| Case                                                                                       | Reason                                                                                                                                                                                               |
| ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fewer than 3 stations up to 40 km away                                                     | Too little for a line                                                                                                                                                                                |
| No station up to about 19 km away                                                          | The colour gets weaker before this limit                                                                                                                                                             |
| More than about 250 m above the highest of these stations                                  | Nobody measures there. Up to this limit the depth does not grow above the value at the highest station                                                                                               |
| More than about 250 m below the lowest one, when that one has snow or is the only bare one | The snow may end somewhere between them, or the one reading may be wrong. Only when the lowest station and a second one up to 40 km away measured less than 5 cm, the valley below can count as bare |
| The map is further out than zoom 8                                                         | The heights are too coarse there: a valley would get the snow of its mountains. The page asks to zoom in                                                                                             |
| The heights of the ground are not there yet, or did not load                               | A download may take 15 seconds. After that the hatching stays, and the page says so once. When the web worker says nothing for 10 seconds, the page calculates without it                            |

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

**A station that wrongly reports bare ground.** The test in step 2 cannot find it at the depths of this snapshot. The deepest reading is 196 cm, and "too little" starts at 250 cm. We set each of the 164 stations with 5 cm or more to 0, one at a time: the test found none, also with many others around.

- **No sharper test.** We tried this rule: two others that lie no higher both have much more snow. To keep every right station, also with three times the snow, it must start at about 150 cm. Of the values 50, 75, 100, 150 and 250 cm, that is the first without a false alarm. There fewer than 1 in 1,000 pairs of neighbours find a wrong zero, and only 19 of 127 stations with 50 cm or more have such a pair up to 40 km away. The snapshot is one day, and only two of its stations have fewer than three others up to 40 km away. Both are in low valleys, and the others around them are bare too. So it cannot prove such a rule.
- **Less trust instead.** The worst effect was in the valley: one reading of 0 cm made all ground below it bare, at full strength. Now a second station must confirm it. The second one is never lower, so its bare ground is a strong sign.
- **Effect.** We looked at a grid of places and heights around each of the 164 stations. The wrong zeros made 804 values out of "no data". Now 28 of them are left.
- **Price.** On a grid over the whole region with the real readings, 233 of 42,769 values become "no data". No other value changes, no station is left out, and the test above keeps its 202 stations and its error.
- **What is left.** Between the heights of the stations, and up to about 250 m below them, a wrong 0 cm still pulls the values down.

**Limits:** wind, sun, forest and slope are not in the calculation. A single place can be off by half a metre. The map says nothing about avalanches.

## Weather on the map

The weather layer (REQ-089, [D-117](decisions.md#decisions)) shows a **forecast of a model** (Open-Meteo). It never changes the order, the filters or the snow value of a place. The code is in [src/domain/weather-map.ts](../src/domain/weather-map.ts).

**Fields.** The region has 12 × 10 = 120 fields. Each is about 28 km wide and 24 km high. A field shows the model at its centre, not an average. A shower between two centres can be missing. A tap asks for the exact point.

**Look of a field.** The snow line is the height above which it snows. Each field has a low and a high ground: 5 % of its ground lie below the low one, 5 % above the high one. They are in [src/domain/block-heights.ts](../src/domain/block-heights.ts).

| Forecast for the hour                                               | Look                                                       |
| ------------------------------------------------------------------- | ---------------------------------------------------------- |
| Less than 0.1 mm                                                    | dry: the map stays clear                                   |
| Snow line at the high ground or above it, and no snow at the centre | rain: green with drops                                     |
| Snow line 200 m or more below the low ground                        | snow: blue with stars                                      |
| All between them                                                    | rain below, snow above: ochre, with the line, "ab 1.200 m" |
| No amount, or wet without snow line                                 | hatched: "no data"                                         |

So the named height can lie up to 200 m below the low ground. Then it probably snows everywhere, but rain in the valley is possible.

**The table of the ground.** `node scripts/block-heights.ts` makes it from 12 height tiles at zoom 8. The page never does this. With tiles of zoom 9 no value changes by more than 20 m. Run the script again only when the grid changes. It is done when it prints "120 fields from 12 tiles".

**Snow line in frost.** When it snows at the ground of the model, the service puts the line only about 70 m below this ground for each degree of frost. On a mountain with −8 °C it said 2,150 m, and the old rule made "rain" of it. So the page corrects the line:

1. It snows at the centre: the line is not higher than the centre.
2. The centre is below 0 °C: the line is not higher than centre + temperature / 0.0065. The air gets 0.65 °C warmer with each 100 m down.
3. Exception to 2: the line is above the cold centre and it does not snow there. Then warm air lies above a cold valley, and the line stays.

The labels, the sentence and the window at a point use the same corrected line. When it is 200 m or more below the valley of the field, the window says "bis ins Tal".

The colour has four strengths. They start at 0.1, 0.5, 1 and 2.5 mm of water in one hour. The height in a field is rounded to 100 m. It shows from zoom 8, because the fields are too small before.

**Hours.** The forecast for 14 h is the amount from 13 to 14 h. The window at a point writes "13–14 Uhr".

**The day from 9 to 16 h** is the sum of seven hours in Munich time. When they are over, the next day shows. When one hour is missing, the sum is unknown: a sum that is too small would mislead.

**How exact is the snow line?** We do not know. The 200 m are our assumption. We did not compare the forecast with real weather. We only compared the model with itself, in one answer of 26 December with 120 points and 48 hours: the line of the service was up to 255 m away from the rain or snow at the same point. This says nothing about the error of the forecast.

**Check of the rule** with the same answer: of 1,332 wet fields the old rule called 93 "rain" while it snowed at the centre, and 83 "snow" while it rained there. The new rule does neither. `tests/unit/domain/weather-map.test.ts` repeats this for three hours.

**Age.** The page loads the fields again after one hour. When that fails, it shows the old ones and says so. After 12 hours it drops them.

**Limits:** a narrow valley can stay cold and get snow below the line. The layer says nothing about safe roads or runs.

### New snow, temperature and gusts

The same fields can show one number each (REQ-090, [D-124](decisions.md#decisions)). It is rounded first, and the colour follows the rounded number.

| View        | Number                                                                                                     | Limits                                                                                                                                              |
| ----------- | ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| New snow    | the sum in cm from now to the chosen hour. The running hour counts as a whole. One missing hour: "no data" | it counts for the height of the centre of the field in the model: further down it can rain. It is not the snow depth: new snow settles and can melt |
| Temperature | °C at the chosen hour, for the height of the centre of the field in the model                              | about 0.65 °C colder per 100 m up; on clear nights a valley can be colder than the slope                                                            |
| Gusts       | the strongest gust in km/h of the hour before                                                              | summits and ridges can have much more; it is not an official warning                                                                                |

## Gusts and thaw

They come from the weather model (Open-Meteo) for 9 to 16 h, like the rain. From 16 h on they count for the next day. The code is in [src/domain/warnings.ts](../src/domain/warnings.ts), the reasons are in [D-120](decisions.md#decisions).

- **Gusts:** the highest known gust of the hours that are still ahead, from 50 km/h on. The model stands for its grid cell, not for an open ridge.
- **Thaw:** three hours or more with at least 2 °C, and known snow of 1 cm or more that is not out of date.

No line means: nothing to point out, or unknown. It never means calm or cold. The page does not read the official warnings. It only links to them.

## The next days

The details of a place show up to six days from tomorrow on: the weather, the lowest and highest temperature and the new snow. They come from the same weather model and are marked as a model. A missing number is `?`.

## How long a value is fresh

| Value                                        | Limit                      |
| -------------------------------------------- | -------------------------- |
| Status                                       | 6 hours                    |
| Snow depth                                   | 24 hours                   |
| Price                                        | 30 days after the check    |
| Forecast                                     | 1 hour after the download  |
| New snow of the last 24 hours, in the filter | 3 hours after the download |

The order "freshness" uses the time of the last status or snow report. The time of a weather model does not count, because a model is no report from the place.

An old value is marked:

- A snow marker on the map becomes grey and dashed. Its label says "out of date", or "time unknown" when the source gives no time. The details and the comparison say the same.
- An old price gets the mark "out of date" in the details and in the comparison.
- An old forecast gets a warning with its time in the details. After 12 hours it is not shown at all.
- A snow value without a time is dropped 14 days after the download.

A value is also old when its `validUntil` has passed. A status or snow value without `observedAt` is always old, because nobody knows its age. A time more than 15 minutes in the future is an error and does not count as fresh.

Some sources name only the day of a report. Then `observedAt` in the registry is only this day, for example `2026-12-10`. The page shows the day and no time. The age counts from the first minute of the day in Munich, so the report never looks newer than it is.

A time from another year is shown with its year. On 1 January a value of 31 December has its year.

The page looks at the clock once a minute while it is visible, and when somebody comes back to it. So it loads and draws again within about a minute after the computer woke up, when the last download is 15 minutes old. An old forecast also never says "snowing": the cards use the same limit of 1 hour as the filter.

## Status

| Last report                | Fresh             | Old                                 |
| -------------------------- | ----------------- | ----------------------------------- |
| open, partly open, planned | shown as reported | shown as **unknown**, marked as old |
| closed                     | closed            | last known closed, marked as old    |
| closed, its end has passed | –                 | shown as **unknown**, marked as old |
| none                       | –                 | unknown                             |

"Open" from yesterday is not "open" today. "Closed" stays, because a needless trip is worse than a needless phone call. A status that a person checked counts only until midnight in Munich, also when it is younger than 6 hours. So on 25 December no place is shown as open because of the registry. Only a live source can do that.

**A live status is the entry of the operator, not a report of now.** The source gives only the time of the last edit, and an edit of a text also moves it. So the page writes "listed as open" with this time and shows no green sign.

**The end that a source names counts** (D-128). After it, "closed" becomes "unknown", never "open". Write this end as `validUntil` into the registry. Without it, the status stays "last known closed" until somebody updates the entry.

## Unknown facts and filters

The limit of the snow filter works with whole centimetres, as the page shows them: 19.6 cm shows as 20 cm and passes "at least 20 cm". A shared link with a limit for the distance also names the start point, except "my location".

A filter hides a place only when a known fact rules it out. A place with an unknown fact stays, and the page says what is unknown: the way up, the weather, the price. Runs from OpenStreetMap have an unknown way up, so they stay too. Open Data Hub names a way up only when somebody entered it, so a run from there stays also when its entry names only the other one.

The square filter sign on the map means: this place, or one in this group, passes all filters. It does not mean "open" or "safe" ([D-123](decisions.md#decisions)).

The search looks only at the name and the region of the places. Accents do not matter, and "ue" finds "ü". One or two letters count only at the start of a word. When a filter hides a place that was found, the page says how many are hidden.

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
- Some lifts set prices by year of birth. The page knows only the age. When two years are possible, the lower total uses the cheaper year and the higher total the other one. The year changes on 1 January, so such a price can change on this day although nobody edited it.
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
