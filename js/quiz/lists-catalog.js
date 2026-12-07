/**
 * Community list catalogue: "name them all" quizzes modelled on the most-played user-made geography quizzes.
 *
 * Each list:
 *   key        url key (#/play/list?list=<key>)
 *   title      short name shown on cards and in the HUD
 *   blurb      one-line description shown on cards
 *   icon, hue  existing icon name / .hue-* name
 *   category   key of CATEGORIES
 *   ids()      country ids, computed from `geo` at runtime (never hand-copied from the data when it can be derived)
 *   timeLimit  seconds, or null for "about 10 s per country" (see defaultTimeLimit)
 *   ordered    true for rankings: the side panel shows rank slots with the stat
 *   stat(c)    (ordered lists) text shown next to a rank slot
 *   why(c)     one-line reason a real country is NOT on the list, or null for the generic message
 *   variant    optional engine variant ('twoletters')
 *   glyph      optional big letter used instead of the icon on cards
 *   featured   shown in the "Featured" row of the browse page
 *
 * Clubs (EU, NATO, G7…) are static: membership as of late 2026.
 */
import { geo, fmtArea, fmtPopulation } from '../core/data.js';

export const CATEGORIES = [
  { key: 'borders', label: 'Borders & islands', icon: 'link', hue: 'blue' },
  { key: 'letters', label: 'Letters & names', icon: 'keyboard', hue: 'violet' },
  { key: 'rankings', label: 'Rankings', icon: 'bar-chart', hue: 'gold' },
  { key: 'languages', label: 'Languages & money', icon: 'languages', hue: 'rose' },
  { key: 'clubs', label: 'Clubs & alliances', icon: 'landmark', hue: 'teal' },
  { key: 'speed', label: 'Speed rounds', icon: 'zap', hue: 'pink' },
];

/* ------------------------------------------------------------------ helpers */

export const strip = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
const lettersOf = (c) => strip(c.name).toLowerCase().replace(/[^a-z]/g, '');
const wordsOf = (c) => strip(c.name).toLowerCase().split(/[^a-z]+/).filter(Boolean);
const get = (id) => geo.byId.get(id);
const sortByName = (a, b) => a.name.localeCompare(b.name);
const idsOf = (arr) => arr.map((c) => c.id);
const ordinal = (n) => {
  const v = n % 100;
  if (v >= 11 && v <= 13) return `${n}th`;
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
};
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

/** The data links India and Sri Lanka as land neighbours (a shoal chain, not a land border). */
const NOT_LAND = new Set(['IND|LKA', 'LKA|IND']);
export const landBorders = (c) => c.borders.filter((b) => geo.byId.has(b) && !NOT_LAND.has(`${c.id}|${b}`));

/** Default timer: about 10 s per country, between 1 and 15 minutes. */
export const defaultTimeLimit = (n) => Math.min(900, Math.max(60, Math.ceil((n * 10) / 15) * 15));

/* ------------------------------------------------------------------ definitions */

const LISTS_DEF = [];
const add = (def) => LISTS_DEF.push({ timeLimit: null, ordered: false, why: null, ...def });

