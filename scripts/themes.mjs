// Theme spacing checker (run inside npm run validate). Rules and numbers live in content/themes.json.
// Each game has an adapter that turns its days into units ({ id, theme, ...extra }) in day order.
// Only switched-on games are checked, and only days from checkFrom on; earlier days still count
// as history for cooldowns and 7-day windows.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const json = (root, p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']; // day 0 (1 Nov 2026) was a Sunday

export function loadThemes(root) {
  return json(root, 'content/themes.json');
}

/* ---------- Adapters: a game's days as lists of themed units ---------- */
const adapters = {
  countrygories(root, banks) {
    const byId = Object.fromEntries(json(root, 'src/games/countrygories/topics.json').topics.map((t) => [t.id, t]));
    return banks.countrygories.map((day) => day.topics.map((t) => {
      const src = byId[t.id] ?? {};
      return { id: t.id, theme: src.theme, level: src.level, dry: !!src.dry, idea: src.idea, answers: Object.keys(t.answers) };
    }));
  },
  'globe-links'(root) {
    const cats = json(root, 'src/games/globe-links/categories.json');
    return json(root, 'src/games/globe-links/puzzles.json').map((p) => p.groups.map((g) => ({ id: g.category, theme: cats[g.category]?.theme })));
  },
  'rank-the-world'(root) {
    const rank = json(root, 'src/games/rank-the-world/rank.json');
    return rank.days.map((d) => d.rounds.map((r) => ({ id: r.stat, theme: rank.stats[r.stat]?.theme })));
  },
  'country-craft'(root, banks) {
    return banks['country-craft'].map((d) => d.cats.map((c) => ({ id: c.id, theme: c.theme })));
  },
  'fact-or-fib'(root) {
    return json(root, 'src/games/fact-or-fib/facts.json').map((d) => d.rounds.flatMap((r) => r.statements.map((s) => ({ id: s.text, theme: s.theme }))));
  },
  'mystery-passport'(root) {
    return json(root, 'src/games/mystery-passport/passport.json').days.map((d) => d.countries.flatMap((c) => c.clues.map((k) => ({ id: k.text, theme: k.theme }))));
  },
};

// The theme(s) with the most units on a day; ties all lead.
function leaders(units) {
  const n = {};
  for (const u of units) if (u.theme) n[u.theme] = (n[u.theme] ?? 0) + 1;
  const top = Math.max(0, ...Object.values(n));
  return Object.keys(n).filter((t) => n[t] === top);
}

export function checkThemes(root, banks) {
  const cfg = loadThemes(root);
  const errors = [];
  const warnings = [];
  const known = new Set(Object.keys(cfg.themes));
  const from = cfg.checkFrom;
  const leadsByDay = {}; // day -> theme -> [games]

  for (const [game, gameCfg] of Object.entries(cfg.games)) {
    if (!gameCfg.on) continue;
    if (!adapters[game]) { errors.push(`themes: no adapter for "${game}"`); continue; }
    const r = { ...cfg.rules, ...gameCfg };
    const days = adapters[game](root, banks);
    const at = (d) => `themes ${game} day ${d}`;

    // Every unit needs a known theme: history days too, so cooldowns and windows can be counted.
    days.forEach((units, d) => units.forEach((u) => {
      if (!known.has(u.theme)) errors.push(`${at(d)}: unit "${u.id}" has ${u.theme ? `unknown theme "${u.theme}"` : 'no theme'}`);
    }));

    const lastSeen = {};
    days.forEach((units, d) => {
      const check = d >= from;
      const themes = units.map((u) => u.theme);
      if (check) {
        // Within one day: no theme more than maxPerDay times.
        const n = {};
        for (const t of themes) n[t] = (n[t] ?? 0) + 1;
        for (const [t, c] of Object.entries(n)) if (c > r.maxPerDay) errors.push(`${at(d)}: theme "${t}" appears ${c} times (max ${r.maxPerDay})`);
        // Back-to-back days.
        if (d > 0) {
          const y = new Set(days[d - 1].map((u) => u.theme));
          const shared = [...new Set(themes)].filter((t) => y.has(t));
          if (shared.length > r.maxSharedWithYesterday) errors.push(`${at(d)}: shares ${shared.join(', ')} with the day before (max ${r.maxSharedWithYesterday})`);
        }
        // Any 7 days in a row: a theme present today may appear at most maxPerWeek times.
        for (const t of new Set(themes)) {
          const c = days.slice(Math.max(0, d - 6), d + 1).flat().filter((u) => u.theme === t).length;
          if (c > r.maxPerWeek) errors.push(`${at(d)}: theme "${t}" appears ${c} times in the 7 days to here (max ${r.maxPerWeek})`);
        }
        // The same unit within the cooldown.
        for (const u of units) {
          if (lastSeen[u.id] !== undefined && d - lastSeen[u.id] < r.unitCooldownDays) {
            errors.push(`${at(d)}: "${u.id}" was used on day ${lastSeen[u.id]}, less than ${r.unitCooldownDays} days ago`);
          }
        }
        for (const t of leaders(units)) ((leadsByDay[d] ??= {})[t] ??= []).push(game);
        if (game === 'countrygories') countrygoriesRules(days, d, r, at(d), errors, warnings, from);
      }
      for (const u of units) lastSeen[u.id] = d;
    });
  }

  // Across games on one day: a theme may lead at most crossGameLeadMax switched-on games.
  for (const [d, byTheme] of Object.entries(leadsByDay)) {
    for (const [t, games] of Object.entries(byTheme)) {
      if (games.length > cfg.rules.crossGameLeadMax) errors.push(`themes day ${d}: "${t}" leads ${games.length} games (${games.join(', ')}); max ${cfg.rules.crossGameLeadMax}`);
    }
  }
  const on = Object.entries(cfg.games).filter(([, g]) => g.on).map(([g]) => g);
  return { errors, warnings, on };
}

