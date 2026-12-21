// Turns each game's content bank into one small JSON document per day.
// The site never ships the whole bank: a game page fetches only /data/<game>/<n>.json for today,
// so the bank can grow to thousands of puzzles without making any page heavier.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

const json = (root, p) => JSON.parse(readFileSync(join(root, p), 'utf8'));

export function buildBanks(root) {
  const cats = json(root, 'src/games/globe-links/categories.json');
  const rank = json(root, 'src/games/rank-the-world/rank.json');
  const passport = json(root, 'src/games/mystery-passport/passport.json');

  return {
    'globe-links': json(root, 'src/games/globe-links/puzzles.json').map((p) => ({
      groups: p.groups.map((g) => ({ ...g, label: cats[g.category].label })),
    })),

    'fact-or-fib': json(root, 'src/games/fact-or-fib/facts.json'),

    // Each day carries only the stat values its own rounds need.
    'rank-the-world': rank.days.map((day) => {
      const stats = {};
      for (const r of day.rounds) {
        const s = rank.stats[r.stat];
        const pick = (obj) => (obj ? Object.fromEntries(r.countries.filter((c) => c in obj).map((c) => [c, obj[c]])) : undefined);
        const prev = stats[r.stat];
        stats[r.stat] = {
          ...s,
          values: s.values ? { ...prev?.values, ...pick(s.values) } : undefined,
          labels: s.labels ? { ...prev?.labels, ...pick(s.labels) } : undefined,
        };
      }
      return { rounds: day.rounds, stats };
    }),

    'mystery-passport': passport.days.map((day) => ({ costs: passport.costs, countries: day.countries })),

    'outline-sketch': buildOutlineDays(root),

    'flag-forge': (() => {
      const ff = json(root, 'src/games/flag-forge/flags.json');
      const worldTs = readFileSync(join(root, 'src/data/world.ts'), 'utf8');
      const names = Object.fromEntries([...worldTs.matchAll(/^  ([a-z]{2}): \{ name: (['"])(.*?)\2/gm)].map((m) => [m[1], m[3]]));
      return ff.days.map((codes) => ({
        flags: codes.map((code) => ({ code, name: names[code], spec: ff.flags[code], sourceUrl: `https://en.wikipedia.org/wiki/${ff.sources[code]}` })),
      }));
    })(),

    'country-craft': buildCraftDays(root),

    'countrygories': buildTopicDays(root),
  };
}

/* ---------- Shared: a seeded shuffle so the build gives the same days every time ---------- */
function prng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffled(items, rand) {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/* ---------- Country Craft: 8 countries and 8 categories a day ---------- */
// Every category in the pool, in the order a board lists them. Each day uses 8 of them.
export const CRAFT_CATS = ['size', 'people', 'economy', 'military', 'happiness', 'green', 'tourism', 'health', 'nature', 'air', 'coast'];
// Days 0 to 42 (to 13 Dec 2026) were published with the first eight categories and a smaller pool of
// countries. They are kept exactly as players saw them in published.json; new rules start on day 43.
export const CRAFT_PUBLISHED = 43;
export const CRAFT_DAYS = 120;
// Every country on a board gets at least one category there worth this many points (or, for the
// few countries that reach it nowhere, its own best category), so each one has something it's good at.
export const CRAFT_STRONG = 70;
// A country doesn't come back for at least this many days.
const CRAFT_COOLDOWN = 14;

/**
 * World rank of every country in one category: rank 1 is the best value (the lowest when the
 * category is marked "lower"), tied countries share a rank, and in a category marked "zeroRanksLast"
 * (coastline) every country with none at all is last.
 */
export function craftRanks(cat) {
  const vals = Object.values(cat.values);
  const better = (x, v) => (cat.lower ? x < v : x > v);
  return Object.fromEntries(
    Object.entries(cat.values).map(([c, v]) => [c, cat.zeroRanksLast && v === 0 ? vals.length : 1 + vals.filter((x) => better(x, v)).length]),
  );
}
/** 100 points for first place in the world, 0 for last (the same sum the game page does). */
export const craftPoints = (rank, n) => Math.round((100 * (n - rank)) / (n - 1));

/** The highest total from giving each country one category: tries every assignment (8! = 40,320). */
export function bestCraft(countries, catIds, pts) {
  let best = -1;
  let bestPlan = null;
  const used = new Array(catIds.length).fill(false);
  const plan = [];
  const walk = (i, total) => {
    if (i === countries.length) {
      if (total > best) {
        best = total;
        bestPlan = plan.slice();
      }
      return;
    }
    for (let k = 0; k < catIds.length; k++) {
      if (used[k]) continue;
      used[k] = true;
      plan[i] = k;
      walk(i + 1, total + pts(catIds[k], countries[i]));
      used[k] = false;
    }
  };
  walk(0, 0);
  return { best, bestPlan: Object.fromEntries(bestPlan.map((k, i) => [catIds[k], countries[i]])) };
}

/** Every way to choose k items from a list, in order. */
function combinations(items, k) {
  if (k === 0) return [[]];
  if (items.length < k) return [];
  const [first, ...rest] = items;
  return [...combinations(rest, k - 1).map((c) => [first, ...c]), ...combinations(rest, k)];
}

let craftCache = null;
export function buildCraftDays(root) {
  if (craftCache) return craftCache;
  const published = json(root, 'src/games/country-craft/published.json');
  if (published.length !== CRAFT_PUBLISHED) throw new Error(`country-craft: published.json has ${published.length} days, expected ${CRAFT_PUBLISHED}`);
  const { categories } = json(root, 'src/games/country-craft/stats.json');
  const ranks = Object.fromEntries(CRAFT_CATS.map((id) => [id, craftRanks(categories[id])]));
  const n = Object.fromEntries(CRAFT_CATS.map((id) => [id, Object.keys(categories[id].values).length]));
  const has = (c, id) => c in categories[id].values;
  const points = (id, c) => craftPoints(ranks[id][c], n[id]);

  // Any country with figures in at least 8 categories can play.
  const pool = Object.keys(categories.size.values)
    .filter((c) => CRAFT_CATS.filter((id) => has(c, id)).length >= 8)
    .sort();
  // The categories each country is strong in.
  const strong = {};
  for (const c of pool) {
    const own = CRAFT_CATS.filter((id) => has(c, id));
    const bar = Math.min(CRAFT_STRONG, Math.max(...own.map((id) => points(id, c))));
    strong[c] = own.filter((id) => points(id, c) >= bar);
  }
  const boards = combinations(CRAFT_CATS, 8);
  // A country suits a board if it has a figure in all 8 categories and is strong in at least one.
  const suits = (board, c) => board.every((id) => has(c, id)) && board.some((id) => strong[c].includes(id));

  const days = published.slice();
  const lastSeen = {};
  days.forEach((day, d) => day.countries.forEach((c) => (lastSeen[c] = d)));
  // Countries take turns: the pool in a fresh order each cycle. One still cooling down, or one that
  // doesn't suit the day's board, keeps its place in the queue for a later day.
  const rand = prng(20261214);
  const queue = [];
  for (let d = CRAFT_PUBLISHED; d < CRAFT_DAYS; d++) {
    while (queue.length < pool.length * 2) queue.push(...shuffled(pool, rand));
    const ready = [];
    queue.forEach((c, i) => {
      if (d - (lastSeen[c] ?? -Infinity) > CRAFT_COOLDOWN) ready.push([c, i]);
    });
    // How often each category was on the board over the last week (yesterday counts double).
    const recent = Object.fromEntries(CRAFT_CATS.map((id) => [id, 0]));
    for (let back = 1; back <= 7; back++) for (const { id } of days[d - back].cats) recent[id] += back === 1 ? 2 : 1;
    // Each board takes the first 8 ready countries that suit it. The day's board is the one whose
    // categories were seen least lately (so the mix keeps changing, and never repeats yesterday's)
    // without reaching far down the queue (so no country waits long). Ties go to a seeded draw.
    const yesterday = days[d - 1].cats.map((c) => c.id).join();
    let pick = null;
    for (const board of boards) {
      if (board.join() === yesterday) continue;
      const taken = [];
      for (const [c, i] of ready) {
        if (taken.length === 8) break;
        if (!taken.some((t) => t[0] === c) && suits(board, c)) taken.push([c, i]);
      }
      if (taken.length < 8) continue;
      const reach = taken.reduce((sum, [, i]) => sum + i, 0) / 8; // average place in the queue
      const score = board.reduce((sum, id) => sum + recent[id], 0) + 0.3 * reach + rand();
      if (!pick || score < pick.score) pick = { board, taken, score };
    }
    if (!pick) throw new Error(`country-craft day ${d}: no board suits 8 countries`);
    const { board } = pick;
    const countries = pick.taken.map(([c]) => c);
    for (const [, i] of pick.taken.slice().sort((a, b) => b[1] - a[1])) queue.splice(i, 1);
    for (const c of countries) lastSeen[c] = d;

    const { best, bestPlan } = bestCraft(countries, board, points);
    days.push({
      countries,
      cats: board.map((id) => {
        const c = categories[id];
        return { id, title: c.title, blurb: c.blurb, unit: c.unit, ...(c.lower ? { lower: true } : {}), years: c.years, sourceUrl: c.sourceUrl, n: n[id] };
      }),
      stats: Object.fromEntries(countries.map((c) => [c, Object.fromEntries(board.map((id) => [id, [categories[id].values[c], ranks[id][c]]]))])),
      best,
      bestPlan,
    });
  }
  craftCache = days;
  return days;
}

/* ---------- Countrygories: three topics a day, spaced by theme ---------- */
// Days 0 to 44 (to 15 Dec 2026) were drawn at random from the first 31 topics. Days 0 to 51 (to 22 Dec)
// are kept exactly as players saw them in published.json (TOPIC_PUBLISHED). From day 45 on, days are generated in order with the spacing
// rules in content/themes.json (scripts/themes.mjs checks the same rules in npm run validate):
// three different themes, no theme shared with yesterday, at most 3 of a theme in 7 days, no topic
// back within 21 days (dry ones 42), at most one dry topic, sport once a fortnight, idea families 5 days apart,
// no two topics with mostly the same answers, and a weekday difficulty rhythm.
// The most rested topics go first, so every topic comes round about once a month.
export const TOPIC_PUBLISHED = 52;
const TOPIC_SCHEDULE_START = 45; // first day of the spaced schedule (dry topics rest longer from here)
const TOPIC_DAYS = 112;
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']; // day 0, 1 Nov 2026, was a Sunday
let topicCache = null;
function buildTopicDays(root) {
  if (topicCache) return topicCache;
  const { tiers, topics } = json(root, 'src/games/countrygories/topics.json');
  const themes = json(root, 'content/themes.json');
  const r = { ...themes.rules, ...themes.games.countrygories };
  const published = json(root, 'src/games/countrygories/published.json');
  if (published.length !== TOPIC_PUBLISHED) throw new Error(`countrygories: published.json has ${published.length} days, expected ${TOPIC_PUBLISHED}`);
  const tierOf = {};
  for (const [t, codes] of Object.entries(tiers)) for (const c of codes) tierOf[c] = Number(t);
  const byId = Object.fromEntries(topics.map((t) => [t.id, t]));
  const overlap = (a, b) => a.answers.filter((c) => b.answers.includes(c)).length / Math.min(a.answers.length, b.answers.length);
  const rand = prng(1612026);

  const history = published.map((day) => day.topics.map((t) => byId[t.id]));
  const active = topics.filter((t) => !t.retired);
  // A small fixed shake per topic and day, so the rotation does not repeat the same trios each month.
  const seed = Math.floor(rand() * 1e9);
  const jitter = (id, d) => prng(seed ^ (d * 7919) ^ [...id].reduce((h, c) => Math.imul(h, 31) + c.charCodeAt(0), 7))() * 6;

  // Every trio allowed on day d after the days already in history, best first. level 0 keeps every
  // rule; higher levels drop the softer ones (weekday rhythm, then idea gap, then back-to-back).
  const trios = (d, level, limit) => {
    const recent = (n) => history.slice(Math.max(0, d - n + 1), d).flat();
    const lastUsed = {};
    history.forEach((day, i) => day.forEach((t) => { lastUsed[t.id] = i; }));
    const week = recent(7);
    const yesterday = new Set(history[d - 1].map((t) => t.theme));
    const sportRecently = recent(r.sportWindowDays).some((t) => t.theme === 'sport');
    const ideasRecently = new Set(recent(r.ideaGapDays).map((t) => t.idea).filter(Boolean));
    const rule = r.difficulty[WEEKDAYS[d % 7]] ?? {};
    // Dry topics rest longer once they are in the new schedule (a use on a frozen day counts as 21).
    // A topic's score is how overdue it is; a new topic counts as a little overdue.
    const cooldown = (t) => (t.dry && lastUsed[t.id] >= TOPIC_SCHEDULE_START ? r.dryCooldownDays : r.unitCooldownDays);
    const rest = (t) => (lastUsed[t.id] === undefined ? cooldown(t) + 8 : d - lastUsed[t.id]) - cooldown(t) + jitter(t.id, d);
    const pool = active
      .filter((t) => (t.from ?? 0) <= d)
      .filter((t) => lastUsed[t.id] === undefined || d - lastUsed[t.id] >= cooldown(t))
      .filter((t) => week.filter((u) => u.theme === t.theme).length + 1 <= r.maxPerWeek)
      .filter((t) => t.theme !== 'sport' || !sportRecently)
      .filter((t) => level >= 3 || !yesterday.has(t.theme))
      .filter((t) => level >= 2 || !t.idea || !ideasRecently.has(t.idea))
      .sort((a, b) => rest(b) - rest(a));
    const ok = (trio) => {
      if (new Set(trio.map((t) => t.theme)).size < 3) return false;
      if (trio.filter((t) => t.dry).length > r.maxDryPerDay) return false;
      if (trio.filter((t) => t.theme === 'sport').length > 1) return false;
      const ideas = trio.map((t) => t.idea).filter(Boolean);
      if (new Set(ideas).size < ideas.length) return false;
      for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) if (overlap(trio[i], trio[j]) >= r.maxOverlap) return false;
      if (level >= 1) return true;
      const hard = trio.filter((t) => t.level === 3).length;
      const easy = trio.filter((t) => t.level === 1).length;
      return !(rule.maxHard !== undefined && hard > rule.maxHard) && !(rule.minHard !== undefined && hard < rule.minHard) && !(rule.minEasy !== undefined && easy < rule.minEasy);
    };
    const out = [];
    for (let i = 0; i < pool.length; i++) for (let j = i + 1; j < pool.length; j++) for (let k = j + 1; k < pool.length; k++) {
      const trio = [pool[i], pool[j], pool[k]];
      if (ok(trio)) { out.push(trio); if (out.length >= limit) return out; }
    }
    return out;
  };

  // Fill the days in order with every rule kept, stepping back a day when one cannot be filled.
  const tries = [];
  let budget = 200000;
  let d = TOPIC_PUBLISHED;
  while (d < TOPIC_DAYS && budget-- > 0) {
    history.length = d;
    tries[d] ??= { options: trios(d, 0, 30), next: 0 };
    const t = tries[d];
    if (t.next < t.options.length) { history.push(t.options[t.next++]); d++; continue; }
    tries[d] = undefined;
    d--;
    if (d < TOPIC_PUBLISHED) break;
  }
  // If the rules cannot all be kept, fill the rest one softer rule at a time (validate reports it).
  for (d = history.length; d < TOPIC_DAYS; d++) {
    const pick = [0, 1, 2, 3].map((level) => trios(d, level, 1)[0]).find(Boolean);
    if (!pick) throw new Error(`countrygories: cannot fill day ${d} with the spacing rules; add topics`);
    history.push(pick);
  }
  const days = published.slice();
  for (const picks of history.slice(TOPIC_PUBLISHED)) {
    days.push({
      topics: picks.map((t) => ({
        id: t.id,
        title: t.title,
        note: t.note,
        sourceUrl: t.sourceUrl,
        answers: Object.fromEntries(t.answers.map((c) => [c, tierOf[c] ?? 3])),
      })),
    });
  }
  topicCache = days;
  return days;
}

/* ---------- Outline Sketch: cut each day's map out of Natural Earth 1:50m ---------- */
let outlineCache = null;
function buildOutlineDays(root) {
  if (outlineCache) return outlineCache;
  const { feature } = require('topojson-client');
  const topo = json(root, 'node_modules/world-atlas/countries-50m.json');
  const all = feature(topo, topo.objects.countries).features;
  const cfg = json(root, 'src/games/outline-sketch/outline.json');
  const worldTs = readFileSync(join(root, 'src/data/world.ts'), 'utf8');
  const names = Object.fromEntries([...worldTs.matchAll(/^  ([a-z]{2}): \{ name: (['"])(.*?)\2/gm)].map((m) => [m[1], m[3]]));
  const countriesTs = readFileSync(join(root, 'src/data/countries.ts'), 'utf8');
  const capitals = Object.fromEntries([...countriesTs.matchAll(/^  ([a-z]{2}): \{ name: .*?lat: (-?[\d.]+), lon: (-?[\d.]+)/gm)].map((m) => [m[1], [Number(m[3]), Number(m[2])]]));
  // Only label land with an unambiguous, recognised country name (keeps maps neutral).
  const known = new Set(Object.values(names));
  const fix = { 'United States of America': 'United States', Turkey: 'Türkiye', 'Dem. Rep. Congo': 'DR Congo', 'Central African Rep.': 'Central African Republic', 'Eq. Guinea': 'Equatorial Guinea', 'S. Sudan': 'South Sudan', 'Bosnia and Herz.': 'Bosnia and Herzegovina', "Côte d'Ivoire": "Côte d'Ivoire", Macedonia: 'North Macedonia', 'Czech Rep.': 'Czechia', 'Dominican Rep.': 'Dominican Republic', eSwatini: 'Eswatini', Gambia: 'The Gambia' };

  const polys = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []);
  const ringArea = (r) => Math.abs(r.reduce((a, p, i) => { const q = r[(i + 1) % r.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
  const ringCentre = (r) => [r.reduce((a, p) => a + p[0], 0) / r.length, r.reduce((a, p) => a + p[1], 0) / r.length];
  const r3 = (n) => Math.round(n * 1000) / 1000;
  const r2 = (n) => Math.round(n * 100) / 100;

  function simplify(ring, tol, round = r3) {
    const out = [ring[0]];
    for (let i = 1; i < ring.length - 1; i++) {
      const last = out[out.length - 1];
      if (Math.hypot(ring[i][0] - last[0], ring[i][1] - last[1]) >= tol) out.push(ring[i]);
    }
    out.push(ring[ring.length - 1]);
    return out.length >= 4 ? out.map(([x, y]) => [round(x), round(y)]) : null;
  }

  // Sutherland–Hodgman clip of a ring to a lon/lat rectangle.
  function clip(ring, [x0, y0, x1, y1]) {
    const edges = [
      [(p) => p[0] >= x0, (a, b) => [x0, a[1] + ((b[1] - a[1]) * (x0 - a[0])) / (b[0] - a[0])]],
      [(p) => p[0] <= x1, (a, b) => [x1, a[1] + ((b[1] - a[1]) * (x1 - a[0])) / (b[0] - a[0])]],
      [(p) => p[1] >= y0, (a, b) => [a[0] + ((b[0] - a[0]) * (y0 - a[1])) / (b[1] - a[1]), y0]],
      [(p) => p[1] <= y1, (a, b) => [a[0] + ((b[0] - a[0]) * (y1 - a[1])) / (b[1] - a[1]), y1]],
    ];
    let pts = ring.slice(0, -1);
    for (const [inside, cut] of edges) {
      const next = [];
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        if (inside(a)) {
          next.push(a);
          if (!inside(b)) next.push(cut(a, b));
        } else if (inside(b)) next.push(cut(a, b));
      }
      pts = next;
      if (!pts.length) return null;
    }
    return pts.length >= 3 ? [...pts, pts[0]] : null;
  }

  // Main-body outline of one country, simplified. `detail` scales the simplification tolerance.
  const shapeOf = (code, detail = 1) => {
      const f = all.find((x) => x.id === cfg.numeric[code]);
      if (!f) throw new Error(`outline-sketch: no shape for ${code}`);
      // Keep the main body: the largest polygon plus nearby ones of meaningful size (drops far-off territories).
      const ps = polys(f.geometry).map((p) => ({ p, area: ringArea(p[0]), c: ringCentre(p[0]) })).sort((a, b) => b.area - a.area);
      const main = ps.filter((x) => x === ps[0] || (x.area >= ps[0].area * 0.004 && Math.hypot(x.c[0] - ps[0].c[0], x.c[1] - ps[0].c[1]) < 12));
      const xs = main.flatMap((x) => x.p[0].map((q) => q[0]));
      const ys = main.flatMap((x) => x.p[0].map((q) => q[1]));
      const [w, e, s, n] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const span = Math.max(e - w, n - s);
      const pad = span * 0.45;
      const view = [w - pad, s - pad * 0.8, e + pad, n + pad * 0.8];
      // Clip a little beyond the view so wide screens still see land at the edges.
      const clipBox = [view[0] - span * 0.6, Math.max(-85, view[1] - span * 0.35), view[2] + span * 0.6, Math.min(85, view[3] + span * 0.35)];
      const tol = span * 0.007;
      const minArea = (tol * 3) ** 2;
      return {
        type: 'MultiPolygon',
        coordinates: main.map((x) => x.p.map((r) => simplify(r, tol * 0.5 * detail)).filter(Boolean)).filter((p) => p.length),
      };
  };

  // Decoy outlines come from the same pool of countries, picked by a fixed seed so every
  // player sees the same four choices on a given day.
  const pool = Object.keys(cfg.numeric);
  const rand = (seed) => () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  outlineCache = cfg.days.map((codes, d) => ({
    countries: codes.map((code, k) => {
      const next = rand(d * 97 + k * 13 + 7);
      const decoys = [];
      while (decoys.length < 3) {
        const c = pool[Math.floor(next() * pool.length)];
        if (!codes.includes(c) && !decoys.includes(c)) decoys.push(c);
      }
      // Fisher-Yates: a sort() with a random comparator left the answer in slot A far too often.
      const options = [code, ...decoys];
      for (let i = options.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [options[i], options[j]] = [options[j], options[i]];
      }
      return {
        code,
        name: names[code],
        target: shapeOf(code),
        // The answer's choice is drawn at the same (coarser) detail as the decoys, so it can't be
        // picked out as the one finely drawn outline.
        options: options.map((c) => ({ code: c, shape: shapeOf(c, 2.5) })),
      };
    }),
  }));
  return outlineCache;
}

export const bankSizes = (banks) => Object.fromEntries(Object.entries(banks).map(([k, v]) => [k, v.length]));
