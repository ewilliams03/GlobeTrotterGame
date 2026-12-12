// Builds src/games/country-craft/stats.json: one value per country for each Country Craft category.
// Run by hand when figures should be added or refreshed (it needs the internet; the site build never calls it):
//   node scripts/fetch-country-stats.mjs              fetch only the categories stats.json doesn't have yet
//   node scripts/fetch-country-stats.mjs air coast    (re)fetch just these categories, keep the rest as they are
//   node scripts/fetch-country-stats.mjs --all        refetch every category
// Days already published are frozen in src/games/country-craft/published.json, so a refresh only
// changes days that nobody has played yet.
// Sources: World Bank open data (CC BY 4.0), the World Happiness Report table on Wikipedia and the
// CIA World Factbook's coastline figures, as listed on Wikipedia.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const FILE = 'src/games/country-craft/stats.json';
const UA = { 'User-Agent': 'trotle-data-script/1.0 (https://playtrotle.com)' };
const worldTs = readFileSync('src/data/world.ts', 'utf8');
const WORLD = Object.fromEntries(
  [...worldTs.matchAll(/^  ([a-z]{2}): \{ name: (['"])(.*?)\2(?:, aka: \[(.*?)\])?/gm)].map((m) => [
    m[1],
    [m[3], ...(m[4] ? [...m[4].matchAll(/(['"])(.*?)\1/g)].map((x) => x[2]) : [])],
  ]),
);
const CODES = Object.keys(WORLD);

/** GET a JSON file; waits and tries again if the server says it is busy. */
async function getJson(url, tries = 4) {
  for (let i = 1; ; i++) {
    const res = await fetch(url, { headers: UA });
    if (res.ok) return res.json();
    if (i >= tries || ![429, 502, 503, 504].includes(res.status)) throw new Error(`${res.status} from ${url}`);
    const wait = 30 * i;
    console.log(`  ${res.status} from ${new URL(url).host}, trying again in ${wait}s`);
    await new Promise((r) => setTimeout(r, wait * 1000));
  }
}

/** Latest value per country (or a fixed year) for one World Bank indicator. */
async function worldBank(indicator, { year } = {}) {
  const q = year ? `date=${year}` : 'mrnev=1';
  const url = `https://api.worldbank.org/v2/country/all/indicator/${indicator}?format=json&per_page=500&${q}`;
  const [, rows] = await getJson(url);
  const values = {};
  const years = {};
  for (const r of rows ?? []) {
    const code = String(r.country.id).toLowerCase();
    if (!CODES.includes(code) || r.value === null || Number(r.date) < 2015) continue; // too old to compare fairly
    values[code] = Number(r.value);
    years[code] = Number(r.date);
  }
  const ys = Object.values(years);
  return { values, years: `${Math.min(...ys)}–${Math.max(...ys)}` };
}

const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '');
const BY_NAME = {};
for (const [code, names] of Object.entries(WORLD)) for (const n of names) BY_NAME[norm(n)] = code;
// Spellings the Wikipedia tables use that the guess list doesn't.
Object.assign(BY_NAME, {
  congobrazzaville: 'cg', republicofthecongo: 'cg', congo: 'cg',
  congokinshasa: 'cd', drcongo: 'cd', democraticrepublicofthecongo: 'cd',
  turkiye: 'tr', czechia: 'cz', eswatini: 'sz', ivorycoast: 'ci', cotedivoire: 'ci',
  southkorea: 'kr', northmacedonia: 'mk', myanmar: 'mm', laos: 'la', gambia: 'gm',
  congorepublicofthe: 'cg', congodemocraticrepublicofthe: 'cd', irl: 'ie', federatedstatesofmicronesia: 'fm',
});

async function happiness() {
  const url = 'https://en.wikipedia.org/w/api.php?action=parse&page=World_Happiness_Report&prop=wikitext&format=json&formatversion=2';
  const t = (await getJson(url)).parse.wikitext;
  const start = t.indexOf('=== 2026 report ===');
  const table = t.slice(start, t.indexOf('|}', start));
  const values = {};
  const skipped = [];
  for (const m of table.matchAll(/^\|\s*(\d+)\s*\|\|.*?\{\{flag\|([^}|]+)[^}]*\}\}\}?\}?\s*\|\|\s*([\d.]+)/gm)) {
    const code = BY_NAME[norm(m[2])];
    if (code) values[code] = Number(m[3]);
    else skipped.push(m[2]);
  }
  if (skipped.length) console.log(`  happiness: not in the guess list: ${skipped.join(', ')}`);
  return { values, years: '2023–2025' };
}

// Coastline in km from the CIA World Factbook, read from the "CIA" column of Wikipedia's list. The
// Factbook's own site closed in February 2026. The revision is pinned so a rerun gives the same figures;
// move it on only on purpose. Landlocked countries are listed as 0 km, so they rank last.
const COAST_REVISION = 1388074343;
async function coastline() {
  const url = `https://en.wikipedia.org/w/api.php?action=parse&oldid=${COAST_REVISION}&prop=wikitext&format=json&formatversion=2`;
  const t = (await getJson(url)).parse.wikitext;
  const start = t.indexOf('{| class="wikitable');
  const table = t.slice(start, t.indexOf('\n|}', start));
  const values = {};
  const skipped = [];
  // Each row: | {{flag|Fiji}} || WRI km || CIA km || land area || ...
  for (const row of table.split(/\n\|-[^\n]*/).slice(1)) {
    const cells = row.trim().split('\n')[0].replace(/^\|/, '').split('||').map((c) => c.trim());
    const place = /\{\{flag\|([^}|]+)/.exec(cells[0] ?? '');
    const code = place && BY_NAME[norm(place[1])];
    if (!code) continue; // dependencies, territories, the world total
    // The CIA cell is "{{nts|1129}}", "{{ntsh|0.4}}0" (a hidden sort key, then the figure) or a plain figure.
    const cia = (cells[2] ?? '').replace(/\{\{ntsh\|[^}]*\}\}/g, '').replace(/<ref[^>]*\/>|<ref[^>]*>.*?<\/ref>/g, '').trim();
    const km = /^(?:\{\{nts\|)?([\d,]+(?:\.\d+)?)(?:\}\})?$/.exec(cia);
    if (km) values[code] = Number(km[1].replace(/,/g, ''));
    else skipped.push(`${place[1]} ("${cells[2]}")`);
  }
  if (skipped.length) console.log(`  coast: no figure for ${skipped.join(', ')}`);
  return { values, years: '2026', revision: COAST_REVISION };
}

// `lower: true`: the smallest value ranks first. `zeroRanksLast: true`: every country with none at all
// (a landlocked country's 0 km of coast) is last, rather than sharing a rank partway up.
const CATS = [
  { id: 'size', title: 'Size', blurb: 'Total area', unit: 'km²', indicator: 'AG.SRF.TOTL.K2' },
  { id: 'people', title: 'People', blurb: 'Population', unit: 'people', indicator: 'SP.POP.TOTL' },
  { id: 'economy', title: 'Economy', blurb: 'GDP in US dollars', unit: 'US$', indicator: 'NY.GDP.MKTP.CD' },
  { id: 'military', title: 'Military', blurb: 'Military spending in US dollars', unit: 'US$', indicator: 'MS.MIL.XPND.CD' },
  { id: 'green', title: 'Clean power', blurb: 'Share of electricity from renewables', unit: '%', indicator: 'EG.ELC.RNEW.ZS' },
  { id: 'tourism', title: 'Tourism', blurb: 'International visitors in 2019', unit: 'visitors', indicator: 'ST.INT.ARVL', year: 2019 },
  { id: 'health', title: 'Long lives', blurb: 'Life expectancy at birth', unit: 'years', indicator: 'SP.DYN.LE00.IN' },
  {
    id: 'happiness', title: 'Happiness', blurb: 'Life evaluation score, World Happiness Report 2026', unit: 'out of 10',
    sourceUrl: 'https://www.worldhappiness.report/ed/2026/', fetch: happiness,
  },
  { id: 'nature', title: 'Nature', blurb: 'Share of land covered by forest', unit: '% forest', indicator: 'AG.LND.FRST.ZS' },
  { id: 'air', title: 'Fresh air', blurb: 'Least air pollution (PM2.5)', unit: 'µg/m³', indicator: 'EN.ATM.PM25.MC.M3', lower: true },
  {
    id: 'coast', title: 'Coastline', blurb: 'Length of coastline', unit: 'km of coast', zeroRanksLast: true,
    sourceUrl: 'https://en.wikipedia.org/wiki/List_of_countries_and_dependencies_by_length_of_coastline', fetch: coastline,
  },
];

const out = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : { _note: '', categories: {} };
const args = process.argv.slice(2);
const wanted = args.includes('--all') ? CATS.map((c) => c.id) : args.length ? args : CATS.map((c) => c.id).filter((id) => !out.categories[id]);
const unknown = wanted.filter((id) => !CATS.some((c) => c.id === id));
if (unknown.length) throw new Error(`Unknown categories: ${unknown.join(', ')}. Known: ${CATS.map((c) => c.id).join(', ')}`);
if (!wanted.length) console.log('Every category is already in stats.json. Name categories to refresh them, or pass --all.');

out._note =
  'Made by scripts/fetch-country-stats.mjs; each category records the day it was fetched (the first eight: 2026-12-07). ' +
  "World Bank figures are each country's latest reported year since 2015 (tourism: 2019, before the pandemic). " +
  'Higher is better, except in categories marked "lower": true. In "zeroRanksLast" categories a 0 ranks last.';
// Saved after each category, so one failed source doesn't lose the others.
for (const c of CATS.filter((x) => wanted.includes(x.id))) {
  const { values, years, revision } = c.fetch ? await c.fetch() : await worldBank(c.indicator, { year: c.year });
  out.categories[c.id] = {
    title: c.title,
    blurb: c.blurb,
    unit: c.unit,
    ...(c.lower ? { lower: true } : {}),
    ...(c.zeroRanksLast ? { zeroRanksLast: true } : {}),
    years,
    sourceUrl: c.sourceUrl ?? `https://data.worldbank.org/indicator/${c.indicator}`,
    fetched: new Date().toISOString().slice(0, 10),
    ...(revision ? { revision } : {}),
    values,
  };
  writeFileSync(FILE, JSON.stringify(out, null, 1) + '\n');
  console.log(`${c.id}: ${Object.keys(values).length} countries (${years})`);
}
