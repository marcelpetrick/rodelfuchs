# Translations

This page explains how to change a text in five languages. The page speaks German, English, French, Spanish and Italian.
German is the default for everybody. When the browser prefers one of the other four languages, one line in that language offers it. The line stays until the visitor switches or closes it. A shared link keeps its language and shows no offer.

## Where the texts are

| Texts                       | File                                               | Loaded                     |
| --------------------------- | -------------------------------------------------- | -------------------------- |
| Page, German and English    | [src/i18n/texts.ts](../src/i18n/texts.ts)          | always                     |
| Page, French                | [src/i18n/fr.ts](../src/i18n/fr.ts)                | when somebody chooses it   |
| Page, Spanish               | [src/i18n/es.ts](../src/i18n/es.ts)                | when somebody chooses it   |
| Page, Italian               | [src/i18n/it.ts](../src/i18n/it.ts)                | when somebody chooses it   |
| Places, German and English  | [destinations.json](../registry/destinations.json) | always                     |
| Places, the other languages | [registry/i18n](../registry/i18n)                  | together with the language |
| Offer of another language   | [language-offer.ts](../src/ui/language-offer.ts)   | always                     |
| Other names for the search  | [place-names.ts](../src/domain/place-names.ts)     | always                     |
| Release notes               | [src/ui/releases.ts](../src/ui/releases.ts)        | German and English only    |

A text without a translation shows in English. The element then has `lang="en"`, so a screen reader reads it correctly.

## Change or add a text of the page

1. Change the German and the English text in `src/i18n/texts.ts`.
2. Change the same key in `fr.ts`, `es.ts` and `it.ts`. Keep every `{placeholder}`.
3. Run `npm run typecheck`. A missing or an extra key is an error.
4. Run `npx vitest run --config config/vite.config.ts tests/unit/i18n.test.ts`. The change is complete when it passes.

## Change or add a text of a place

1. Change the text in `registry/destinations.json`.
2. In each file of `registry/i18n`, the **German text is the key**. When the German text changes, change the key too.
3. Remove keys that no place uses any more.
4. Run the same test. It names each missing and each left-over text, and it compares the digits.

## Add another name of a place

The search finds "Sterzing" also as "Vipiteno". The page still shows the usual name.

1. Open [src/domain/place-names.ts](../src/domain/place-names.ts). Find the country of the place.
2. Add a row: the usual German name, then the other names. Use only official names of regions, towns, valleys and mountains.
3. For a valley, add the towns whose entries do not name the valley.
4. Leave a name out when you are not sure of it.
5. Run `npx vitest run --config config/vite.config.ts tests/unit/domain/place-names.test.ts`. The change is complete when it passes.

## Rules

- Use short sentences and the informal form: "tu" in French and Italian, "tú" in Spanish.
- Never make a statement stronger. An estimate stays an estimate, "unknown" stays unknown.
- Translate from the German text. Keep all digits in the same order: "24.12." becomes "24/12", never "24 décembre".
- Do not turn a number word into digits, or digits into a word.
- Keep the names of places, huts, lifts and runs. Munich is "Munich", "Múnich", "Monaco di Baviera".
- Use the typographic apostrophe (’) and the quotation marks « ».
- French: put a narrow no-break space (U+202F) before `:` `;` `!` `?` `»` and after `«`. The test finds a normal space.
- Spanish: open each question with `¿` and each exclamation with `¡`.
- Write a text with `{count}` so that it is right for one and for many: "Sites masqués : 1".

## Glossary

| German            | English         | French               | Spanish                | Italian                |
| ----------------- | --------------- | -------------------- | ---------------------- | ---------------------- |
| Rodelbahn         | sled run        | piste de luge        | pista de trineos       | pista da slittino      |
| Rodelhang         | sledding hill   | pente de luge        | ladera para trineos    | pendio per slittini    |
| Rodelplatz        | sledding place  | site de luge         | lugar para trineos     | posto per slittini     |
| Schlitten, Rodel  | sled            | luge                 | trineo                 | slittino               |
| eigener Schlitten | own sled        | luge personnelle     | trineo propio          | slittino proprio       |
| Luftlinie         | straight line   | à vol d’oiseau       | en línea recta         | in linea d’aria        |
| Alm               | hut             | chalet d’alpage      | cabaña                 | malga                  |
| Hütte             | hut             | refuge               | refugio                | rifugio                |
| Bergbahn, Lift    | lift, cable car | remontée (mécanique) | remonte                | impianto               |
| Bergstation       | top station     | station supérieure   | estación superior      | stazione a monte       |
| Talstation        | valley station  | station de la vallée | estación inferior      | stazione a valle       |
| Messstation       | station         | station              | estación               | stazione               |
| Skigebiet         | ski resort      | domaine skiable      | estación de esquí      | comprensorio sciistico |
| Schneehöhe        | snow depth      | hauteur de neige     | altura de nieve        | altezza neve           |
| geschätzt         | estimated       | estimé               | estimado               | stimato                |
| unbekannt         | unknown         | inconnu              | desconocido            | sconosciuto            |
| zuletzt (Betrieb) | last known      | dernier état connu   | último estado conocido | ultimo stato noto      |
| ungeprüft         | not checked     | non vérifié          | sin comprobar          | non verificato         |
| veraltet          | out of date     | pas à jour           | desactualizado         | non aggiornato         |
| Tipp              | tip             | conseil              | consejo                | consiglio              |
| Betreiber         | operator        | exploitant           | responsable            | gestore                |
| Meldung           | report, notice  | annonce              | aviso                  | avviso                 |

## Sentences to check with a native speaker

A second reader compared all texts with the German on 2026-12-25 and changed twelve of them. No native
speaker has read the French, Spanish and Italian texts yet. These are the least certain ones:

| Text                           | Question                                                                                  |
| ------------------------------ | ----------------------------------------------------------------------------------------- |
| All texts of the places        | The German speaks to several people ("ihr"), the translations to one person ("tu", "tú"). |
| `detail.origin.curated`        | "Vérifié à la main", "Comprobado a mano", "Controllato a mano" are literal.               |
| `quick.local-tip`              | "Conseil local" and the others lose the friendly tone of "Tipp von Locals".               |
| `card.beeline`, `list.start`   | The start stands in brackets, because "de Ma position" is wrong in every language.        |
| "Tubes sind verboten"          | "bouées gonflables", "tubos hinchables", "ciambelle gonfiabili".                          |
| "Pistenpflege"                 | "entretien", "preparar la pista", "preparazione". The groomer is not named.               |
| "nur bedingt" (small children) | "sous réserve", "con reservas", "solo con riserva" must stay a clear warning.             |
| "Lawinenlage sicher"           | "situation des avalanches", "situación de aludes", "situazione valanghe".                 |
| "Die Bahn wird beschneit"      | Spanish and Italian speak of artificial snow, French of snow cannons.                     |
