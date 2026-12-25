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
