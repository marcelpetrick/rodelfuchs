# Fixtures and hooks of the page

The data in `fixture.ts` is invented. It never becomes part of the build.

To see the page with this data, run `npm run dev` and open `/tests/fixtures/ui/index.html`.
The step is complete when the list shows six places.

## Hooks for browser tests

Use `[data-testid="…"]`. These names stay stable.

| Area           | Names                                                                                                                                                                                                                                                                                               |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Frame          | `map`, `panel` (holds `list`, `detail` or `station-detail`), `sheet-handle`, `banner`, `live-region`                                                                                                                                                                                                |
| List           | `group-pass`, `group-check`, `empty-pass`, `card` (with `data-id`), `list-count`, `list-start`, `list-hidden`, `list-reset`, `search`, `search-clear`, `search-status`, `sort`, `only-favourites`, `list-more`                                                                                      |
| Detail         | `detail-back`, `detail-reasons`, `website`, `directions`, `webcam`, `nearby`, `weather-strip`, `compare-toggle`                                                                                                                                                                                     |
| Station        | `station-detail`, `snow-history`, `snow-history-chart`, `snow-history-list`, `snow-history-status`, `snow-history-month`, `snow-history-retry`                                                                                                                                                      |
| Filters        | `filters-open`, `filters` (window), `filter-snow`, `filter-snow-mode`, `filter-openOnly`, `filter-ownSledOnly`, `filter-familyOnly`, `filter-snowingNow`, `filter-freshSnow`, `filter-price`, `filter-distance`                                                                                     |
| Filters        | `filter-countries`, `filter-country-DE`, `filter-country-AT`, `filter-country-IT`, `filter-kind`, `filter-access`, `filter-origin`, `origin-status`, `filter-reset`, `filter-done`                                                                                                                  |
| Family         | `family`, `adults`, `adults-less`, `adults-more`, `child-age`, `add-child`, `remove-child`                                                                                                                                                                                                          |
| Toolbar        | `menu`, `more`, `lang-switch`, `lang-menu` (with `lang-de`, `lang-en`, `lang-fr`, `lang-es`, `lang-it` without the current one), `theme-switch` (with `data-theme-choice`), `snowfall-switch` (with `aria-checked`), `snowfall-canvas`, `refresh`, `fit`, `home`, `share`, `print`, `help`, `about` |
| Sources        | `sources`, `progress`, `source-panel`, `source`, `worker-state`, `source-refresh`, `source-status`, `clear-cache`                                                                                                                                                                                   |
| Distance tool  | `distance-tool`, `distance-panel`, `origin`, `distance-result`, `distance-close`                                                                                                                                                                                                                    |
| Map layers     | `legend`, `layer-destinations`, `layer-stations`, `layer-empty`, `snow-map`, `snow-key`, `snow-legend`, `snow-popup`, `weather-map`, `weather-key`, `weather-hour`, `weather-time`, `weather-view`, `weather-afternoon`, `weather-popup`, `station-weather`                                         |
| About and help | `about-dialog`, `about-release`, `about-commit`, `about-sbom`, `about-sbom-cyclonedx`, `about-missing`, `help-dialog`, `dialog-close`                                                                                                                                                               |
| Compare        | `compare-open`, `compare-clear`, `compare-dialog`                                                                                                                                                                                                                                                   |

`filter-done` says how many places the list shows, or "Kein Ort übrig". It says "Fertig" only while no place is loaded.

Below 900 px width, the tools inside `more` are hidden. Click `menu` first.
On the map, a sledding place has the class `place` and a station has the class `station`.
