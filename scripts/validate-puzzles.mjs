// Validates Globe Links content. Run: npm run validate  (add --check-urls to test source links)
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { buildBanks } from './banks.mjs';
import { checkThemes } from './themes.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');

const categories = JSON.parse(read('src/games/globe-links/categories.json'));
const puzzles = JSON.parse(read('src/games/globe-links/puzzles.json'));
const countryLat = Object.fromEntries([...read('src/data/countries.ts').matchAll(/^\s+([a-z]{2}): \{ name: .*?lat: (-?[\d.]+)/gm)].map((m) => [m[1], Number(m[2])]));
const countryCodes = new Set(Object.keys(countryLat));

const errors = [];
puzzles.forEach((puzzle, i) => {
  const at = `puzzle ${i + 1}`;
  if (puzzle.groups?.length !== 4) return errors.push(`${at}: needs exactly 4 groups`);
  const seen = new Set();
  const cats = puzzle.groups.map((g) => g.category);
  if (new Set(cats).size !== 4) errors.push(`${at}: categories must be distinct`);
  const diffs = puzzle.groups.map((g) => g.difficulty).sort().join();
  if (diffs !== '1,2,3,4') errors.push(`${at}: difficulties must be 1,2,3,4 once each`);

  puzzle.groups.forEach((g) => {
    const cat = categories[g.category];
    if (!cat) return errors.push(`${at}: unknown category "${g.category}"`);
    if (!g.fact || !/^https:\/\//.test(g.sourceUrl ?? '')) errors.push(`${at}/${g.category}: needs a fact and an https sourceUrl`);
    if (g.fact?.includes('—')) errors.push(`${at}/${g.category}: avoid em dashes in copy`);
    if (g.countries?.length !== 4) errors.push(`${at}/${g.category}: needs exactly 4 countries`);
    g.countries.forEach((c) => {
      if (seen.has(c)) errors.push(`${at}: "${c}" appears twice`);
      seen.add(c);
      if (!countryCodes.has(c)) errors.push(`${at}: "${c}" missing from src/data/countries.ts`);
      if (!existsSync(join(root, 'node_modules/flag-icons/flags/4x3', `${c}.svg`))) errors.push(`${at}: no flag file for "${c}"`);
      if (!cat.members.includes(c)) errors.push(`${at}: "${c}" is not a member of "${g.category}"`);
      // Ambiguity: the tile must not also fit any other group on the same board.
      cats.filter((other) => other !== g.category).forEach((other) => {
        if (categories[other]?.members.includes(c)) errors.push(`${at}: "${c}" also fits "${other}" (ambiguous)`);
      });
    });
  });
});

// ---------- Fact or Fib ----------
const fofDays = JSON.parse(read('src/games/fact-or-fib/facts.json'));
// A fib must be a false claim about the round's own country. If it names another country or that
// country's capital ("The tango was born in Brazil" on an Argentina round), it gives itself away.
const countryNames = Object.fromEntries([...read('src/data/countries.ts').matchAll(/^\s+([a-z]{2}): \{ name: (['"])(.*?)\2/gm)].map((m) => [m[1], m[3]]));
const capitals = {};
// Only the latitude stats (north, south) label countries by their capital; the elevation stats label peaks.
for (const st of Object.values(JSON.parse(read('src/games/rank-the-world/rank.json')).stats)) {
  if (st.computed !== 'lat') continue;
  for (const [c, label] of Object.entries(st.labels ?? {})) capitals[c] = label.split(',')[0].split(' (')[0];
}
const escapeRe = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function otherPlaces(text, own) {
  const ownName = countryNames[own] ?? '';
  const hits = [];
  for (const [c, name] of Object.entries(countryNames)) {
    if (c === own) continue;
    for (const n of [name, capitals[c]].filter(Boolean)) {
      if (n.length < 4 || ownName.includes(n)) continue;
      if (new RegExp(`(?<![A-Za-z])${escapeRe(n)}(?![a-z])`).test(text)) hits.push(n);
    }
  }
  return hits;
}
const fofCountries = new Set();
fofDays.forEach((day, d) => {
  const at = `fact-or-fib day ${d + 1}`;
  if (day.rounds?.length !== 5) errors.push(`${at}: needs exactly 5 rounds`);
  day.rounds.forEach((r, i) => {
    const where = `${at} round ${i + 1} (${r.country})`;
    if (!countryCodes.has(r.country)) errors.push(`${where}: country missing from src/data/countries.ts`);
    if (!existsSync(join(root, 'node_modules/flag-icons/flags/4x3', `${r.country}.svg`))) errors.push(`${where}: no flag file`);
    // A country may return on another day with new facts, but never twice in one day.
    if (day.rounds.slice(0, i).some((o) => o.country === r.country)) errors.push(`${where}: country appears twice in one day`);
    fofCountries.add(r.country);
    if (r.statements?.length !== 3) errors.push(`${where}: needs exactly 3 statements`);
    const fibs = r.statements.filter((s) => s.fib);
    if (fibs.length !== 1) errors.push(`${where}: needs exactly one fib`);
    if (fibs[0] && !fibs[0].truth) errors.push(`${where}: the fib needs a "truth" correction`);
    // Days before 51 (21 Dec 2026) were published before the capital check read the right labels.
    if (fibs[0] && d >= 50) {
      const other = otherPlaces(fibs[0].text, r.country);
      if (other.length) errors.push(`${where}: the fib names another country or capital (${other.join(', ')}), which gives it away; make it a false claim about ${countryNames[r.country]} itself`);
    }
    r.statements.forEach((s) => {
      if (!s.text || !/^https:\/\//.test(s.sourceUrl ?? '')) errors.push(`${where}: every statement needs text and an https sourceUrl`);
      if (`${s.text}${s.truth ?? ''}`.includes('—')) errors.push(`${where}: avoid em dashes in copy`);
    });
  });
});

// ---------- Rank the World ----------
const rank = JSON.parse(read('src/games/rank-the-world/rank.json'));
rank.days.forEach((day, d) => {
  const at = `rank-the-world day ${d + 1}`;
  if (day.rounds?.length !== 4) errors.push(`${at}: needs exactly 4 rounds`);
  day.rounds.forEach((r, i) => {
    const where = `${at} round ${i + 1} (${r.stat})`;
    const stat = rank.stats[r.stat];
    if (!stat) return errors.push(`${where}: unknown stat`);
    if (r.countries?.length !== 5 || new Set(r.countries).size !== 5) errors.push(`${where}: needs 5 different countries`);
    if (!r.fact || !/^https:\/\//.test(r.sourceUrl ?? '')) errors.push(`${where}: needs a fact and an https sourceUrl`);
    if (`${r.fact}`.includes('—')) errors.push(`${where}: avoid em dashes in copy`);
    const vals = r.countries.map((c) => {
      if (!countryCodes.has(c)) errors.push(`${where}: "${c}" missing from src/data/countries.ts`);
      if (!existsSync(join(root, 'node_modules/flag-icons/flags/4x3', `${c}.svg`))) errors.push(`${where}: no flag file for "${c}"`);
      if (stat.computed === 'lat') {
        if (!stat.labels?.[c]) errors.push(`${where}: no capital label for "${c}"`);
        return countryLat[c];
      }
      if (typeof stat.values?.[c] !== 'number') errors.push(`${where}: no value for "${c}"`);
      return stat.values?.[c];
    });
    // Neighbouring values must be clearly different, so there is exactly one right order.
    const sorted = [...vals].sort((a, b) => a - b);
    for (let k = 1; k < sorted.length; k++) {
      const gap = stat.computed === 'lat' ? sorted[k] - sorted[k - 1] : (sorted[k] - sorted[k - 1]) / Math.max(1, Math.abs(sorted[k]));
      const min = stat.computed === 'lat' ? 1 : 0.05;
      if (!(gap >= min)) errors.push(`${where}: values ${sorted[k - 1]} and ${sorted[k]} are too close to rank fairly`);
    }
  });
});

// ---------- Shared: replays and cooldowns ----------
// When a bank ran dry, players were shown old days again (day % size). Those positions are kept in
// the bank as exact copies ("replays": { from, to, of } means positions from..to, 0-based, repeat
// day % of), so the bank records what players really saw. Replays skip the freshness rules below
// but still count as a country's last appearance.
function replayCheck(name, days, replays) {
  if (!replays) return () => false;
  const { from, to, of } = replays;
  for (let p = from; p <= to; p++) {
    if (JSON.stringify(days[p]) !== JSON.stringify(days[p % of])) errors.push(`${name} day ${p + 1}: listed as a replay but is not a copy of day ${(p % of) + 1}`);
  }
  return (p) => p >= from && p <= to;
}
// A country may star again in the same game only after a cooldown (question master policy).
const COOLDOWN = { 'mystery-passport': 30, 'outline-sketch': 30, 'flag-forge': 45 };

// ---------- Mystery Passport ----------
const passport = JSON.parse(read('src/games/mystery-passport/passport.json'));
const worldNames = Object.fromEntries([...read('src/data/world.ts').matchAll(/^  ([a-z]{2}): \{ name: '((?:[^'\\]|\\.)*)'|^  ([a-z]{2}): \{ name: "([^"]*)"/gm)].map((m) => [m[1] ?? m[3], (m[2] ?? m[4]).replace(/\\'/g, "'")]));
const worldCodes = new Set(Object.keys(worldNames));
const CLUE_TYPES = ['nature', 'food', 'phrase', 'currency', 'landmark', 'neighbour'];
const mpLast = {};
const mpReplay = replayCheck('mystery-passport', passport.days, passport.replays);
passport.days.forEach((day, d) => {
  const at = `mystery-passport day ${d + 1}`;
  if (day.countries?.length !== 3) errors.push(`${at}: needs exactly 3 countries`);
  day.countries.forEach((m) => {
    const where = `${at} (${m.country})`;
    if (!worldCodes.has(m.country)) errors.push(`${where}: not in src/data/world.ts`);
    if (!countryCodes.has(m.country)) errors.push(`${where}: missing from src/data/countries.ts (needed for the globe)`);
    if (!existsSync(join(root, 'node_modules/flag-icons/flags/4x3', `${m.country}.svg`))) errors.push(`${where}: no flag file`);
    const prev = mpLast[m.country];
    if (prev && !mpReplay(d)) {
      if (d - prev.d < COOLDOWN['mystery-passport']) errors.push(`${where}: back after only ${d - prev.d} days (cooldown ${COOLDOWN['mystery-passport']})`);
      // A returning country gets fresh clues; only the currency may stay the same.
      for (const c of m.clues ?? []) if (c.type !== 'currency' && prev.texts.includes(c.text)) errors.push(`${where}/${c.type}: same clue as its last appearance; write a fresh one`);
    }
    if (day.countries.filter((o) => o.country === m.country).length > 1) errors.push(`${where}: country appears twice in one day`);
    mpLast[m.country] = { d, texts: (m.clues ?? []).map((c) => c.text) };
    if (!m.continent) errors.push(`${where}: needs a continent for the hint`);
    const types = (m.clues ?? []).map((c) => c.type).sort().join();
    if (types !== [...CLUE_TYPES].sort().join()) errors.push(`${where}: needs exactly one clue of each type`);
    (m.clues ?? []).forEach((c) => {
      if (!c.text || !/^https:\/\//.test(c.sourceUrl ?? '')) errors.push(`${where}/${c.type}: needs text and an https sourceUrl`);
      if (c.text?.includes('—')) errors.push(`${where}/${c.type}: avoid em dashes in copy`);
      // The clue must never name the answer.
      const name = (worldNames[m.country] ?? '').toLowerCase();
      if (name && c.text.toLowerCase().includes(name)) errors.push(`${where}/${c.type}: clue names the country`);
    });
  });
});

// ---------- Outline Sketch ----------
const outline = JSON.parse(read('src/games/outline-sketch/outline.json'));
const atlasIds = new Set(JSON.parse(read('node_modules/world-atlas/countries-50m.json')).objects.countries.geometries.map((g) => g.id));
const DISPUTED_SHAPES = ['in', 'cn', 'pk', 'ma', 'ua', 'il', 'cy', 'rs', 'ge', 'md', 'az', 'am', 'so', 'sd', 'ss', 'kr', 'kp', 'jp'];
const osLast = {};
const osReplay = replayCheck('outline-sketch', outline.days, outline.replays);
outline.days.forEach((codes, d) => {
  const at = `outline-sketch day ${d + 1}`;
  if (codes.length !== 3) errors.push(`${at}: needs exactly 3 countries`);
  codes.forEach((c) => {
    if (!atlasIds.has(outline.numeric[c])) errors.push(`${at}: no map shape for "${c}" (numeric ${outline.numeric[c]})`);
    if (!worldCodes.has(c)) errors.push(`${at}: "${c}" not in src/data/world.ts`);
    if (!countryCodes.has(c)) errors.push(`${at}: "${c}" missing from src/data/countries.ts (needed for the hint and globe)`);
    if (DISPUTED_SHAPES.includes(c)) errors.push(`${at}: "${c}" has a disputed or sensitive border; leave it out`);
    // Fiji straddles the 180th meridian (the shape breaks) and Malta is a featureless blob at map scale.
    if (['fj', 'mt'].includes(c)) errors.push(`${at}: "${c}" does not draw as a recognisable outline; leave it out`);
    if (!osReplay(d) && osLast[c] !== undefined && d - osLast[c] < COOLDOWN['outline-sketch']) errors.push(`${at}: "${c}" back after only ${d - osLast[c]} days (cooldown ${COOLDOWN['outline-sketch']})`);
    if (codes.filter((x) => x === c).length > 1) errors.push(`${at}: "${c}" appears twice in one day`);
    osLast[c] = d;
  });
});

// ---------- Flag Forge ----------
const ff = JSON.parse(read('src/games/flag-forge/flags.json'));
const SLOTS = { plain: 1, h2: 2, h3: 3, v2: 2, v3: 3, nordic: 2, h121: 3, v121: 3, bands5: 4, stripe: 2, sideBar: 2, barH2: 3, barH3: 4, canton: 2, cantonStripes: 3, unionCanton: 1, quarters: 4, frame: 2, cross: 3, nordic2: 3, saltire: 3, tri2: 3, tri3: 4, arrow: 3, serrated: 2, diagUp: 4, diagDown: 4, splitUp: 2, splitDown: 2, union: 3, diamond: 2, h4: 4, h4bar: 5, h6: 3, tri4: 5, tri5: 3, tri7: 5, longtri: 3, triplecross: 4, lowbars: 4, twobands: 3, rays: 3, fan: 5, pall: 5, yfork: 4, vee: 4, peak: 4, framedSaltire: 3, waves: 3, pennants: 2, panels: 4 };
const FF_COLOURS = ['red', 'white', 'blue', 'lightblue', 'green', 'yellow', 'black', 'orange', 'maroon'];
const COLOURED = ['star', 'stars', 'crescent', 'sun', 'disc', 'cross', 'bird', 'tree', 'writing', 'wheel'];
const ffLast = {};
const ffReplay = replayCheck('flag-forge', ff.days, ff.replays);
ff.days.forEach((codes, d) => {
  const at = `flag-forge day ${d + 1}`;
  if (codes.length !== 3) errors.push(`${at}: needs exactly 3 flags`);
  codes.forEach((c) => {
    const spec = ff.flags[c];
    if (!spec) return errors.push(`${at}: no spec for "${c}"`);
    if (!worldCodes.has(c)) errors.push(`${at}: "${c}" not in src/data/world.ts`);
    if (!existsSync(join(root, 'node_modules/flag-icons/flags/4x3', `${c}.svg`))) errors.push(`${at}: no flag file for "${c}"`);
    if (!ff.sources?.[c]) errors.push(`${at}: "${c}" needs a source article`);
    if (!ffReplay(d) && ffLast[c] !== undefined && d - ffLast[c] < COOLDOWN['flag-forge']) errors.push(`${at}: "${c}" back after only ${d - ffLast[c]} days (cooldown ${COOLDOWN['flag-forge']})`);
    if (codes.filter((x) => x === c).length > 1) errors.push(`${at}: "${c}" appears twice in one day`);
    ffLast[c] = d;
    if (spec.colors?.length !== SLOTS[spec.layout]) errors.push(`${at}: "${c}" layout ${spec.layout} needs ${SLOTS[spec.layout]} colours`);
    if (!spec.colors.every((x) => FF_COLOURS.includes(x))) errors.push(`${at}: "${c}" uses an unknown colour`);
    if (COLOURED.includes(spec.symbol) !== !!spec.symbolColor) errors.push(`${at}: "${c}" symbol colour missing or not needed`);
  });
});

// Two flags that the builder draws identically, or two coat-of-arms flags, make a dull day.
ff.days.forEach((codes, d) => {
  if (ffReplay(d)) return;
  const specs = codes.map((c) => JSON.stringify(ff.flags[c]));
  if (new Set(specs).size < specs.length) errors.push(`flag-forge day ${d + 1}: two flags are built the same way`);
  if (codes.filter((c) => ff.flags[c]?.symbol === 'emblem').length > 1) errors.push(`flag-forge day ${d + 1}: more than one coat-of-arms flag`);
});

// ---------- Across games ----------
// The same country shouldn't be the answer in Mystery Passport and Outline Drop on the same day.
// Checked from the end of the replays on (earlier days are already played and can't change).
for (let d = Math.max(passport.replays?.to ?? -1, outline.replays?.to ?? -1) + 1; d < Math.min(passport.days.length, outline.days.length); d++) {
  if (mpReplay(d) || osReplay(d)) continue;
  for (const c of outline.days[d]) if (passport.days[d].countries.some((m) => m.country === c)) errors.push(`day ${d + 1}: "${c}" is the answer in both Mystery Passport and Outline Drop`);
}

/* ---------- Countrygories ---------- */
const cg = JSON.parse(read('src/games/countrygories/topics.json'));
const tiered = new Set();
for (const [t, codes] of Object.entries(cg.tiers)) {
  if (!['1', '2', '4'].includes(t)) errors.push(`countrygories tiers: "${t}" should be 1, 2 or 4 (anything unlisted scores 3)`);
  for (const c of codes) {
    if (!worldCodes.has(c)) errors.push(`countrygories tier ${t}: "${c}" not in src/data/world.ts`);
    if (tiered.has(c)) errors.push(`countrygories tiers: "${c}" is in more than one tier`);
    tiered.add(c);
  }
}
const cgIds = new Set();
for (const topic of cg.topics) {
  const at = `countrygories ${topic.id}`;
  if (cgIds.has(topic.id)) errors.push(`${at}: id used twice`);
  cgIds.add(topic.id);
  if (!topic.title || !/^https:\/\//.test(topic.sourceUrl ?? '')) errors.push(`${at}: needs a title and an https sourceUrl`);
  if (`${topic.title} ${topic.note ?? ''}`.includes('—')) errors.push(`${at}: avoid em dashes in copy`);
  if ((topic.answers?.length ?? 0) < 6) errors.push(`${at}: needs at least 6 answers`);
  // "from": N keeps a new topic out of days before N, so adding it never changes generated days.
  if (topic.from !== undefined && !(Number.isInteger(topic.from) && topic.from >= 0)) errors.push(`${at}: "from" should be a day number`);
  if (new Set(topic.answers).size !== topic.answers.length) errors.push(`${at}: an answer appears twice`);
  for (const c of topic.answers) if (!worldCodes.has(c)) errors.push(`${at}: "${c}" not in src/data/world.ts`);
}
if (cg.topics.length < 12) errors.push('countrygories: keep at least 12 topics so days can vary');
for (const topic of cg.topics) {
  const at = `countrygories ${topic.id}`;
  if (![1, 2, 3].includes(topic.level)) errors.push(`${at}: "level" should be 1 (easy), 2 (medium) or 3 (hard)`);
  if (topic.dry !== undefined && topic.dry !== true) errors.push(`${at}: "dry" is true or left out`);
  if (topic.retired !== undefined && topic.retired !== true) errors.push(`${at}: "retired" is true or left out`);
}
// Days 0 to 44 are frozen: published.json must keep every topic id it names.
const cgPublished = JSON.parse(read('src/games/countrygories/published.json'));
for (const [d, day] of cgPublished.entries()) for (const t of day.topics) if (!cgIds.has(t.id)) errors.push(`countrygories published day ${d}: topic "${t.id}" is missing from topics.json (retire it instead)`);

/* ---------- Themes: spacing on future days (content/themes.json) ---------- */
const themeCheck = checkThemes(root, buildBanks(root));
errors.push(...themeCheck.errors);
for (const w of themeCheck.warnings) console.warn(`! ${w}`);

if (process.argv.includes('--check-urls')) {
  const urls = [...new Set([
    ...puzzles.flatMap((p) => p.groups.map((g) => g.sourceUrl)),
    ...fofDays.flatMap((d) => d.rounds.flatMap((r) => r.statements.map((s) => s.sourceUrl))),
    ...rank.days.flatMap((d) => d.rounds.map((r) => r.sourceUrl)),
    ...Object.values(rank.stats).map((s) => s.sourceUrl),
    ...passport.days.flatMap((d) => d.countries.flatMap((m) => m.clues.map((c) => c.sourceUrl))),
    ...Object.values(ff.sources).map((t) => `https://en.wikipedia.org/wiki/${t}`),
  ])];
  for (const url of urls) {
    try {
      const res = await fetch(url, { method: 'HEAD', redirect: 'follow', headers: { 'User-Agent': 'trotle-source-check' } });
      console.log(`${res.ok ? 'ok ' : 'BAD'} ${res.status} ${url}`);
      if (!res.ok) errors.push(`source link failed (${res.status}): ${url}`);
    } catch (e) {
      errors.push(`source link error: ${url} (${e.message})`);
    }
  }
}

if (errors.length) {
  console.error(`✗ ${errors.length} problem(s):\n  ` + errors.join('\n  '));
  process.exit(1);
}
console.log(`✓ Valid: ${puzzles.length} Globe Links puzzles, ${fofDays.length} Fact or Fib days, ${rank.days.length} Rank the World days, ${passport.days.length} Mystery Passport days, ${outline.days.length} Outline Drop days, ${ff.days.length} Flag Forge days, ${cg.topics.length} Countrygories topics; theme spacing checked for ${themeCheck.on.join(', ')}`);