/* ---- Borders & islands */
add({
  key: 'landlocked', title: 'Landlocked countries', blurb: 'Countries with no coastline at all.',
  icon: 'mountain', hue: 'blue', category: 'borders', featured: true,
  ids: () => idsOf(geo.countries.filter((c) => c.landlocked)),
  why: (c) => `${c.name} has a coastline.`,
});
add({
  key: 'double-landlocked', title: 'Double-landlocked', blurb: 'Landlocked, and every neighbour is landlocked too.',
  icon: 'lock', hue: 'violet', category: 'borders',
  ids: () => idsOf(geo.countries.filter((c) => {
    const nb = landBorders(c);
    return c.landlocked && nb.length && nb.every((b) => get(b).landlocked);
  })),
  why: (c) => {
    if (!c.landlocked) return `${c.name} has a coastline.`;
    const coastal = landBorders(c).map(get).find((n) => !n.landlocked);
    return coastal ? `${c.name} is landlocked, but ${coastal.name} next door has a coast.` : null;
  },
});
add({
  key: 'islands', title: 'Island nations', blurb: 'Countries made of islands, with no land border.',
  icon: 'anchor', hue: 'teal', category: 'borders', featured: true,
  ids: () => idsOf(geo.countries.filter((c) => !landBorders(c).length && !c.landlocked)),
  why: (c) => {
    if (c.landlocked) return `${c.name} is landlocked but not an island.`;
    const nb = landBorders(c).map(get);
    return nb.length ? `${c.name} shares a land border with ${nb[0].name}.` : null;
  },
});
add({
  key: 'one-neighbour', title: 'Exactly one neighbour', blurb: 'Countries that share a land border with just one other.',
  icon: 'link', hue: 'amber', category: 'borders',
  ids: () => idsOf(geo.countries.filter((c) => landBorders(c).length === 1)),
  why: (c) => {
    const n = landBorders(c).length;
    return n ? `${c.name} has ${plural(n, 'neighbour')}.` : `${c.name} has no land neighbours.`;
  },
});
add({
  key: 'most-neighbours', title: 'Most neighbours', blurb: 'Every country with eight or more land neighbours.',
  icon: 'users', hue: 'orange', category: 'borders', ordered: true,
  ids: () => idsOf(geo.countries.filter((c) => landBorders(c).length >= 8)
    .sort((a, b) => landBorders(b).length - landBorders(a).length || sortByName(a, b))),
  stat: (c) => `${landBorders(c).length} neighbours`,
  rankValue: (c) => landBorders(c).length,
  why: (c) => `${c.name} has only ${plural(landBorders(c).length, 'neighbour')}.`,
});

/* ---- Letters & names */
const initialOf = (c) => strip(c.name)[0].toUpperCase();
const LETTER_HUES = ['violet', 'blue', 'teal', 'lime', 'amber', 'orange', 'rose', 'pink'];
let hueI = 0;
// One list per initial that has at least one country (when the data isn't loaded yet, offer every letter).
for (const L of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
  if (geo.countries.length && !geo.countries.some((c) => initialOf(c) === L)) continue;
  add({
    key: `letter-${L.toLowerCase()}`, title: `Start with ${L}`, blurb: `Every country whose name begins with ${L}.`,
    icon: 'keyboard', hue: LETTER_HUES[hueI++ % LETTER_HUES.length], category: 'letters', glyph: L, letter: L,
    ids: () => idsOf(geo.countries.filter((c) => initialOf(c) === L)),
    why: (c) => `${c.name} doesn't start with ${L}.`,
  });
}
add({
  key: 'four-letters', title: 'Four-letter countries', blurb: 'Names exactly four letters long.',
  icon: 'ruler', hue: 'lime', category: 'letters',
  ids: () => idsOf(geo.countries.filter((c) => lettersOf(c).length === 4)),
  why: (c) => `${c.name} has ${lettersOf(c).length} letters.`,
});
add({
  key: 'five-letters', title: 'Five-letter countries', blurb: 'Names exactly five letters long.',
  icon: 'ruler', hue: 'teal', category: 'letters',
  ids: () => idsOf(geo.countries.filter((c) => lettersOf(c).length === 5)),
  why: (c) => `${c.name} has ${lettersOf(c).length} letters.`,
});
add({
  key: 'contains-z', title: 'Countries containing Z', blurb: 'Hunt for the Z anywhere in the name.',
  icon: 'zap', hue: 'pink', category: 'letters',
  ids: () => idsOf(geo.countries.filter((c) => lettersOf(c).includes('z'))),
  why: (c) => `${c.name} has no Z in it.`,
});
const isLandWord = (w) => /lands?$/.test(w) && !w.startsWith('island');
add({
  key: 'land-names', title: 'The “-land” countries', blurb: 'Names that end in -land, like Poland or Iceland.',
  icon: 'flag', hue: 'blue', category: 'letters',
  ids: () => idsOf(geo.countries.filter((c) => wordsOf(c).some(isLandWord))),
  why: (c) => `${c.name} has no “-land” in its name.`,
});
add({
  key: 'stan-names', title: 'The “-stan” countries', blurb: 'Names that end in -stan, “land of” in Persian.',
  icon: 'compass', hue: 'orange', category: 'letters',
  ids: () => idsOf(geo.countries.filter((c) => wordsOf(c).some((w) => w.endsWith('stan')))),
  why: (c) => `${c.name} doesn't end in “-stan”.`,
});

