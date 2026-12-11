// The puzzles players will meet over the next few days, game by game (used by the fact checker).
//   npm run upcoming            next 7 days, starting tomorrow
//   npm run upcoming -- 3       next 3 days
//   npm run upcoming -- 7 --today   start from today instead of tomorrow
//   npm run upcoming -- 7 --game fact-or-fib   one game only
// Prints JSON: { from, days: [{ date, index, games: { <game>: <that day's puzzle> } }] }.
// Same day math as scripts/inventory.mjs (day 0 is 1 Nov 2026, New York time; puzzle = day % stock).
import { buildBanks } from './banks.mjs';
import { inventory } from './inventory.mjs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const n = Math.min(31, Math.max(1, Number(process.argv.slice(2).find((a) => /^\d+$/.test(a))) || 7));
const start = inventory().today + (process.argv.includes('--today') ? 0 : 1);
const dateOf = (i) => new Date(Date.UTC(2026, 10, 1) + i * 86_400_000).toISOString().slice(0, 10);
const banks = buildBanks(root);
// Map shapes are not facts to check and would make the output huge: keep only a note of them.
const slim = (v) => JSON.parse(JSON.stringify(v, (k, x) => (x && typeof x === 'object' && x.type && x.coordinates ? `[${x.type} shape]` : x)));
const gi = process.argv.indexOf('--game');
const only = gi > -1 ? process.argv[gi + 1] : '';
if (only && !banks[only]) {
  console.error(`No such game. Games: ${Object.keys(banks).join(', ')}`);
  process.exit(2);
}
const days = [];
for (let i = start; i < start + n; i++) {
  const games = {};
  for (const [game, list] of Object.entries(banks)) if (list.length && (!only || game === only)) games[game] = slim(list[i % list.length]);
  days.push({ date: dateOf(i), index: i, games });
}
console.log(JSON.stringify({ from: dateOf(start), days }, null, 1));
