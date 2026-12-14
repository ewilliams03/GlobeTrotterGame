// Puzzle stock for every game: how many days are left before each one starts repeating.
//   npm run inventory           table
//   npm run inventory -- --json machine-readable (used by the weekly runs)
//
// A game shows puzzle number (day % size), so a bank that runs out silently starts over from
// its first puzzle. Policy (owned by the question master, .claude/agents/question-master.md):
//   target 60 days ahead, reorder point 21 days: below it, restock back up to the target.
import { buildBanks } from './banks.mjs';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const TARGET = 60;
export const REORDER = 21;

// Day 0 is 1 Nov 2026. Counted in New York time (the site's home time zone).
function todayIndex(now = new Date()) {
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  const [y, m, d] = ymd.split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(2026, 10, 1)) / 86_400_000);
}
const dateOf = (index) => new Date(Date.UTC(2026, 10, 1) + index * 86_400_000).toISOString().slice(0, 10);

// What each game's stock is made of, and where it lives.
const SOURCES = {
  'globe-links': 'src/games/globe-links/puzzles.json (one entry per day)',
  'fact-or-fib': 'src/games/fact-or-fib/facts.json (one entry per day)',
  'rank-the-world': 'src/games/rank-the-world/rank.json "days"',
  'mystery-passport': 'src/games/mystery-passport/passport.json "days"',
  'outline-sketch': 'src/games/outline-sketch/outline.json',
  'flag-forge': 'src/games/flag-forge/flags.json "days" (+ "flags" specs)',
  'country-craft': 'generated: CRAFT_DAYS in scripts/banks.mjs from stats.json (days 0-42 frozen in published.json)',
  countrygories: 'generated: TOPIC_DAYS in scripts/banks.mjs from topics.json with the spacing rules in content/themes.json (days 0-44 frozen in published.json)',
};

export function inventory(now = new Date()) {
  const today = todayIndex(now);
  const banks = buildBanks(root);
  const rows = Object.entries(banks).map(([game, days]) => {
    const size = days.length;
    const left = size - today; // days still unplayed, counting today
    const status = left <= 0 ? 'REPEATING' : left < REORDER ? 'LOW' : 'OK';
    return { game, size, left, runsOutOn: left > 0 ? dateOf(size) : null, status, restockTo: status === 'OK' ? 0 : TARGET + today - size, source: SOURCES[game] ?? '' };
  });
  // Countrygories reuses topics; the real variety is how many topics exist.
  const topics = JSON.parse(readFileSync(join(root, 'src/games/countrygories/topics.json'), 'utf8')).topics.filter((t) => !t.retired).length;
  rows.push({ game: 'flag-dash', size: Infinity, left: Infinity, runsOutOn: null, status: 'OK', restockTo: 0, source: 'no bank: all 194 flags, shuffled daily' });
  return { today, date: dateOf(today), target: TARGET, reorderPoint: REORDER, countrygoriesTopics: topics, games: rows };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const inv = inventory();
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(inv, (k, v) => (v === Infinity ? 'unlimited' : v), 2));
  } else {
    console.log(`Puzzle stock on ${inv.date} (day ${inv.today}). Target ${TARGET} days ahead, restock below ${REORDER}.\n`);
    for (const r of inv.games) {
      const left = r.left === Infinity ? 'unlimited' : r.left <= 0 ? `ran out ${-r.left} days ago` : `${r.left} days (to ${r.runsOutOn})`;
      const need = r.restockTo > 0 ? `  -> add ${r.restockTo} days` : '';
      console.log(`${r.status.padEnd(9)} ${r.game.padEnd(17)} ${left}${need}`);
    }
    console.log(`\nCountrygories has ${inv.countrygoriesTopics} topics (more topics = repeats further apart).`);
  }
}