/* ---- Rankings */
const areaText = (a) => (a < 10 ? `${+a.toFixed(2)} km²` : fmtArea(a));
const popText = (p) => `${fmtPopulation(p)}${p >= 1e6 ? '' : ' people'}`;
const rankedBy = (key, dir) => [...geo.countries].sort((a, b) => dir * (b[key] - a[key]) || sortByName(a, b));
add({
  key: 'most-populous-20', title: '20 most populous', blurb: 'The twenty biggest countries by population.',
  icon: 'users', hue: 'gold', category: 'rankings', ordered: true, featured: true,
  ids: () => idsOf(rankedBy('population', 1).slice(0, 20)),
  stat: (c) => popText(c.population), rankValue: (c) => c.population,
  why: (c) => `${c.name} is ${ordinal(rankedBy('population', 1).findIndex((x) => x.id === c.id) + 1)} by population.`,
});
add({
  key: 'largest-20', title: '20 largest by area', blurb: 'The twenty biggest countries on the map.',
  icon: 'maximize', hue: 'amber', category: 'rankings', ordered: true, featured: true,
  ids: () => idsOf(rankedBy('area', 1).slice(0, 20)),
  stat: (c) => areaText(c.area), rankValue: (c) => c.area,
  why: (c) => `${c.name} is ${ordinal(rankedBy('area', 1).findIndex((x) => x.id === c.id) + 1)} by area.`,
});
add({
  key: 'smallest-15', title: '15 smallest by area', blurb: 'Tiny states, from the Vatican up.',
  icon: 'minus', hue: 'lime', category: 'rankings', ordered: true,
  ids: () => idsOf(rankedBy('area', -1).slice(0, 15)),
  stat: (c) => areaText(c.area), rankValue: (c) => -c.area,
  why: (c) => `${c.name} is only ${ordinal(rankedBy('area', -1).findIndex((x) => x.id === c.id) + 1)} smallest by area.`,
});
add({
  key: 'least-populous-15', title: '15 least populous', blurb: 'The countries with the fewest people.',
  icon: 'users', hue: 'teal', category: 'rankings', ordered: true,
  ids: () => idsOf(rankedBy('population', -1).slice(0, 15)),
  stat: (c) => popText(c.population), rankValue: (c) => -c.population,
  why: (c) => `${c.name} is only ${ordinal(rankedBy('population', -1).findIndex((x) => x.id === c.id) + 1)} least populous.`,
});

/* ---- Languages & money (official languages from the data, with a few corrections where it lists
        a widely spoken but not official language) */
const speaks = (lang, { not = [], notes = {} } = {}) => ({
  ids: () => idsOf(geo.countries.filter((c) => c.languages.includes(lang) && !not.includes(c.id))),
  why: (c) => notes[c.id]
    || (c.languages.length ? `${c.name}'s official ${c.languages.length === 1 ? 'language is' : 'languages are'} ${c.languages.slice(0, 3).join(', ')}.` : null),
});
add({
  key: 'spanish', title: 'Spanish-speaking', blurb: 'Countries where Spanish is an official language.',
  icon: 'languages', hue: 'rose', category: 'languages', ...speaks('Spanish', { not: ['BLZ'], notes: { BLZ: 'Belize’s only official language is English.' } }),
});
add({
  key: 'french', title: 'French-speaking', blurb: 'Countries where French is an official language.',
  icon: 'languages', hue: 'blue', category: 'languages',
  ...speaks('French', { not: ['LBN', 'MUS'], notes: { LBN: 'Lebanon’s official language is Arabic.', MUS: 'Mauritius has no official language in law, though English and French are widely used.' } }),
});
add({
  key: 'english', title: 'English-speaking', blurb: 'Countries where English is an official language.',
  icon: 'languages', hue: 'violet', category: 'languages',
  ...speaks('English', { not: ['ERI', 'MYS'], notes: { ERI: 'Eritrea has no official language. English is just one of its working languages.', MYS: 'Malaysia’s only official language is Malay.' } }),
});
add({
  key: 'arabic', title: 'Arabic-speaking', blurb: 'Countries where Arabic is an official language.',
  icon: 'languages', hue: 'amber', category: 'languages',
  ...speaks('Arabic', { not: ['ERI', 'ISR'], notes: { ERI: 'Eritrea has no official language.', ISR: 'Hebrew is Israel’s official language. Arabic has a special status.' } }),
});
add({
  key: 'portuguese', title: 'Portuguese-speaking', blurb: 'The nine countries where Portuguese is official.',
  icon: 'languages', hue: 'lime', category: 'languages', ...speaks('Portuguese'),
});
/* Eurozone in 2026 (Bulgaria joined 1 January), plus the places that use the euro by agreement or on their own.
   Zimbabwe lists the euro among many currencies but doesn't use it day to day. */
