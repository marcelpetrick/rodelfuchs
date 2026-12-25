# Performance

Review of version 0.4.0 on 2026-12-25. All data was invented. No live source was asked.

## Result

Building the list takes about a third less processor time in Firefox.
The total processor time of a page load did **not** change by more than the noise.
The largest cost is still there: the browser lays out all cards each time the list is drawn.

## Method

- **Machine:** Intel Core i9-12900H, 20 threads, Linux, Node 26.15.0, Firefox 162.0.1, headless.
- **Load:** other programs kept the machine very busy (load average 50 to 106). So the tables show
  processor time, not time on the clock. The builds ran in turn, not one after the other.
- **Page load:** the Firefox profiler, one sample each millisecond, during the browser test "the page
  loads without errors" at 1440x900. The build was not minified, so that functions keep their names.
- **Data in the browser:** 257 known places, the few stations and the 2 live runs of `tests/e2e`.
- **Single functions:** a throwaway test in Node with 257 places, 450 stations (266 with a depth) and
  72 forecast hours for each place. Each number is the median of 15 or more runs.

## Page load in Firefox

Median, with the lowest and highest run. Milliseconds of processor time on the main thread.

| Number               | Before, 5 runs   | After, 4 runs    |
| -------------------- | ---------------- | ---------------- |
| Build the list       | 465 (358–627)    | 307 (248–352)    |
| Update the map       | 88 (68–106)      | 70 (64–74)       |
| Layout               | 740 (624–930)    | 780 (640–833)    |
| Styles               | 122 (105–189)    | 141 (93–179)     |
| Whole main thread    | 1790 (1648–2535) | 1830 (1677–1993) |
| Drawings of the list | 7 to 10          | 7 to 10          |

One of the five runs after the change ended without a usable profile and is left out.

## Single functions in Node

| Work                                        | Before, ms | After, ms |
| ------------------------------------------- | ---------: | --------: |
| Format 1000 numbers                         |       64.1 |       0.6 |
| Format 100 times                            |       16.8 |       0.5 |
| Next 24 hours of one place (`nextDay`)      |       14.8 |       0.5 |
| Order "recommended"                         |       12.3 |       0.4 |
| Rain of all places, asked again (`dayRain`) |       13.5 |      0.02 |
| Join places, stations, weather              |        7.7 |       6.7 |

The two rain rows show repeated questions about the same forecast. The first question costs the same as
before, about 14 ms for all places.

## File sizes

| File          |   Bytes | gzip before | gzip after |
| ------------- | ------: | ----------: | ---------: |
| `index-*.js`  | 319,703 |      99,821 |     99,853 |
| `places-*.js` | 208,708 |      29,130 |     29,130 |
| `worker-*.js` |  22,128 |       8,344 |      8,344 |
| `index-*.css` |  43,113 |      12,666 |     12,666 |
| `index.html`  |   3,151 |       1,376 |      1,376 |

## Bottlenecks

1. **Layout of all cards.** In the first profile, 51 % of the samples with page code were in
   `replaceContent`. It sets the scroll position, and this makes the browser lay out the new list.
   Not fixed, see below.
2. **New formatters.** Each number and each time created a new `Intl` object, about 0.06 to 0.16 ms.
   One drawing of the list needs hundreds. Fixed: each format is created once.
3. **Rain sums.** The order and the cards read the same 72 hours again. Fixed: one sum for each
   forecast and day window.
4. **Many drawings.** One page load draws the whole list 7 to 10 times, because the sources answer one
   after the other. Not fixed.

## Tried and dropped

These builds ran in turn, three runs each. "Before" was 2056 ms in this group.

| Attempt                                         | Main thread, ms | Layout, ms | Why dropped               |
| ----------------------------------------------- | --------------: | ---------: | ------------------------- |
| `content-visibility: auto` on each card         |            3041 |       1661 | Layout doubled in Firefox |
| One plain column instead of a grid              |            1793 |        671 | Not better than the noise |
| No redraw when only the progress changes        |            1714 |        660 | Not better than the noise |
| Set the scroll position only when it is above 0 |            1714 |        660 | Not better than the noise |

The last two were one build in a second group of five runs. "Before" was 1790 ms there.
Chrome may treat `content-visibility` in another way. Nobody measured it.

## What stays

- **Weather messages.** All forecasts together are 2.2 MB as JSON. One copy takes about 50 ms in Node.
  The worker sends all of them after each group of 40 places. To send only the new ones, the messages
  must change, and old forecasts must still expire. This needs its own task.
- **Snowfall.** The code draws in each frame and stops when the tab is hidden. In the first profile it
  was 3 % of the samples with page code. A lower frame rate would change the look.

## Not measured

- Chrome. It did not start in the sandbox of this review, because it could not set up its own sandbox.
- A phone (390x844) and a processor that is 4 times slower. Firefox cannot slow the processor down.
- First and largest contentful paint, layout shift, blocking time, time until the list shows, memory.
- Filter, order, open, back, zoom, pan, language and theme, each on its own in a browser.
- Growth of memory and listeners after 20 visits of a place and 20 refreshes.
- Loading order, pictures, map tiles, reads and writes of the cache.

There is no `scripts/profile.ts` and no size check yet.
