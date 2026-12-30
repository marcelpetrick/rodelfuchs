// SPDX-License-Identifier: GPL-3.0-or-later
import type { Lang } from '../contract/types';

export interface Release {
  version: string;
  /** 1 to 5 short points for visitors. */
  notes: Record<Lang, string[]>;
}

/** Newest version first. */
export const RELEASES: Release[] = [
  {
    version: '0.16.2',
    notes: {
      de: [
        'Obere Firstalm: Ob eigene Schlitten erlaubt sind, sagt die Quelle nicht. Jetzt steht dort „unbekannt“',
      ],
      en: [
        'Obere Firstalm: the source does not say whether own sleds are allowed. The page now says "unknown"',
      ],
    },
  },
  {
    version: '0.16.1',
    notes: {
      de: ['Der Link zur Rodelbahn Bacheralm führt wieder zur richtigen Seite'],
      en: ['The link to the Bacheralm sled run opens the right page again'],
    },
  },
  {
    version: '0.16.0',
    notes: {
      de: [
        'Lädt eine Quelle nicht, steht es jetzt oben in der Liste: welche Daten, warum, und wann es weitergeht',
        'Vorschläge und Details zeigen zuerst Preis und Route, und ab 16 Uhr plant die Liste für morgen',
        'Schneestationen zeigen die gemessene Schneehöhe der letzten Tage',
        'Orte auch mit italienischem Namen finden, zum Beispiel Vipiteno. 29 Betriebsmeldungen sind neu geprüft',
        'Handy: Schneekarte und Wetter machen Platz für die Karte. Ein Link verrät nie, wo du bist',
      ],
      en: [
        'When a source does not load, the top of the list now says which data, why, and when it tries again',
        'Suggestions and details show price and route first, and from 4 pm the list plans for tomorrow',
        'Snow stations show the measured snow depth of the last days',
        'Find places by their Italian name too, for example Vipiteno. 29 opening reports were checked again',
        'Phone: the snow map and the weather make room for the map. A link never tells where you are',
      ],
    },
  },
  {
    version: '0.15.0',
    notes: {
      de: [
        '„Nur Favoriten“ gilt jetzt auch für die Karte',
        'Stark vergrößert oder in sehr niedrigen Fenstern scrollt jetzt die ganze Seite, und nichts verdeckt mehr die Karte',
        'Handy quer: Die Quellen der Karte überdecken keine Knöpfe mehr',
        'Endet eine Sperre laut Quelle an einem Datum, steht danach „unbekannt“ statt „geschlossen“',
      ],
      en: [
        '“Favourites only” now also applies to the map',
        'With a high zoom or in very low windows the whole page scrolls, and nothing covers the map',
        'Phone held sideways: the sources of the map no longer cover any buttons',
        'When a source names the end of a closure, the page says “unknown” after it, not “closed”',
      ],
    },
  },
  {
    version: '0.14.0',
    notes: {
      de: [
        'Die Filter „Neuschnee“ und „Schneit gerade“ verlassen sich nicht mehr auf eine alte Vorhersage',
        'Sobald das Internet wieder da ist, laden alle Quellen gleich noch einmal',
        'Unbekannter Regen zeigt jetzt ein „?“ und sieht nicht mehr trocken aus',
        'Ein geteilter Link zeigt seine Orte jetzt auch, wenn bei dir „Nur Favoriten“ an ist',
        'Wetterkarte: Ein offenes Fenster holt nach einer Stunde neue Zahlen',
      ],
      en: [
        'The filters “fresh snow” and “snowing now” no longer trust an old forecast',
        'As soon as the internet is back, all sources load once more',
        'Unknown rain now shows a “?” and no longer looks dry',
        'A shared link now shows its places even when your “only favourites” is on',
        'Weather map: an open window gets new numbers after an hour',
      ],
    },
  },
  {
    version: '0.13.0',
    notes: {
      de: [
        'Wetterkarte: Neuschnee von jetzt bis zur gewählten Stunde, zum Beispiel bis morgen früh',
        'Wetterkarte: Temperatur und Windböen, mit einer Zahl in jedem Feld',
        'Ein Tipp auf die Karte nennt auch Neuschnee oder Böen für genau diesen Punkt',
      ],
      en: [
        'Weather map: new snow from now until the chosen hour, for example until tomorrow morning',
        'Weather map: temperature and gusts of wind, with a number in each field',
        'A tap on the map also names the new snow or the gusts for exactly this point',
      ],
    },
  },
  {
    version: '0.12.0',
    notes: {
      de: [
        'Die Legende lässt sich auf jedem Bildschirm ganz lesen',
        'Handy: Escape im Menü zeigt keine Fehlermeldung mehr',
        'Mit der Tastatur: Die Karte ist direkt erreichbar, der Fokus bleibt im Bild, und Eingabe misst die Luftlinie',
      ],
      en: [
        'All of the legend can be read on every screen',
        'Phone: Escape in the menu no longer shows an error message',
        'With the keyboard: jump straight to the map, keep the focus in view, and measure distances with Enter',
      ],
    },
  },
  {
    version: '0.11.0',
    notes: {
      de: [
        'Der Knopf im Fenster „Filter“ sagt, wie viele Orte übrig sind',
        'Die Hinweise zu fünf Bahnen sind auf dem Stand vom 27. Dezember',
        'Der Text zum Datenschutz nennt genauer, welche Orte an den Wetterdienst gehen',
      ],
      en: [
        'The button in the filter window says how many places are left',
        'The notes about five runs are up to date as of 27 December',
        'The privacy text says more exactly which places go to the weather service',
      ],
    },
  },
  {
    version: '0.10.0',
    notes: {
      de: [
        'Neu: Orte mit einem Teil ihres Namens suchen',
        'Neu: Die Details zeigen das Wetter der nächsten Tage, und langes Drücken erklärt jeden Knopf',
        'Verborgene Orte mit einem Tipp zurückholen; der Startpunkt steht jetzt auch im Filter',
        'Die Karte zeigt, welche Orte zu allen Filtern passen, auch in Gruppen',
        'Nimmt der Wetterdienst keine Anfragen mehr an, sagt die Seite das und fragt nach etwa einer Minute noch einmal',
      ],
      en: [
        'New: find a place by typing part of its name',
        'New: the details show the weather of the next days, and a long press explains each button',
        'Bring back hidden places with one tap; the start point is now in the filters too',
        'The map shows which places pass all filters, also in groups',
        'When the weather service takes no more requests, the page says so and asks once more after about a minute',
      ],
    },
  },
  {
    version: '0.9.0',
    notes: {
      de: [
        'Neu: Die Details eines Rodelplatzes nennen starke Böen und Tauwetter für die Zeit von 9 bis 16 Uhr',
        'Neu: Links zu den amtlichen Lawinen- und Wetterwarnungen der Region',
        'Handy: Wetterknöpfe und Zoom liegen nicht mehr übereinander, auch im Querformat bleibt der Zeitregler sichtbar',
        'Die Quellen der Karte bleiben sichtbar, wenn man ein Tablet dreht',
        'Schneekarte: Ein Tal gilt erst als schneefrei, wenn zwei Stationen das bestätigen',
      ],
      en: [
        'New: the details of a place point out strong gusts and thaw between 9 am and 4 pm',
        'New: links to the official avalanche and weather warnings of the region',
        'Phone: the weather buttons and the zoom no longer cover each other, and the time slider stays in view when the phone is held sideways',
        'The sources of the map stay in view when somebody turns a tablet',
        'Snow map: a valley counts as bare only when two stations confirm it',
      ],
    },
  },
  {
    version: '0.8.1',
    notes: {
      de: ['Wartung: aktuelle Werkzeuge und genauere Dokumente. An der Karte ändert sich nichts'],
      en: ['Maintenance: current tools and more exact documents. Nothing changes on the map'],
    },
  },
  {
    version: '0.8.0',
    notes: {
      de: [
        'Neu: Knopf „Wetter“ auf der Karte zeigt vorhergesagten Regen und Schnee, bis zu 48 Stunden voraus',
        'Der Zeitregler wählt die Stunde, mit Abkürzungen für heute und morgen',
        'Ein Tipp auf die Karte zeigt Regen, Neuschnee, Temperatur und Schneefallgrenze für genau diesen Punkt',
        'Auch jede Schneestation zeigt jetzt eine kurze Vorhersage',
      ],
      en: [
        'New: the button "Weather" on the map shows the forecast of rain and snow, up to 48 hours ahead',
        'The time slider chooses the hour, with short cuts for today and tomorrow',
        'A tap on the map shows rain, new snow, temperature and snow line for exactly this point',
        'Each snow station now shows a short forecast too',
      ],
    },
  },
  {
    version: '0.7.1',
    notes: {
      de: [
        'Schneekarte: Falsche Messwerte einzelner Stationen werden öfter erkannt, richtige seltener weggelassen',
        'Schneekarte: Die Prüfung der Stationen braucht nur noch etwa halb so lang',
      ],
      en: [
        'Snow map: wrong readings of single stations are found more often, right ones are left out less often',
        'Snow map: the check of the stations takes only about half the time',
      ],
    },
  },
  {
    version: '0.7.0',
    notes: {
      de: [
        'Neu: die Schneekarte. Farben zeigen, wie viel Schnee zwischen den Messstationen ungefähr liegt',
        'Ein- und ausschalten mit dem Knopf „Schneekarte“; ein Tipp auf die Karte nennt Höhe und Schnee',
        'Die Werte sind berechnet, nicht gemessen. Wo zu wenig bekannt ist, ist die Karte schraffiert',
      ],
      en: [
        'New: the snow map. Colours show roughly how much snow lies between the measuring stations',
        'Switch it on and off with the button “Snow map”; a tap on the map gives the height and the snow',
        'The values are calculated, not measured. Where too little is known, the map is hatched',
      ],
    },
  },
  {
    version: '0.6.1',
    notes: {
      de: [
        'Neu geprüft am 25.12.: Serles, Pinnisalm und Blomberg sind zu; Preise für Blomberg und Wallberg',
        'Preise: Fehlt die Karte für ein Kind, zählen die bekannten Karten der anderen weiter mit',
        'Städtische Hügel: Rodeln ist kostenlos, ob Parken etwas kostet, steht jetzt als unbekannt da',
        'Große Schrift aus deinem Browser wird übernommen, und der Ausdruck nennt die Zeit der Daten',
      ],
      en: [
        'Checked again on 25 December: Serles, Pinnisalm and Blomberg are closed; prices for Blomberg and Wallberg',
        'Prices: when the ticket of one child is missing, the known tickets of the others still count',
        'City hills: sledding is free; whether parking costs something is now marked as unknown',
        'The page follows the large text of your browser, and the printout names the time of the data',
      ],
    },
  },
  {
    version: '0.6.0',
    notes: {
      de: [
        'Fünf Sprachen: Deutsch, Englisch, Französisch, Spanisch und Italienisch, mit Flagge im Menü',
        'Viel schneller auf dem Handy: Die Liste baut nur die Orte auf, die du gleich siehst',
        'Ein geteilter Link ändert deine gespeicherten Filter und Favoriten nicht mehr',
        'Preise: Die Liste zeigt jetzt auch die teurere Karte und was sie ersetzt',
        'Fällt ein Teil der Vorhersagen aus, bleiben die anderen gespeichert',
      ],
      en: [
        'Five languages: German, English, French, Spanish and Italian, with flags in the menu',
        'Much faster on phones: the list only builds the places that you are about to see',
        'A shared link no longer changes your saved filters and favourites',
        'Prices: the list now also shows the dearer ticket and what it replaces',
        'When some forecasts fail to load, the others stay saved',
      ],
    },
  },
  {
    version: '0.5.0',
    notes: {
      de: ['Die Stückliste der Software gibt es jetzt in zwei Formaten: SPDX und CycloneDX'],
      en: ['The software bill of materials now comes in two formats: SPDX and CycloneDX'],
    },
  },
  {
    version: '0.4.0',
    notes: {
      de: [
        'Noch nichts bestätigt? Die Seite nennt bis zu drei Orte, bei denen sich ein Anruf lohnt',
        'Regen am Tag zählt mit: Verregnete Orte rutschen nach hinten',
        'Alte Schneehöhen, Vorhersagen und Preise sind als „veraltet“ markiert',
        'Der Zurück-Knopf des Handys führt zur Liste und verlässt die Seite nicht mehr',
        'Mehr Übersicht auf dem Handy: Die Messstationen sind zuerst aus',
      ],
      en: [
        'Nothing confirmed yet? The page names up to three places that are worth a call',
        'Rain during the day counts: rainy places move down the list',
        'Old snow depths, forecasts and prices are marked as “out of date”',
        'The back button of the phone leads to the list and no longer leaves the page',
        'A clearer map on phones: the snow stations start switched off',
      ],
    },
  },
  {
    version: '0.3.0',
    notes: {
      de: [
        '16 geprüfte Rodelplätze mehr: Lenggries, Mittenwald, Aschau, Achensee, Bad Tölz und andere',
        'Fast 200 weitere Bahnen aus OpenStreetMap, klar als „nicht geprüft“ markiert',
        'Zwei Betreiber wollen nicht, dass wir ihre Daten speichern: Dort gibt es nur noch den Link',
        'Mehr Schutz: Die Seite lädt nur eigene Dateien und die genannten Datenquellen',
      ],
      en: [
        '16 more checked sledding places: Lenggries, Mittenwald, Aschau, Achensee, Bad Tölz and others',
        'Almost 200 more runs from OpenStreetMap, clearly marked as “not checked”',
        'Two operators do not want us to store their data: there we only show the link',
        'Better protection: the page loads only its own files and the named data sources',
      ],
    },
  },
  {
    version: '0.2.0',
    notes: {
      de: [
        'Zehn neue Rodelhügel in und um München',
        'Schnellfilter: kostenlos, für kleine Kinder, Tipp von Locals, mehrfach empfohlen',
        'Jeder Tipp zeigt, wer ihn empfiehlt',
        'Orte, die nicht zur Auswahl passen, verschwinden aus Liste und Karte',
      ],
      en: [
        'Ten new sledding hills in and around Munich',
        'Quick filters: free, for small children, local tip, recommended more than once',
        'Each tip shows who recommends it',
        'Places that do not fit your choice leave the list and the map',
      ],
    },
  },
  {
    version: '0.1.0',
    notes: {
      de: [
        'Karte mit Rodelplätzen und Schneestationen',
        'Liste „Wohin heute?“ mit ehrlichen Gründen, was noch zu prüfen ist',
        'Luftlinie ab München messen',
        'Familienpreis, Filter, Deutsch und Englisch, hell und dunkel',
      ],
      en: [
        'Map with sledding places and snow stations',
        'List “Where to go today?” with honest reasons what to check',
        'Measure the straight line from Munich',
        'Family price, filters, German and English, light and dark',
      ],
    },
  },
];