add({
  key: 'euro', title: 'Countries using the euro', blurb: 'Eurozone members plus microstates and Kosovo.',
  icon: 'coins', hue: 'gold', category: 'languages', featured: true,
  ids: () => idsOf(geo.countries.filter((c) => c.id === 'BGR' || (c.id !== 'ZWE' && c.currencies.some((x) => x.code === 'EUR')))),
  why: (c) => {
    const cur = c.currencies[0];
    return cur ? `${c.name} uses the ${cur.name}.` : null;
  },
});

/* ---- Clubs & alliances (membership in late 2026) */
const club = (key, title, blurb, icon, hue, ids, label, extra = {}) => add({
  key, title, blurb, icon, hue, category: 'clubs',
  ids: () => ids.filter((id) => geo.byId.has(id)),
  why: (c) => extra.notes?.[c.id] || `${c.name} isn't in ${label}.`,
  ...extra.def,
});
club('eu', 'European Union', 'The 27 member states of the EU.', 'flag', 'blue',
  ['AUT', 'BEL', 'BGR', 'HRV', 'CYP', 'CZE', 'DNK', 'EST', 'FIN', 'FRA', 'DEU', 'GRC', 'HUN', 'IRL', 'ITA', 'LVA', 'LTU', 'LUX', 'MLT', 'NLD', 'POL', 'PRT', 'ROU', 'SVK', 'SVN', 'ESP', 'SWE'],
  'the EU', { notes: { GBR: 'The United Kingdom left the EU in 2020.' }, def: { featured: true } });
club('nato', 'NATO members', 'The 32 members of the North Atlantic alliance.', 'award', 'teal',
  ['ALB', 'BEL', 'BGR', 'CAN', 'HRV', 'CZE', 'DNK', 'EST', 'FIN', 'FRA', 'DEU', 'GRC', 'HUN', 'ISL', 'ITA', 'LVA', 'LTU', 'LUX', 'MNE', 'NLD', 'MKD', 'NOR', 'POL', 'PRT', 'ROU', 'SVK', 'SVN', 'ESP', 'SWE', 'TUR', 'GBR', 'USA'],
  'NATO', { def: { featured: true } });
club('g7', 'The G7', 'Seven large economies that meet every year.', 'landmark', 'gold',
  ['CAN', 'FRA', 'DEU', 'ITA', 'JPN', 'GBR', 'USA'], 'the G7');
club('g20', 'The G20', 'The nineteen countries of the G20 (the EU and African Union also sit).', 'globe', 'violet',
  ['ARG', 'AUS', 'BRA', 'CAN', 'CHN', 'FRA', 'DEU', 'IND', 'IDN', 'ITA', 'JPN', 'MEX', 'RUS', 'SAU', 'ZAF', 'KOR', 'TUR', 'GBR', 'USA'], 'the G20');
club('asean', 'ASEAN members', 'South-East Asia’s eleven-member regional bloc.', 'compass', 'orange',
  ['BRN', 'KHM', 'IDN', 'LAO', 'MYS', 'MMR', 'PHL', 'SGP', 'THA', 'TLS', 'VNM'], 'ASEAN');

/* ---- Speed rounds */
add({
  key: 'two-letters', title: 'Countries by first two letters', blurb: 'Type two letters. Every country that starts with them appears at once.',
  icon: 'zap', hue: 'pink', category: 'speed', featured: true, variant: 'twoletters', timeLimit: 90,
  ids: () => idsOf(geo.countries),
});

/* ------------------------------------------------------------------ public API */

export const LISTS = LISTS_DEF;
export const getList = (key) => LISTS.find((l) => l.key === key) || null;

/** Rank (1-based, ties share a rank) of each id of an ordered list, as { id: rank }. */
export function ranksOf(list) {
  const ids = list.ids();
  const out = {};
  ids.forEach((id, i) => {
    const prev = ids[i - 1];
    out[id] = i && list.rankValue(get(id)) === list.rankValue(get(prev)) ? out[prev] : i + 1;
  });
  return out;
}
