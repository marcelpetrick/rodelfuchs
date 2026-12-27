# Performance

This page shows how fast RodelFuchs is, how we measured it and what we changed.

**In short:** with a slowed-down processor, loading the page costs about 40 % less work than before, and a tap on a
quick filter is 5 times faster (REQ-086). Nobody has measured a real phone.

Two reviews on 2026-12-25, both with invented data. No live source was asked.

## Second review: Chrome, phone and desktop (version 0.6.0)

Run it again with `npm run build:site && npm run profile`. It opens the built page in Chrome with 257 places
and 450 stations. The sources answer one after the other, as in real life. The median of 5 runs, in milliseconds:

| Number                         | Phone before | Phone after | Desktop before | Desktop after |
| ------------------------------ | -----------: | ----------: | -------------: | ------------: |
| Main thread, page load         |       14,075 |       8,356 |          6,723 |         4,552 |
| Layout, page load              |        5,632 |       1,523 |          3,322 |           778 |
| Blocked beyond 50 ms, sum      |       15,866 |       4,716 |          5,184 |         1,746 |
| Longest block                  |        6,054 |       1,836 |          1,133 |           779 |
| Tap on a quick filter          |        2,761 |         548 |            577 |           201 |
| Tap on a star                  |        1,607 |         503 |            606 |           136 |
| Open a place                   |          669 |         515 |            166 |           198 |
| Elements in the page (a count) |        8,417 |       1,448 |          8,588 |         1,617 |

- "Phone" is a screen of 390x844 and a processor that Chrome slows down 4 times. It is not a real phone.
- "Before" is version 0.5.0 with the faster formats of the first review.
- **The computer was very busy** (load average 46 to 71 with 20 threads). A real phone will show smaller times.
  Compare the columns, not the single numbers. A second pair of runs gave the same picture.
- "Open a place" did not change by more than the noise.

**Cause:** each change drew all 257 cards again, and the browser laid them all out.
**Fix:** the list builds 30 cards and adds 30 more near its end (REQ-086). Paper still gets every card.

**What is left:** in a profile by function, layout is still the largest single part. The other script time is
spread over many small functions; none takes more than about 3 % of the busy time.

## First review: Firefox and single functions (version 0.4.0)

Building the list took about a third less processor time in Firefox.
The total processor time of a page load did not change by more than the noise.

### Method

- **Machine:** Intel Core i9-12900H, 20 threads, Linux, Node 26.15.0, Firefox 162.0.1, headless.
- **Load:** other programs kept the machine very busy (load average 50 to 106). So the tables show
  processor time, not time on the clock. The builds ran in turn, not one after the other.
- **Page load:** the Firefox profiler, one sample each millisecond, during the browser test "the page
  loads without errors" at 1440x900. The build was not minified, so that functions keep their names.
- **Data in the browser:** 257 known places, the few stations and the 2 live runs of `tests/e2e`.
- **Single functions:** a throwaway test in Node with 257 places, 450 stations (266 with a depth) and
  72 forecast hours for each place. Each number is the median of 15 or more runs.

### Page load in Firefox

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

### Single functions in Node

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

### File sizes

| File          |   Bytes | gzip before | gzip after |
| ------------- | ------: | ----------: | ---------: |
| `index-*.js`  | 319,703 |      99,821 |     99,853 |
| `places-*.js` | 208,708 |      29,130 |     29,130 |
| `worker-*.js` |  22,128 |       8,344 |      8,344 |
| `index-*.css` |  43,113 |      12,666 |     12,666 |
| `index.html`  |   3,151 |       1,376 |      1,376 |

### Bottlenecks

1. **Layout of all cards.** In the first profile, 51 % of the samples with page code were in
   `replaceContent`. It sets the scroll position, and this makes the browser lay out the new list.
   Fixed in the second review.
2. **New formatters.** Each number and each time created a new `Intl` object, about 0.06 to 0.16 ms.
   One drawing of the list needs hundreds. Fixed: each format is created once.
3. **Rain sums.** The order and the cards read the same 72 hours again. Fixed: one sum for each
   forecast and day window.
4. **Many drawings.** One page load draws the whole list 7 to 10 times, because the sources answer one
   after the other. Not fixed, but each drawing is much cheaper now.

### Tried and dropped

These builds ran in turn, three runs each. "Before" was 2056 ms in this group.

| Attempt                                         | Main thread, ms | Layout, ms | Why dropped               |
| ----------------------------------------------- | --------------: | ---------: | ------------------------- |
| `content-visibility: auto` on each card         |            3041 |       1661 | Layout doubled in Firefox |
| One plain column instead of a grid              |            1793 |        671 | Not better than the noise |
| No redraw when only the progress changes        |            1714 |        660 | Not better than the noise |
| Set the scroll position only when it is above 0 |            1714 |        660 | Not better than the noise |

The last two were one build in a second group of five runs. "Before" was 1790 ms there.
Chrome may treat `content-visibility` in another way. Nobody measured it.

### What stays

- **Weather messages.** All forecasts together are 2.2 MB as JSON. One copy takes about 50 ms in Node.
  The worker sends all of them after each group of 40 places. To send only the new ones, the messages
  must change, and old forecasts must still expire. This needs its own task.
- **Snowfall.** The code draws in each frame and stops when the tab is hidden. In the first profile it
  was 3 % of the samples with page code. A lower frame rate would change the look.

### Not measured

- The versions after 0.6.0, so also the snow map, the weather on the map and the search.
- A real phone, and Safari.
- Zoom, pan, language and theme, each on its own.
- Growth of memory after many visits of a place and many refreshes.
- Loading order, pictures, map tiles, reads and writes of the cache.
