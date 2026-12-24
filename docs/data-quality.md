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

| Value      | Limit                   |
| ---------- | ----------------------- |
| Status     | 6 hours                 |
| Snow depth | 24 hours                |
| Price      | 30 days after the check |

A value is also old when its `validUntil` has passed. A status or snow value without `observedAt` is always old, because nobody knows its age. A time more than 15 minutes in the future is an error and does not count as fresh.

## Status

| Last report                | Fresh             | Old                                 |
| -------------------------- | ----------------- | ----------------------------------- |
| open, partly open, planned | shown as reported | shown as **unknown**, marked as old |
| closed                     | closed            | last known closed, marked as old    |
| none                       | –                 | unknown                             |

"Open" from yesterday is not "open" today. "Closed" stays, because a needless trip is worse than a needless phone call. So on the morning of 25 December no place is shown as open because of the registry. Only a live source can do that.

**Known limit:** "closed" also stays after the end that the source named. Alpsee Bergwelt and Alpspitze announced that they open again on 26 December. Their notes say so. The status stays "last known closed" until somebody updates the entry.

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
- Discounts with a guest card are not included.
- A price can have a condition, for example "with a paying adult". The condition is stored with the price.

## Distance

The distance is a straight line from the start point to the place. The drive is longer.

## The same place from two sources

A live place and a registry place are the same when they are at most 3 km apart and have a similar name. The checked facts of the registry stay. For status and snow the newer value wins.

## Limits

- The registry is a hand-checked list. It is not complete.
- An operator can change status and prices at any time.
- The page does not judge avalanche danger, ice or the state of a run.