// Countrygories extras: dry topics, sport spacing, idea families, overlapping lists, weekday difficulty.
function countrygoriesRules(days, d, r, at, errors, warnings, from) {
  const units = days[d];
  const dry = units.filter((u) => u.dry).length;
  if (dry > r.maxDryPerDay) errors.push(`${at}: ${dry} dry topics (max ${r.maxDryPerDay})`);
  for (const u of units.filter((v) => v.dry)) {
    // Counted from checkFrom on: days before it ran on the old rules and only the 21-day cooldown applies.
    const back = days.slice(Math.max(from, d - r.dryCooldownDays + 1), d).findLastIndex((day) => day.some((v) => v.id === u.id));
    if (back >= 0) errors.push(`${at}: dry topic "${u.id}" is back within ${r.dryCooldownDays} days`);
  }
  if (units.some((u) => u.theme === 'sport')) {
    const recent = days.slice(Math.max(0, d - r.sportWindowDays + 1), d).flat().filter((u) => u.theme === 'sport');
    if (recent.length) errors.push(`${at}: sport again within ${r.sportWindowDays} days ("${recent.at(-1).id}")`);
  }
  for (const u of units) {
    if (!u.idea) continue;
    if (units.filter((v) => v.idea === u.idea).length > 1) errors.push(`${at}: two "${u.idea}" topics on one day`);
    const back = days.slice(Math.max(0, d - r.ideaGapDays + 1), d).flat().find((v) => v.idea === u.idea);
    if (back) errors.push(`${at}: "${u.id}" repeats the "${u.idea}" idea of "${back.id}" within ${r.ideaGapDays} days`);
  }
  for (let i = 0; i < units.length; i++) {
    for (let j = i + 1; j < units.length; j++) {
      const a = units[i].answers;
      const b = units[j].answers;
      const share = a.filter((c) => b.includes(c)).length / Math.min(a.length, b.length);
      if (share >= r.maxOverlap) errors.push(`${at}: "${units[i].id}" and "${units[j].id}" share ${Math.round(share * 100)}% of answers`);
    }
  }
  const rule = r.difficulty?.[WEEKDAYS[d % 7]];
  if (rule) {
    const hard = units.filter((u) => u.level === 3).length;
    const easy = units.filter((u) => u.level === 1).length;
    const bad = (rule.maxHard !== undefined && hard > rule.maxHard) || (rule.minHard !== undefined && hard < rule.minHard) || (rule.minEasy !== undefined && easy < rule.minEasy);
    if (bad) warnings.push(`${at} (${WEEKDAYS[d % 7]}): ${easy} easy and ${hard} hard topics, outside the weekday rhythm`);
  }
}
