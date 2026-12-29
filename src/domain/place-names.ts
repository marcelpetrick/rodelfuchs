// SPDX-License-Identifier: GPL-3.0-or-later
// Other official names of regions, towns, valleys and mountains. South Tyrol has two or three for each.
// Only the search uses them: the page shows the usual name of the registry or of the source.
import type { Country } from '../contract/types';
import { matchesSearch, searchWords } from './text';

/** The usual name, its other names, and for a valley the towns in it that do not name it. */
type Row = readonly [name: string, others: readonly string[], towns?: readonly string[]];

/** By country, because the same word is another place elsewhere: Brixen im Thale is in Tyrol. */
export const NAMES: Record<Country, readonly Row[]> = {
  AT: [],
  DE: [['München', ['Munich', 'Monaco di Baviera']]],
  IT: [
    // The region itself, and one of its tourist associations.
    ['Südtirol', ['Alto Adige', 'South Tyrol'], ['Südtirols Süden']],
    ['Sterzing', ['Vipiteno']],
    ['Bozen', ['Bolzano']],
    ['Meran', ['Merano']],
    ['Brixen', ['Bressanone']],
    ['Bruneck', ['Brunico']],
    ['Klausen', ['Chiusa']],
    ['Leifers', ['Laives']],
    ['Glurns', ['Glorenza']],
    // Wipptal and Eisack valley
    ['Brenner', ['Brennero']],
    ['Gossensass', ['Colle Isarco']],
    ['Pflersch', ['Fleres']],
    ['Pflerschtal', ['Val di Fleres']],
    ['Rosskopf', ['Monte Cavallo']],
    ['Ratschings', ['Racines']],
    ['Ridnaun', ['Ridanna']],
    ['Ridnauntal', ['Val Ridanna']],
    ['Pfitsch', ['Val di Vizze']],
    ['Pfitschtal', ['Val di Vizze']],
    ['Freienfeld', ['Campo di Trens']],
    ['Franzensfeste', ['Fortezza']],
    ['Eisacktal', ['Valle Isarco']],
    ['Vahrn', ['Varna']],
    ['Natz-Schabs', ['Naz-Sciaves']],
    ['Lüsen', ['Luson']],
    ['Feldthurns', ['Velturno']],
    ['Villnöss', ['Funes']],
    ['Villnösstal', ['Val di Funes']],
    ['Villanders', ['Villandro']],
    ['Barbian', ['Barbiano']],
    ['Waidbruck', ['Ponte Gardena']],
    ['Lajen', ['Laion']],
    ['Mühlbach', ['Rio di Pusteria']],
    ['Meransen', ['Maranza']],
    ['Rodeneck', ['Rodengo']],
    // Puster valley and its side valleys
    ['Pustertal', ['Val Pusteria']],
    ['Hochpustertal', ['Alta Pusteria']],
    ['Vintl', ['Vandoies']],
    ['Terenten', ['Terento']],
    ['Kiens', ['Chienes']],
    ['Pfalzen', ['Falzes']],
    ['St. Lorenzen', ['San Lorenzo di Sebato']],
    ['Reischach', ['Riscone']],
    ['Kronplatz', ['Plan de Corones']],
    ['Percha', ['Perca']],
    ['Olang', ['Valdaora']],
    ['Rasen', ['Rasun']],
    ['Antholz', ['Anterselva']],
    ['Antholzertal', ['Valle Anterselva']],
    ['Welsberg', ['Monguelfo']],
    ['Taisten', ['Tesido']],
    ['Gsies', ['Casies']],
    ['Gsieser Tal', ['Valle di Casies']],
    ['Prags', ['Braies']],
    ['Pragser Tal', ['Valle di Braies']],
    ['Niederdorf', ['Villabassa']],
    ['Toblach', ['Dobbiaco']],
    ['Innichen', ['San Candido']],
    ['Sexten', ['Sesto']],
    ['Drei Zinnen', ['Tre Cime']],
    ['Sand in Taufers', ['Campo Tures']],
    ['Rein in Taufers', ['Riva di Tures']],
    ['Ahrntal', ['Valle Aurina']],
    ['Luttach', ['Lutago']],
    ['Steinhaus', ['Cadipietra']],
    ['Prettau', ['Predoi']],
    ['Mühlwald', ['Selva dei Molini']],
    ['Speikboden', ['Monte Spico']],
    // Ladin valleys
    ['St. Ulrich', ['Ortisei', 'Urtijëi']],
    ['St. Christina', ['Santa Cristina']],
    ['Wolkenstein', ['Selva di Val Gardena', 'Sëlva']],
    ['Gröden', ['Val Gardena', 'Gherdëina'], ['St. Ulrich', 'St. Christina', 'Wolkenstein']],
    ['Gadertal', ['Val Badia']],
    ['Abtei', ['Badia']],
    ['Kolfuschg', ['Colfosco']],
    ['St. Kassian', ['San Cassiano']],
    ['Hochabtei', ['Alta Badia'], ['Corvara', 'Kolfuschg', 'Abtei', 'St. Kassian']],
    ['Enneberg', ['Marebbe']],
    ['St. Vigil', ['San Vigilio']],
    ['Wengen', ['La Valle']],
    ['St. Martin in Thurn', ['San Martino in Badia']],
    // Around Bozen and the Schlern
    ['Kastelruth', ['Castelrotto']],
    ['Seis', ['Siusi']],
    ['Seiser Alm', ['Alpe di Siusi']],
    ['Schlern', ['Sciliar']],
    ['Völs am Schlern', ['Fiè allo Sciliar']],
    ['Tiers', ['Tires']],
    ['Ritten', ['Renon']],
    ['Klobenstein', ['Collalbo']],
    ['Oberbozen', ['Soprabolzano']],
    ['Jenesien', ['San Genesio']],
    ['Mölten', ['Meltina']],
    ['Sarntal', ['Val Sarentino']],
    ['Sarnthein', ['Sarentino']],
    ['Reinswald', ['San Martino']],
    ['Eggental', ['Val d’Ega']],
    ['Welschnofen', ['Nova Levante']],
    ['Deutschnofen', ['Nova Ponente']],
    ['Karersee', ['Carezza']],
    ['Aldein', ['Aldino']],
    ['Radein', ['Redagno']],
    ['Truden', ['Trodena']],
    ['Altrei', ['Anterivo']],
    ['Kaltern', ['Caldaro']],
    ['Eppan', ['Appiano']],
    // Around Meran
    ['Dorf Tirol', ['Tirolo']],
    ['Schenna', ['Scena']],
    ['Hafling', ['Avelengo']],
    ['Vöran', ['Verano']],
    ['Partschins', ['Parcines']],
    ['Naturns', ['Naturno']],
    ['Schnals', ['Senales']],
    ['Schnalstal', ['Val Senales']],
    ['Passeier', ['Passiria']],
    ['Passeiertal', ['Val Passiria']],
    ['St. Leonhard in Passeier', ['San Leonardo in Passiria']],
    ['St. Martin in Passeier', ['San Martino in Passiria']],
    ['Moos in Passeier', ['Moso in Passiria']],
    ['Ulten', ['Ultimo']],
    ['Ultental', ['Val d’Ultimo']],
    ['Proveis', ['Proves']],
    ['Laurein', ['Lauregno']],
    // Vinschgau
    ['Vinschgau', ['Val Venosta']],
    ['Latsch', ['Laces']],
    ['Martell', ['Martello']],
    ['Martelltal', ['Val Martello']],
    ['Schlanders', ['Silandro']],
    ['Laas', ['Lasa']],
    ['Prad', ['Prato allo Stelvio']],
    ['Stilfs', ['Stelvio']],
    ['Sulden', ['Solda']],
    ['Schluderns', ['Sluderno']],
    ['Mals', ['Malles']],
    ['Burgeis', ['Burgusio']],
    ['Schlinig', ['Slingia']],
    ['Graun', ['Curon']],
    ['Reschen', ['Resia']],
    ['St. Valentin auf der Haide', ['San Valentino alla Muta']],
    ['Langtaufers', ['Vallelunga']],
    ['Taufers im Münstertal', ['Tubre']],
  ],
};

