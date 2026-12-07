// Builds src/games/country-craft/stats.json: one value per country for each Country Craft category.
// Run by hand when the figures should be refreshed (it needs the internet; the site build never calls it):
//   node scripts/fetch-country-stats.mjs
// Sources: World Bank open data (CC BY 4.0) and the World Happiness Report table on Wikipedia.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const UA = { 'User-Agent': 'trotle-data-script/1.0 (https://playtrotle.com)' };
const worldTs = readFileSync('src/data/world.ts', 'utf8');
const WORLD = Object.fromEntries(
  [...worldTs.matchAll(/^  ([a-z]{2}): \{ name: (['"])(.*?)\2(?:, aka: \[(.*?)\])?/gm)].map((m) => [
    m[1],
    [m[3], ...(m[4] ? [...m[4].matchAll(/(['"])(.*?)\1/g)].map((x) => x[2]) : [])],
  ]),
);
const CODES = Object.keys(WORLD);

/** Latest value per country (or a fixed year) for one World Bank indicator. */
async function worldBank(indicator, { year } = {}) {
  const q = year ? `date=${year}` : 'mrnev=1';
  const url = `https://api.worldbank.org/v2/country/all/indicator/${indicator}?format=json&per_page=500&${q}`;
  const res = await fetch(url, { headers: UA });
  const [, rows] = await res.json();
  const values = {};
  const years = {};
  for (const r of rows ?? []) {
    const code = String(r.country.id).toLowerCase();
    if (!CODES.includes(code) || r.value === null || Number(r.date) < 2015) continue; // too old to compare fairly
    values[code] = Number(r.value);
    years[code] = Number(r.date);
  }
  return { values, years };
}

const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '');
const BY_NAME = {};
for (const [code, names] of Object.entries(WORLD)) for (const n of names) BY_NAME[norm(n)] = code;
// Spellings the happiness table uses that the guess list doesn't.
Object.assign(BY_NAME, {
  congobrazzaville: 'cg', republicofthecongo: 'cg', congo: 'cg',
  congokinshasa: 'cd', drcongo: 'cd', democraticrepublicofthecongo: 'cd',
  turkiye: 'tr', czechia: 'cz', eswatini: 'sz', ivorycoast: 'ci', cotedivoire: 'ci',
  southkorea: 'kr', northmacedonia: 'mk', myanmar: 'mm', laos: 'la', gambia: 'gm',
});

async function happiness() {
  const url = 'https://en.wikipedia.org/w/api.php?action=parse&page=World_Happiness_Report&prop=wikitext&format=json&formatversion=2';
  const t = (await (await fetch(url, { headers: UA })).json()).parse.wikitext;
  const start = t.indexOf('=== 2026 report ===');
  const table = t.slice(start, t.indexOf('|}', start));
  const values = {};
  const skipped = [];
  for (const m of table.matchAll(/^\|\s*(\d+)\s*\|\|.*?\{\{flag\|([^}|]+)[^}]*\}\}\}?\}?\s*\|\|\s*([\d.]+)/gm)) {
    const code = BY_NAME[norm(m[2])];
    if (code) values[code] = Number(m[3]);
    else skipped.push(m[2]);
  }
  return { values, skipped };
}

const CATS = [
  { id: 'size', title: 'Size', blurb: 'Total area', unit: 'km²', indicator: 'AG.SRF.TOTL.K2' },
  { id: 'people', title: 'People', blurb: 'Population', unit: 'people', indicator: 'SP.POP.TOTL' },
  { id: 'economy', title: 'Economy', blurb: 'GDP in US dollars', unit: 'US$', indicator: 'NY.GDP.MKTP.CD' },
  { id: 'military', title: 'Military', blurb: 'Military spending in US dollars', unit: 'US$', indicator: 'MS.MIL.XPND.CD' },
  { id: 'green', title: 'Clean power', blurb: 'Share of electricity from renewables', unit: '%', indicator: 'EG.ELC.RNEW.ZS' },
  { id: 'tourism', title: 'Tourism', blurb: 'International visitors in 2019', unit: 'visitors', indicator: 'ST.INT.ARVL', year: 2019 },
  { id: 'health', title: 'Long lives', blurb: 'Life expectancy at birth', unit: 'years', indicator: 'SP.DYN.LE00.IN' },
];

const out = { _note: '', categories: {} };
for (const c of CATS) {
  const { values, years } = await worldBank(c.indicator, { year: c.year });
  const ys = Object.values(years);
  out.categories[c.id] = {
    title: c.title,
    blurb: c.blurb,
    unit: c.unit,
    years: `${Math.min(...ys)}–${Math.max(...ys)}`,
    sourceUrl: `https://data.worldbank.org/indicator/${c.indicator}`,
    values,
  };
  console.log(`${c.id}: ${Object.keys(values).length} countries (${out.categories[c.id].years})`);
}
const h = await happiness();
out.categories.happiness = {
  title: 'Happiness',
  blurb: 'Life evaluation score, World Happiness Report 2026',
  unit: 'out of 10',
  years: '2023–2025',
  sourceUrl: 'https://www.worldhappiness.report/ed/2026/',
  values: h.values,
};
console.log(`happiness: ${Object.keys(h.values).length} countries; not in the guess list: ${h.skipped.join(', ')}`);
out._note = `Fetched ${new Date().toISOString().slice(0, 10)} by scripts/fetch-country-stats.mjs. World Bank figures are each country's latest reported year since 2015 (tourism: 2019, before the pandemic). Higher is better in every category.`;

mkdirSync('src/games/country-craft', { recursive: true });
writeFileSync('src/games/country-craft/stats.json', JSON.stringify(out, null, 1) + '\n');
