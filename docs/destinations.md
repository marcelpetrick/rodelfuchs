# Destinations

This page lists every checked place and local tip in [registry/destinations.json](../registry/destinations.json), its sources and what we could not verify. How the page uses these values is in [data-quality.md](data-quality.md).

**The status and prices were read by hand on 24 and 25 December 2026, the status of one place again on 27 December and of 29 places on 29 December.** The [list of sources](#sources) names the time for each checked place with a value. The browser cannot read the operator pages. Always check the linked page before you drive.

## Summary

| What                                     | Places                                                                                           |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------ |
| All places                               | 68 (44 Germany, 21 Austria, 3 Italy); 18 are local tips                                          |
| Status found                             | 29: 17 open, 10 closed, 2 partly open                                                            |
| Status with a time from the source       | 11                                                                                               |
| Prices found, or sledding confirmed free | 22                                                                                               |
| Of these, with a known parking price     | 9                                                                                                |
| Statement on own sleds found             | 27                                                                                               |
| Statement on families found              | 47                                                                                               |
| Snow depth found                         | 2 (Zugspitze: value of the ski area, not of the sled hill; Alpspitze: value for the top station) |

No operator page gave a snow depth measured on a sled run.

## Checked places

53 places: 50 with an operator or a tourist page, and three hills in Munich. The other 15 are only under [local tips](#local-tips-req-080).

- **Status**: the last known report, not the status of today. "Source time" is the time that the source gives. "–" means that it gives none.
- **Own sled** and **Family**: "?" means that the source does not say.
- **Price**: "yes" = prices and parking known. "yes, parking ?" = the total is only a lower limit. "free, parking ?" = sledding costs nothing, parking may. "?" = unknown.
- **Height**: metres above sea level at the point on the map.

| Place                                                                                                                         | ID                       | Region                | Access | Length  | Height | Status  | Source time      | Own sled | Family | Price           |
| ----------------------------------------------------------------------------------------------------------------------------- | ------------------------ | --------------------- | ------ | ------- | ------ | ------- | ---------------- | -------- | ------ | --------------- |
| [Alpsee Bergwelt (Immenstadt)](https://www.alpsee-bergwelt.de/erleben/winterspass)                                            | `alpsee-bergwelt`        | Allgäu, DE            | lift   | ?       | 1095   | unknown | –                | yes      | yes    | yes             |
| [Alpspitze (Nesselwang)](https://www.nesselwang.de/rodeln-im-allgaeu.html)                                                    | `alpspitz-nesselwang`    | Allgäu, DE            | lift   | ?       | 1448   | open    | –                | no       | yes    | yes             |
| [Breitenberg (Pfronten)](https://www.breitenbergbahn.de/de/winter/aktivitaeten/rodeln)                                        | `breitenberg`            | Allgäu, DE            | lift   | 6 km    | 1690   | closed  | 2026-12-29 09:03 | yes      | yes    | ?               |
| [Buchelalpe (Oberjoch)](https://www.oberjoch.info/wintererlebnisse/rodeln/)                                                   | `buchelalpe`             | Allgäu, DE            | walk   | ?       | 1060   | unknown | –                | ?        | yes    | ?               |
| [Hornbahn (Bad Hindelang)](https://www.hornbahn-hindelang.de/winter/rodelbahn-allgaeu.html)                                   | `hornbahn-hindelang`     | Allgäu, DE            | lift   | 3.5 km  | 1305   | partial | –                | ?        | yes    | ?               |
| [Ofterschwang (Ossi-Reichert-Bahn)](https://www.go-ofterschwang.de/rodelbahn.html)                                            | `ofterschwang`           | Allgäu, DE            | lift   | 1 km    | 1285   | closed  | 2026-12-29 06:59 | yes      | yes    | yes, parking ?  |
| [Hirscheckblitz (Ramsau)](https://www.hochschwarzeck.info/de/hirscheckblitz/hirscheckblitz-landingpage)                       | `hirscheckblitz`         | Berchtesgaden, DE     | both   | 2.3 km  | 1390   | open    | 2026-12-29 08:00 | yes      | yes    | ?               |
| [Jennerhex (Schönau am Königssee)](https://www.berchtesgaden.de/touren/jennerhex-rodelbahn)                                   | `jennerhex`              | Berchtesgaden, DE     | lift   | 1.4 km  | 1774   | unknown | –                | ?        | yes    | ?               |
| [Hocheck (Oberaudorf)](https://www.hocheck.com/angebote/winter-angebote/winterrodelbahn/)                                     | `hocheck-oberaudorf`     | Inntal, DE            | both   | ?       | 798    | unknown | –                | ?        | ?      | ?               |
| [Luitpoldhügel (München)](https://www.muenchen.de/freizeit/rodeln-schlittenfahren)                                            | `luitpoldhuegel`         | München, DE           | walk   | ?       | 537    | unknown | –                | yes      | yes    | free, parking ? |
| [Monopteros (Englischer Garten)](https://www.muenchen.de/freizeit/rodeln-schlittenfahren)                                     | `monopteros`             | München, DE           | walk   | ?       | 515    | unknown | –                | yes      | yes    | free, parking ? |
| [Olympiaberg (München)](https://www.muenchen.de/freizeit/rodeln-schlittenfahren)                                              | `olympiaberg`            | München, DE           | walk   | ?       | 543    | unknown | –                | yes      | yes    | free, parking ? |
| [Obere Firstalm (Spitzingsee)](https://mondscheinrodeln.de/)                                                                  | `obere-firstalm`         | Schliersee, DE        | walk   | 2.5 km  | 1122   | open    | –                | ?        | yes    | yes             |
| [Am Sibli (Sutten, Rottach-Egern)](https://www.tegernsee.com/touren/rodelbahn-am-sibli)                                       | `siblialm-sutten`        | Tegernsee, DE         | walk   | 1.1 km  | 959    | unknown | –                | ?        | yes    | ?               |
| [Aueralm (Bad Wiessee)](https://www.tegernsee.com/touren/rodelbahn-aueralm)                                                   | `aueralm`                | Tegernsee, DE         | walk   | 4.3 km  | 871    | unknown | –                | ?        | ?      | ?               |
| [Buchsteinhütte (Kreuth)](https://www.tegernsee.com/touren/rodelbahn-buchsteinhuette-schwarzentenn)                           | `buchsteinhuette`        | Tegernsee, DE         | walk   | 5.8 km  | 850    | unknown | –                | ?        | yes    | ?               |
| [Hirschberg (Kreuth-Scharling)](https://www.tegernsee.com/touren/rodelbahn-hirschberg)                                        | `hirschberg-kreuth`      | Tegernsee, DE         | walk   | 4.4 km  | 813    | unknown | –                | ?        | no     | ?               |
| [Neureuth (Gmund am Tegernsee)](https://www.tegernsee.com/touren/rodelbahn-gmund-neureuth)                                    | `neureuth-gmund`         | Tegernsee, DE         | walk   | 3.7 km  | 805    | unknown | –                | ?        | no     | ?               |
| [Setzberg (Kreuth)](https://www.tegernsee.com/touren/rodelbahn-setzberg)                                                      | `setzberg-kreuth`        | Tegernsee, DE         | walk   | 3.3 km  | 801    | unknown | –                | ?        | yes    | ?               |
| [Wallberg (Rottach-Egern)](https://www.wallbergbahn.de/de/die-rodelbahn.html)                                                 | `wallberg`               | Tegernsee, DE         | lift   | 6.5 km  | 1488   | closed  | 2026-12-29 11:00 | ?        | no     | yes             |
| [Blomberg (Bad Tölz)](https://www.der-blomberg.de/winterrodeln)                                                               | `blomberg`               | Tölzer Land, DE       | both   | 2 km    | 915    | closed  | –                | yes      | ?      | yes             |
| [Zugspitzplatt (Familienrodelbahn)](https://zugspitze.de/de/Unsere-Bergwelten/Winter/Rodeln)                                  | `zugspitzplatt`          | Zugspitze, DE         | lift   | ?       | 2563   | open    | –                | yes      | yes    | ?               |
| [Zwölferkopf (Pertisau am Achensee)](https://www.karwendel-bergbahn.at/winter-preise.html)                                    | `zwoelferkopf`           | Achensee, AT          | lift   | 5 km    | 1500   | partial | –                | yes      | ?      | yes, parking ?  |
| [Hinterhornalm (Gnadenwald)](https://www.hall-wattens.at/de/tours/rodelbahn-nahe-der-hinterhornalm.html)                      | `hinterhornalm`          | Hall-Wattens, AT      | walk   | 2.11 km | 924    | closed  | –                | ?        | ?      | ?               |
| [Kreuztaxen (Wattenberg)](https://www.hall-wattens.at/de/tours/rodelbahn-kreuztaxen.html)                                     | `kreuztaxen`             | Hall-Wattens, AT      | walk   | 2.99 km | 1370   | closed  | –                | ?        | yes    | ?               |
| [St. Magdalena (Halltal)](https://www.hall-wattens.at/de/tours/rodelbahn-st-magdalena-im-halltal.html)                        | `halltal`                | Hall-Wattens, AT      | walk   | 4.71 km | 808    | open    | –                | ?        | ?      | ?               |
| [Muttereralm (Mutters)](https://www.muttereralm.at/winter/rodeln)                                                             | `muttereralm`            | Innsbruck, AT         | lift   | ?       | 1619   | open    | –                | ?        | yes    | ?               |
| [Gaisberg (Kirchberg in Tirol)](https://www.kitzbueheler-alpen.com/de/bri/infra/a-z/rodelbahn-gaisberg-in-kirchberg.html)     | `gaisberg-kirchberg`     | Kitzbüheler Alpen, AT | lift   | ?       | 1269   | open    | –                | ?        | yes    | ?               |
| [Wildkogel (Bramberg)](https://www.wildkogel-arena.at/de/aktivitaeten-erleben/rodeln.html)                                    | `wildkogel-bramberg`     | Pinzgau, AT           | lift   | ?       | 2092   | unknown | –                | ?        | ?      | ?               |
| [Kühtai](https://www.kuehtai.info/winter/abseits-der-pisten/rodeln/)                                                          | `kuehtai`                | Sellraintal, AT       | walk   | 1.4 km  | 1957   | open    | –                | ?        | ?      | ?               |
| [Brandstattalm (Oberbergtal)](https://www.stubai.at/interaktive-karte/tour/rodelbahn-brandstattalm-4/)                        | `brandstattalm`          | Stubaital, AT         | walk   | 3.5 km  | 1360   | open    | –                | ?        | ?      | ?               |
| [Elfer (Neustift im Stubaital)](https://www.stubai.at/skigebiete/elferbahnen/winter/rodeln/)                                  | `elfer`                  | Stubaital, AT         | lift   | 6.2 km  | 1812   | open    | 2026-12-29 12:15 | ?        | ?      | yes, parking ?  |
| [Pinnisalm (Pinnistal)](https://www.stubai.at/interaktive-karte/tour/rodelbahn-pinnisalm-issenangeralm-3/)                    | `pinnisalm`              | Stubaital, AT         | walk   | 2.8 km  | 1380   | open    | 2026-12-29 12:15 | ?        | ?      | ?               |
| [Serlesbahnen (Mieders)](https://www.stubai.at/interaktive-karte/tour/rodelbahn-mieders-9/)                                   | `serles-mieders`         | Stubaital, AT         | lift   | 6 km    | 1605   | open    | 2026-12-29 08:34 | ?        | ?      | yes, parking ?  |
| [Astberg (Going)](https://www.wilderkaiser.info/de/tours/rodelbahn-astberg-richtung-going.html)                               | `astberg-going`          | Wilder Kaiser, AT     | both   | 3.2 km  | 1255   | open    | –                | ?        | yes    | yes             |
| [Hexenritt (Söll)](https://www.wilderkaiser.info/de/tours/rodelbahn-hexenritt.html)                                           | `hexenritt-soell`        | Wilder Kaiser, AT     | lift   | 3 km    | 1136   | open    | –                | ?        | yes    | yes             |
| [Hochfügen (Pfundsalm)](https://www.zillertal.at/dein-winter/abseits-der-piste/rodeln/rodelbahn-hochfuegen-v2rqm5tx)          | `hochfuegen`             | Zillertal, AT         | walk   | 1.22 km | 1484   | open    | –                | ?        | ?      | free            |
| [Höllensteinhütte (Tux)](https://www.zillertal.at/dein-winter/abseits-der-piste/rodeln/rodelbahn-hoellensteinhuette-1-740-m)  | `hoellensteinhuette`     | Zillertal, AT         | walk   | 3.21 km | 1308   | closed  | –                | ?        | ?      | ?               |
| [Spieljoch (Fügen)](https://www.spieljochbahn.at/winter/rodeln/)                                                              | `spieljoch`              | Zillertal, AT         | lift   | 5.5 km  | 1860   | open    | –                | ?        | yes    | yes             |
| [Allrissalm (Pflerschtal)](https://www.sterzing-ratschings.com/de/aktiv-genuss/skiurlaub/skihuetten/13-allriss-alm.html)      | `allrissalm`             | Südtirol, IT          | walk   | ?       | 1251   | unknown | –                | ?        | ?      | ?               |
| [Ladurns (Pflerschtal)](https://www.ladurns.it/de/rodeln)                                                                     | `ladurns`                | Südtirol, IT          | lift   | 6.5 km  | 1736   | open    | 2026-12-29 12:03 | ?        | yes    | yes, parking ?  |
| [Rosskopf (Sterzing)](https://www.rosskopf.com/de/winter/skigebiet-rosskopf/laengste-rodelbahn.html)                          | `rosskopf-sterzing`      | Südtirol, IT          | lift   | 10 km   | 1860   | unknown | –                | ?        | ?      | yes, parking ?  |
| [Kranzberg (Mittenwald)](https://www.alpenwelt-karwendel.de/en/tobogganing-german-mountains)                                  | `kranzberg-mittenwald`   | Werdenfelser Land, DE | both   | 1.6 km  | 1218   | unknown | –                | yes      | yes    | ?               |
| [Reiseralm (Lenggries)](https://www.hoehenrausch.de/wandern/kinder/reiseralm-lenggries/)                                      | `reiseralm-lenggries`    | Isarwinkel, DE        | walk   | 1.4 km  | 720    | unknown | –                | ?        | yes    | ?               |
| [Milchhäusl (Lenggries-Wegscheid)](https://www.lenggries.de/touren/rodelbahn-am-milchhaeusl)                                  | `milchhaeusl-lenggries`  | Isarwinkel, DE        | walk   | 1.5 km  | 736    | closed  | 2026-12-29 08:13 | yes      | yes    | ?               |
| [Maisalm ab Aigen (Aschau im Chiemgau)](https://www.aschau.de/rodeln-aschau-sachrang)                                         | `maisalm-aschau`         | Chiemgau, DE          | walk   | 0.9 km  | 831    | unknown | –                | ?        | yes    | ?               |
| [Ried–Geigelsteinparkplatz (Sachrang)](https://www.aschau.de/rodeln-aschau-sachrang)                                          | `sachrang-geigelstein`   | Chiemgau, DE          | walk   | 1.5 km  | 731    | closed  | 2026-12-28 10:20 | ?        | yes    | ?               |
| [Balsberg (Unterwössen)](https://www.bergwelten.com/t/r/13426)                                                                | `balsberg-unterwoessen`  | Chiemgau, DE          | walk   | 1.8 km  | 559    | unknown | –                | ?        | yes    | ?               |
| [Rodelhang am Brandweg (Grainau)](https://www.grainau.de/en/rodeln/)                                                          | `grainau-brandweg`       | Werdenfelser Land, DE | walk   | ?       | 762    | closed  | 2026-12-10       | yes      | yes    | ?               |
| [Rodelbahn Maurach (Achensee)](https://www.tyrol.com/activities/sport/tobogganing/toboggan-runs/toboggan-run-maurach)         | `maurach-rofan`          | Achensee, AT          | walk   | 1.5 km  | 981    | unknown | –                | ?        | yes    | ?               |
| [Pertisauer Rodelhütte (Achensee)](https://www.bergwelten.com/t/r/22923)                                                      | `pertisau-rodelhuette`   | Achensee, AT          | walk   | 1.3 km  | 995    | unknown | –                | ?        | yes    | ?               |
| [Rodelbahn Steinberg am Rofan](https://www.tyrol.com/activities/sport/tobogganing/toboggan-runs/toboggan-run-steinberg)       | `steinberg-rofan`        | Achensee, AT          | walk   | 0.8 km  | 1015   | unknown | –                | ?        | yes    | ?               |
| [Hechenberg (Niederndorf)](https://www.tirol.tl/de/freizeit-aktiv/wintersport/rodeln/kufsteinerland-hohe-salve-wildschoenau/) | `hechenberg-niederndorf` | Kufsteinerland, AT    | walk   | 1.2 km  | 524    | unknown | –                | ?        | yes    | ?               |

## Rules for the entries

1. **Point on the map.** Walk up: the foot of the trail. Lift: the start of the run at the top. Hill: the hill. Where both ways are possible, it is the start of the run.
2. **Coordinates** come from OpenStreetMap or from the source page. Nobody checked them on site.
3. **Height** comes from the source page or from the terrain model of Open-Meteo. The model can be wrong by some tens of metres on steep ground.
4. **Own sled = yes** needs one of these: the source allows it, the source calls rental an extra for guests without a sled, or it is a public city hill without rental. Everything else is unknown.
5. **Family = yes** needs a statement of the source. "Medium difficulty" alone does not decide it.
6. **A ski pass price never counts as a sled price**, unless the trail needs that ticket.

## Known weak points

- **Hocheck** and **Wildkogel**: the operators do not let programs read or store their pages. The entry has only the name, the point and the link ([rights check](licences.md)).
- **Spitzingsattel** is the car park for Obere Firstalm, not a place of its own. Its parking price comes from a private page without a date.
- **Hexenritt (Söll)**: the point is near the top station. The exact start is not proven. The source gives 3.0 km in its table and almost 4 km in its text. The table value is used.
- **Astberg (Going)**: the table says 3.2 km, the text 4.5 km. The table value is used.
- **Elfer**: the source gives 6.2 km and 6.6 km. The first value is used.
- **Hirscheckblitz**: the sources give 2.2 to 2.4 km.
- **Blomberg**: the operator moved to der-blomberg.de. The run starts at the middle station. The operator calls it a run for practised sledders, but also has a practice hill in the valley. So "family" stays open, and the note names both.
- **Breitenberg**: the columns of the price table were not clear, so the price is unknown.
- **Buchsteinhütte**: the foot is the end of the track on the source page. The car park "Winterstube" was not confirmed there.
- **Pinnisalm**: time and length count from Issenangeralm. You must first get there on foot or with the Elfer lift.
- **Zugspitzplatt**: the operator listed the family hill as open, without a time. The page of Grainau says "sled hill closed" (10 December 2026) and does not name the hill. The list of the operator is used.
- **Munich hills** have no operator. Nobody reports whether they are usable.

## Places from the vision that are not in the registry

| Place                       | Reason                                                                                                                                                                                                                                                                                                                                        |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Spitzingsattel              | Access point of Obere Firstalm, see above                                                                                                                                                                                                                                                                                                     |
| Sudelfeld, Balderschwang    | We found no proof of a sled run with a position. The pages tried for Sudelfeld and Balderschwang did not load                                                                                                                                                                                                                                 |
| Eibsee                      | Start of the lift to the Zugspitze hill. No own run proven                                                                                                                                                                                                                                                                                    |
| Garmisch valley             | The [town page](https://www.gapa-tourismus.de/en/Winter/Sports/Off%20the%20slopes) names runs from Tannenhütte, St. Martin am Grasberg, Partnachalm and Eckbauer. We have not proven where they start (read 25 December 2026)                                                                                                                 |
| Oberammergau (Kolbensattel) | The sources disagree (read 25 December 2026). The [operator](https://www.kolbensattel.de/erlebnisse/rodeln) offers sledding on open terrain without a marked run. The [region page](https://www.ammergauer-alpen.de/en/poi/aktivarena-am-kolben-im-winter) says that sledding is no longer permitted from winter 2026/27. The lift was closed |

These are gaps in our research. They do not mean that nobody can sled there. Tegelberg, Obersalzberg, Seefeld and Alpbachtal are also open for a later check.

## Sources

Each link shows the page and the time (CET) at which it was read. A time without a day means 24 December 2026. "Status" or "price" is also listed when the page did not give the value.

- `alpsee-bergwelt`: [status](https://www.alpsee-bergwelt.de/infos/preise) read 27 December 13:44; [price](https://www.alpsee-bergwelt.de/infos/preise) read 23:12; [own sled, family](https://www.alpsee-bergwelt.de/erleben/winterspass) read 23:14
- `alpspitz-nesselwang`: [status, snow](https://www.nesselwang.de/preise-und-oeffnungszeiten-alpspitzbahn.html) read 29 December 12:26; [own sled, family](https://www.nesselwang.de/rodeln-im-allgaeu.html) read 23:12; [price](https://www.alpspitzbahn.de/preise-winter.html) read 23:12
- `breitenberg`: [status](https://www.breitenbergbahn.de/de) read 29 December 12:26; [price](https://www.breitenbergbahn.de/de/winter/info-preise) read 23:08; [own sled, family](https://www.breitenbergbahn.de/de/winter/aktivitaeten/rodeln) read 23:08
- `buchelalpe`: [status, price](https://www.oberjoch.info/wintererlebnisse/rodeln/) read 23:02; [family](https://bergparadiese.de/rodelspass-an-der-buchel-alpe-bei-unterjoch) read 23:02
- `hornbahn-hindelang`: [status](https://www.hornbahn-hindelang.de/winter/rodelbahn-allgaeu.html) read 29 December 12:26; [price, family](https://www.hornbahn-hindelang.de/winter/rodelbahn-allgaeu.html) read 23:02
- `ofterschwang`: [status](https://www.go-ofterschwang.de/home.html) read 29 December 12:26; [price](https://go-ofterschwang.de/preise-betriebszeiten-winter.html) read 22:56; [own sled, family](https://www.go-ofterschwang.de/rodelbahn.html) read 22:56
- `hirscheckblitz`: [status](https://www.hochschwarzeck.info/de/skigebiet/pistenbedingungen) read 29 December 12:26; [price](https://www.hochschwarzeck.info/de/preise-oeffnungszeiten) read 23:11; [own sled, family](https://www.hochschwarzeck.info/de/hirscheckblitz/hirscheckblitz-landingpage) read 23:08
- `jennerhex`: [status, price, family](https://www.berchtesgaden.de/touren/jennerhex-rodelbahn) read 23:11
- `luitpoldhuegel`: [status, own sled, family](https://www.muenchen.de/freizeit/rodeln-schlittenfahren) read 23:08; [price](https://www.in-muenchen.de/stadtleben/schlittenfahren-rodeln.html) read 23:41
- `monopteros`: [status, own sled, family](https://www.muenchen.de/freizeit/rodeln-schlittenfahren) read 23:08; [price](https://www.in-muenchen.de/stadtleben/schlittenfahren-rodeln.html) read 23:41
- `olympiaberg`: [status, own sled, family](https://www.muenchen.de/freizeit/rodeln-schlittenfahren) read 23:08; [price](https://www.in-muenchen.de/stadtleben/schlittenfahren-rodeln.html) read 23:41
- `obere-firstalm`: [status](https://mondscheinrodeln.de/) read 29 December 12:26; [price](https://www.spitzingsee-schliersee.de/parkplatz-spitzingsattel/) read 22:56; [family](https://www.tegernsee-schliersee.de/a-rodelbahn) read 22:56; the same page on 30 December 12:27 names only the rental, so "own sled" is unknown
- `siblialm-sutten`: [status, price, family](https://www.tegernsee.com/touren/rodelbahn-am-sibli) read 23:20
- `aueralm`: [status, price](https://www.tegernsee.com/touren/rodelbahn-aueralm) read 23:20
- `buchsteinhuette`: [status, price, family](https://www.tegernsee.com/touren/rodelbahn-buchsteinhuette-schwarzentenn) read 23:20
- `hirschberg-kreuth`: [status, price, family](https://www.tegernsee.com/touren/rodelbahn-hirschberg) read 23:20
- `neureuth-gmund`: [status, price, family](https://www.tegernsee.com/touren/rodelbahn-gmund-neureuth) read 23:20
- `setzberg-kreuth`: [status, price, family](https://www.tegernsee.com/touren/rodelbahn-setzberg) read 23:20
- `wallberg`: [status](https://www.wallbergbahn.de/de/pistenstatus.html) read 29 December 12:26; [family](https://www.wallbergbahn.de/de/die-rodelbahn.html) read 23:02; [price](https://www.wallbergbahn.de/de/rodeltickets.html) read 25 December 19:21
- `blomberg`: [status](https://www.der-blomberg.de/) read 29 December 12:26; [run and family](https://www.der-blomberg.de/winterrodeln), [own sled](https://www.der-blomberg.de/nachtrodeln), [price](https://www.der-blomberg.de/blomberg-preise), [parking](https://www.der-blomberg.de/anfahrt-parken) read 25 December 19:21; position of the middle station from OpenStreetMap
- `zugspitzplatt`: [status](https://zugspitze.de/anlagen) read 29 December 12:26; [price](https://zugspitze.de/tarife) read 22:56; [own sled, family, snow](https://zugspitze.de/de/Unsere-Bergwelten/Winter/Rodeln) read 22:56
- `zwoelferkopf`: [status](https://www.karwendel-bergbahn.at/winter-preise.html) read 29 December 12:26; [price, own sled](https://www.karwendel-bergbahn.at/winter-preise.html) read 23:14
- `hinterhornalm`: [status](https://www.hall-wattens.at/de/tours/rodelbahn-nahe-der-hinterhornalm.html) read 29 December 12:26; [price](https://www.hall-wattens.at/de/tours/rodelbahn-nahe-der-hinterhornalm.html) read 23:08
- `kreuztaxen`: [status](https://www.hall-wattens.at/de/tours/rodelbahn-kreuztaxen.html) read 29 December 12:26; [price, family](https://www.hall-wattens.at/de/tours/rodelbahn-kreuztaxen.html) read 23:11
- `halltal`: [status](https://www.hall-wattens.at/de/tours/rodelbahn-st-magdalena-im-halltal.html) read 29 December 12:26; [price](https://www.hall-wattens.at/de/tours/rodelbahn-st-magdalena-im-halltal.html) read 23:08
- `muttereralm`: [status](https://www.muttereralm.at/winter/rodeln) read 29 December 12:26; [price, family](https://www.muttereralm.at/winter/rodeln) read 23:08
- `gaisberg-kirchberg`: [status](https://www.kitzbueheler-alpen.com/de/bri/infra/a-z/rodelbahn-gaisberg-in-kirchberg.html) read 29 December 12:26; [price, family](https://www.kitzbueheler-alpen.com/de/bri/infra/a-z/rodelbahn-gaisberg-in-kirchberg.html) read 23:11
- `kuehtai`: [status](https://www.kuehtai.info/winter/abseits-der-pisten/rodeln/) read 29 December 12:26; [price](https://www.kuehtai.info/winter/abseits-der-pisten/rodeln/) read 22:56
- `brandstattalm`: [status](https://www.stubai.at/interaktive-karte/tour/rodelbahn-brandstattalm-4/) read 29 December 12:26; [price](https://www.stubai.at/interaktive-karte/tour/rodelbahn-brandstattalm-4/) read 23:08
- `elfer`: [status](https://www.stubai.at/skigebiete/elferbahnen/elfer-live/geoeffnete-anlagen/) read 29 December 12:26; [price](https://www.stubai.at/skigebiete/elferbahnen/winter/tarife/) read 23:02
- `pinnisalm`: [status](https://www.stubai.at/skigebiete/elferbahnen/elfer-live/geoeffnete-anlagen/) read 29 December 12:26; [price](https://www.stubai.at/interaktive-karte/tour/rodelbahn-pinnisalm-issenangeralm-3/) read 23:08
- `serles-mieders`: [status](https://www.stubai.at/skigebiete/serlesbahnen/) read 29 December 12:26; [price](https://www.stubai.at/skigebiete/serlesbahnen/winter/tarife/) read 23:12
- `astberg-going`: [status](https://www.wilderkaiser.info/de/tours/rodelbahn-astberg-richtung-going.html) read 29 December 12:26; [price, family](https://www.wilderkaiser.info/de/rodeln.html) read 23:08
- `hexenritt-soell`: [status](https://www.wilderkaiser.info/de/tours/rodelbahn-hexenritt.html) read 29 December 12:26; [price, family](https://www.wilderkaiser.info/de/rodeln.html) read 23:08
- `hochfuegen`: [status](https://www.zillertal.at/dein-winter/abseits-der-piste/rodeln/rodelbahn-hochfuegen-v2rqm5tx) read 29 December 12:26; [price](https://www.zillertal.at/dein-winter/abseits-der-piste/rodeln/rodelbahn-hochfuegen-v2rqm5tx) read 23:08
- `hoellensteinhuette`: [status](https://www.zillertal.at/dein-winter/abseits-der-piste/rodeln/rodelbahn-hoellensteinhuette-1-740-m) read 29 December 12:26; [price](https://www.zillertal.at/dein-winter/abseits-der-piste/rodeln/rodelbahn-hoellensteinhuette-1-740-m) read 23:08
- `spieljoch`: [status](https://www.zillertal.at/dein-winter/abseits-der-piste/rodeln/rodelbahn-spieljoch) read 29 December 12:26; [family](https://www.zillertal.at/dein-winter/abseits-der-piste/rodeln/rodelbahn-spieljoch) read 23:08; [price](https://www.spieljochbahn.at/winter/tarife/) read 23:14
- `allrissalm`: [status, price](https://www.sterzing-ratschings.com/de/aktiv-genuss/skiurlaub/skihuetten/13-allriss-alm.html) read 22:56
- `ladurns`: [status](https://www.ladurns.it/de/rodeln) read 29 December 12:26; [family](https://www.ladurns.it/de/rodeln) read 23:02; [price](https://www.ladurns.it/de/winter/preise-wintersaison-202122) read 23:02
- `rosskopf-sterzing`: [status](https://www.rosskopf.com/de/winter/skigebiet-rosskopf/laengste-rodelbahn.html) read 23:08; [price](https://www.rosskopf.com/de/winter/skigebiet-rosskopf/preise-oeffnungszeiten.html) read 23:12
- `kranzberg-mittenwald`: [status, price, own sled](https://www.alpenwelt-karwendel.de/en/tobogganing-german-mountains) read 25 December 01:45; [family](https://www.mux.de/info/die-schoensten-rodelbahnen-im-muenchner-umland/) read 25 December 01:43
- `reiseralm-lenggries`: [status, price, family](https://www.hoehenrausch.de/wandern/kinder/reiseralm-lenggries/) read 25 December 01:45
- `milchhaeusl-lenggries`: [status](https://www.lenggries.de/aktiv/winter/schneebericht) read 29 December 12:26; [price, own sled, family](https://www.lenggries.de/touren/rodelbahn-am-milchhaeusl) read 25 December 01:50
- `maisalm-aschau`: [status, price](https://www.aschau.de/rodeln-aschau-sachrang) read 25 December 01:50; [family](https://www.hoehenrausch.de/wandern/rodeln/maisalm-aschau-im-chiemgau/) read 25 December 01:45
- `sachrang-geigelstein`: [status](https://www.aschau.de/schneebericht-sachrang) read 29 December 12:26; [price](https://www.aschau.de/rodeln-aschau-sachrang) read 25 December 01:50; [family](https://www.hoehenrausch.de/wandern/kinder/priener-huette/) read 25 December 01:45
- `balsberg-unterwoessen`: [status, price, family](https://www.bergwelten.com/t/r/13426) read 25 December 01:45
- `grainau-brandweg`: [status](https://www.grainau.de/rodeln/) read 29 December 12:26; [price, own sled, family](https://www.grainau.de/en/rodeln/) read 25 December 01:45
- `maurach-rofan`: [status, price](https://www.tyrol.com/activities/sport/tobogganing/toboggan-runs/toboggan-run-maurach) read 25 December 01:45; [family](https://www.familienurlaub-info.com/winter/oesterreich/tirol/achensee/) read 25 December 01:43
- `pertisau-rodelhuette`: [status, family](https://www.bergwelten.com/t/r/22923) read 25 December 01:45; [price](https://www.karwendel-urlaub.de/was-tun/rodeln/achensee/) read 25 December 01:45
- `steinberg-rofan`: [status, price, family](https://www.tyrol.com/activities/sport/tobogganing/toboggan-runs/toboggan-run-steinberg) read 25 December 01:47
- `hechenberg-niederndorf`: [status, price](https://www.tirol.tl/de/freizeit-aktiv/wintersport/rodeln/kufsteinerland-hohe-salve-wildschoenau/) read 25 December 01:49; [family](https://www.familienurlaub-info.com/winter/oesterreich/tirol/kufstein/) read 25 December 01:45
- `hocheck-oberaudorf`, `wildkogel-bramberg`: only the name, the point and the link; no value comes from these pages ([rights check](licences.md))

Positions: © OpenStreetMap contributors, ODbL. Heights: Open-Meteo elevation API.

## Update an entry

1. Open the source page. Change only values that you see there.
2. Set `fetchedAt` to the time you read the page. Set `observedAt` only to a time that the page itself gives, else `null`. When the page gives only a day, write only the day, for example `2026-12-10`.
3. Write `null` for a value that you cannot find. Never write `0` or a guess.
4. Change the tables on this page. For a new or changed text, also change the [translations](translations.md#change-or-add-a-text-of-a-place).
5. Run `npx vitest run --config config/vite.config.ts tests/unit/domain tests/unit/i18n.test.ts tests/integration/destinations-doc.test.ts`. The entry is valid when all tests pass.

The format is in [schemas/destinations.schema.json](../schemas/destinations.schema.json).

## Runs from OpenStreetMap (REQ-081)

[registry/osm-runs.json](../registry/osm-runs.json) has 192 named sled runs and sledding hills, up to 130 km from Munich. © OpenStreetMap contributors. This file is a database under the [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/), not under the GPL.

- Read on 25 December 2026 from the Overpass API: objects with `piste:type=sled` and a name, and hills with a name like "Rodelhügel".
- Left out: private or closed runs, summer runs, short pieces of road, and places that are in the checked list.
- Changed by hand since then: the link of Bacheralm on 30 December 2026, because the operator moved the page. One other link was removed on 27 December, because its page was gone.
- We checked none of these runs. The page says so, and shows no status and no price.
- To move a run to the checked list, add it to `destinations.json` with its sources. The page then leaves out the entry from OpenStreetMap by itself.

## Local tips (REQ-080)

These are public hills without an operator (or, in Ebersberg, a slope in a sports park). City pages, papers and parents' pages recommend them. We took single facts and the link, no text, no pictures and no ratings. Read on 24 and 25 December 2026.

The points come from OpenStreetMap: © OpenStreetMap contributors, [ODbL](https://www.openstreetmap.org/copyright). For Westpark, Maximiliansanlagen and Waldsportpark Ebersberg the point is the middle of the park, not the hill.

"Free" means that a source calls sledding there free. "?" means that no source says it.

| Place                                         | ID                      | Point              | Cost | Small children | Recommended by                                                                                                                                                                                                                                |
| --------------------------------------------- | ----------------------- | ------------------ | ---- | -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Olympiaberg (München)                         | olympiaberg             | 48.16985, 11.55162 | free | ?              | [muenchen.de](https://www.muenchen.de/freizeit/rodeln-schlittenfahren), [Kindaling](https://kindaling.de/magazin/rodeln-in-muenchen)                                                                                                          |
| Luitpoldhügel (München)                       | luitpoldhuegel          | 48.17242, 11.57089 | free | ?              | [muenchen.de](https://www.muenchen.de/freizeit/rodeln-schlittenfahren), [in-muenchen.de](https://www.in-muenchen.de/stadtleben/schlittenfahren-rodeln.html)                                                                                   |
| Monopteros (Englischer Garten)                | monopteros              | 48.14988, 11.59092 | free | yes            | [muenchen.de](https://www.muenchen.de/freizeit/rodeln-schlittenfahren), [in-muenchen.de](https://www.in-muenchen.de/stadtleben/schlittenfahren-rodeln.html)                                                                                   |
| Ostpark (München)                             | ostpark                 | 48.11416, 11.64066 | free | yes            | [muenchen.de](https://www.muenchen.de/freizeit/rodeln-schlittenfahren), [in-muenchen.de](https://www.in-muenchen.de/stadtleben/schlittenfahren-rodeln.html), [Kindaling](https://kindaling.de/magazin/rodeln-in-muenchen)                     |
| Westpark (München)                            | westpark                | 48.12439, 11.52229 | free | yes            | [muenchen.de](https://www.muenchen.de/freizeit/rodeln-schlittenfahren), [Abendzeitung](https://www.abendzeitung-muenchen.de/inhalt.schlittenfahren-in-muenchen-die-besten-rodelpisten.51ccf505-499b-44ce-afb6-82922aff0513.html)              |
| Rodelhügel im Riemer Park                     | riemer-park             | 48.13061, 11.71042 | ?    | ?              | [Abendzeitung](https://www.abendzeitung-muenchen.de/inhalt.schlittenfahren-in-muenchen-die-besten-rodelpisten.51ccf505-499b-44ce-afb6-82922aff0513.html), [Mit Vergnügen](https://muenchen.mitvergnuegen.com/2017/orte-schlitten-fahren)      |
| Neuhofener Berg (Sendling)                    | neuhofener-berg         | 48.11014, 11.54189 | free | ?              | [Abendzeitung](https://www.abendzeitung-muenchen.de/inhalt.schlittenfahren-in-muenchen-die-besten-rodelpisten.51ccf505-499b-44ce-afb6-82922aff0513.html), [in-muenchen.de](https://www.in-muenchen.de/stadtleben/schlittenfahren-rodeln.html) |
| Maximiliansanlagen (Isarhochufer)             | maximiliansanlagen      | 48.14039, 11.59588 | free | yes            | [muenchen.de](https://www.muenchen.de/freizeit/rodeln-schlittenfahren), [in-muenchen.de](https://www.in-muenchen.de/stadtleben/schlittenfahren-rodeln.html), [Mit Vergnügen](https://muenchen.mitvergnuegen.com/2017/orte-schlitten-fahren)   |
| Aubinger Lohe (München)                       | aubinger-lohe           | 48.17055, 11.4     | ?    | ?              | [muenchen.de](https://www.muenchen.de/freizeit/rodeln-schlittenfahren), [Mit Vergnügen](https://muenchen.mitvergnuegen.com/2017/orte-schlitten-fahren)                                                                                        |
| Hang an der Bavaria (Theresienwiese)          | bavaria-theresienwiese  | 48.13068, 11.54594 | ?    | yes            | [Abendzeitung](https://www.abendzeitung-muenchen.de/inhalt.schlittenfahren-in-muenchen-die-besten-rodelpisten.51ccf505-499b-44ce-afb6-82922aff0513.html), [Mit Vergnügen](https://muenchen.mitvergnuegen.com/2017/orte-schlitten-fahren)      |
| Fröttmaninger Berg (München)                  | froettmaninger-berg     | 48.21418, 11.63045 | ?    | ?              | [Mit Vergnügen](https://muenchen.mitvergnuegen.com/2017/orte-schlitten-fahren)                                                                                                                                                                |
| Perlacher Mugl (Perlacher Forst)              | perlacher-mugl          | 48.0692, 11.57683  | ?    | yes            | [Mit Vergnügen](https://muenchen.mitvergnuegen.com/2017/orte-schlitten-fahren)                                                                                                                                                                |
| Waldsportpark Ebersberg                       | waldsportpark-ebersberg | 48.0938, 11.95916  | ?    | ?              | [in-muenchen.de](https://www.in-muenchen.de/stadtleben/schlittenfahren-rodeln.html)                                                                                                                                                           |
| Schlittenberg an der Galgenleite (Bad Tölz)   | schlittenberg-bad-toelz | 47.76493, 11.55181 | ?    | ?              | [bad-toelz.de](https://www.bad-toelz.de/de/veranstaltungen-kultur-und-literatur/von-mann-bis-seidl/thomas-mann-weg/8-schlittenberg.html)                                                                                                      |
| Rodelhang Berghalde (Penzberg)                | berghalde-penzberg      | 47.75734, 11.3852  | ?    | ?              | [penzberg.de](https://www.penzberg.de/kultur-und-freizeit/sport-freizeit/sportanlagen-und-hallen/freizeit-und-erholungszentrum-berghalde/)                                                                                                    |
| Eglwieser Schlittenberg (Prien am Chiemsee)   | eglwieser-prien         | 47.85397, 12.353   | ?    | ?              | [tourismus.prien.de](https://www.tourismus.prien.de/wintertraeume/), [Ich spring im Dreieck](https://www.ichspringimdreieck.de/schlitten-und-ski-fahren-mit-kindern/)                                                                         |
| Kinderhang Im Leitle (Garmisch-Partenkirchen) | im-leitle-garmisch      | 47.49877, 11.08036 | ?    | yes            | [Bergwelten](https://www.bergwelten.com/t/r/10347)                                                                                                                                                                                            |
| Huberspitz (Hausham)                          | huberspitz-hausham      | 47.74556, 11.82658 | ?    | ?              | [Bergtour-Online](https://www.bergtour-online.de/bergtouren/wintertouren/rodeltouren/huberspitz-rodel/), [familienurlaub-info.com](https://www.familienurlaub-info.com/winter/rodeln-mit-kindern/bayern/muenchen/)                            |

Not taken: the playground hill at Theodor-Kober-Straße (Trudering), because we found only a directory entry and no recommendation.