export interface OtherName {
  /** The usual name, for example "Sterzing". */
  name: string;
  /** The name that was searched, for example "Vipiteno". */
  other: string;
}

/** Whole words only: "Meran" is not in "Meransen". */
const asWords = (text: string): string => ` ${searchWords(text).join(' ')} `;
const withKeys = (rows: readonly Row[]): { row: Row; keys: string[] }[] =>
  rows.map((row) => ({ row, keys: [row[0], ...(row[2] ?? [])].map(asWords) }));
const KNOWN = { AT: withKeys(NAMES.AT), DE: withKeys(NAMES.DE), IT: withKeys(NAMES.IT) };

/** From this length on the start of a word finds another name. "di" alone says nothing. */
const MIN_START = 3;

/**
 * The other name that makes a place a match. null = the visible texts have every word, or some
 * word is in no name at all.
 */
export function otherNameFor(
  words: string[],
  country: Country,
  ...texts: string[]
): OtherName | null {
  const visible = asWords(texts.join(' '));
  const rows = KNOWN[country].filter(({ keys }) => keys.some((key) => visible.includes(key)));
  // Most places have no other name, so the search ends here for them.
  if (rows.length === 0) return null;
  const hidden = words.filter((word) => !matchesSearch([word], ...texts));
  const touched = rows
    .flatMap(({ row: [name, others] }) => others.map((other) => ({ name, other })))
    .filter(({ other }) =>
      searchWords(other).some((known) =>
        hidden.some((word) => [...word].length >= MIN_START && known.startsWith(word)),
      ),
    );
  const [first] = touched;
  const all = touched.map(({ other }) => other);
  return first && matchesSearch(words, ...texts, ...all) ? first : null;
}
