// Letter grades, shared by every game and the landing page's report card.
// Results are kept in this browser (localStorage), and in the player's account if they sign in.
import { dayKey, dayIndex } from './daily';
import { track } from './analytics';
import { load, save, remove } from './storage';

export const GAMES = [
  { id: 'globe-links', name: 'Globe Links' },
  { id: 'fact-or-fib', name: 'Fact or Fib' },
  { id: 'rank-the-world', name: 'Rank the World' },
  { id: 'mystery-passport', name: 'Mystery Passport' },
  { id: 'outline-sketch', name: 'Outline Drop' },
  { id: 'flag-forge', name: 'Flag Forge' },
  { id: 'flag-dash', name: 'Flag Dash' },
  { id: 'country-craft', name: 'Country Craft' },
  { id: 'countrygories', name: 'Countrygories' },
] as const;
export type GameId = (typeof GAMES)[number]['id'];

// A friendlier curve than school: these are hard puzzles, and a good day should feel like one.
const SCALE: [number, string][] = [
  [95, 'A+'], [88, 'A'], [83, 'A-'],
  [78, 'B+'], [73, 'B'], [68, 'B-'],
  [63, 'C+'], [58, 'C'], [53, 'C-'],
  [48, 'D+'], [43, 'D'], [38, 'D-'],
  [0, 'F'],
];

/** Any score as a whole-number percentage, 0–100 (NaN or junk counts as 0). */
const toPct = (pct: number) => (Number.isFinite(pct) ? Math.round(Math.max(0, Math.min(100, pct))) : 0);

export function gradeFor(pct: number): string {
  const p = Number.isFinite(pct) ? Math.max(0, Math.min(100, pct)) : 0;
  return (SCALE.find(([min]) => p >= min) ?? SCALE[SCALE.length - 1])[1];
}

/** Grade family (A–F), used for colour. */
export const bandOf = (grade: string) => grade[0];

/** A name for every grade, from a first-time tourist to a true globetrotter. */
const NAMES: Record<string, string> = { A: 'Global Citizen', B: 'Explorer', C: 'Backpacker', D: 'Day Tripper', F: 'Tourist' };
export const gradeName = (grade: string) => (grade === 'A+' ? 'Globetrotter' : NAMES[bandOf(grade)] ?? 'Tourist');

/** "Top 18%": the other side of "better than 82% of players". */
export const topShare = (betterThanPct: number) => Math.max(1, Math.min(99, 100 - Math.round(betterThanPct)));

/**
 * The grade block at the top of a result: the letter, its name, the score, and a line that
 * score-extras fills with today's standing ("Top 18% of players today").
 */
export function gradeBlock(box: HTMLElement, pct: number) {
  const p = toPct(pct);
  const grade = gradeFor(p);
  box.classList.add('grade');
  box.dataset.band = bandOf(grade);
  const letter = document.createElement('p');
  letter.className = 'grade-letter';
  letter.textContent = grade;
  letter.setAttribute('aria-label', `Grade ${grade.replace('+', ' plus').replace('-', ' minus')}`);
  const info = document.createElement('div');
  info.className = 'grade-info';
  const name = document.createElement('p');
  name.className = 'grade-name';
  name.textContent = gradeName(grade);
  const pctLine = document.createElement('p');
  pctLine.className = 'grade-pct';
  pctLine.textContent = `${p}% of a perfect game`;
  const rank = document.createElement('p');
  rank.className = 'grade-rank';
  rank.textContent = '\u00a0';
  info.append(name, pctLine, rank);
  box.replaceChildren(letter, info);
  return { grade, rank };
}

export interface DayResult {
  pct: number;
  grade: string;
  /** Played on another device or browser and copied from the account (see account.pullToday). */
  from?: 'account';
}
const summaryKey = (key = dayKey()) => `summary:${key}`;

/** The stored summary for a day, or an empty one if it's missing or corrupted (never a string, array, etc.). */
function readSummary(key: string): Record<string, DayResult> {
  const s = load<unknown>(summaryKey(key), null);
  return s && typeof s === 'object' && !Array.isArray(s) ? (s as Record<string, DayResult>) : {};
}

export function readToday(): Partial<Record<GameId, DayResult>> {
  const s = readSummary(dayKey());
  const out: Partial<Record<GameId, DayResult>> = {};
  for (const g of GAMES) {
    const r = s[g.id];
    if (r && typeof r === 'object' && typeof r.pct === 'number' && Number.isFinite(r.pct)) {
      const pct = toPct(r.pct);
      out[g.id] = { pct, grade: gradeFor(pct), ...(r.from === 'account' ? { from: 'account' as const } : {}) };
    }
  }
  return out;
}

function recordResult(game: GameId, pct: number, key: string) {
  const s = readSummary(key);
  const p = toPct(pct);
  s[game] = { pct: p, grade: gradeFor(p) };
  save(summaryKey(key), s);
}

/** Today's score from the account (played elsewhere), kept here unless this browser already has one. */
export function recordFromAccount(game: GameId, pct: number, key = dayKey()): boolean {
  const s = readSummary(key);
  if (s[game]) return false;
  const p = toPct(pct);
  s[game] = { pct: p, grade: gradeFor(p), from: 'account' };
  save(summaryKey(key), s);
  return true;
}

/** This game was already played today on another device or browser (its score came from the account). */
export const playedElsewhere = (game: GameId, key = dayKey()) => readSummary(key)[game]?.from === 'account';

/** Drop every score copied from the account (on sign-out, so the next person here starts clean). */
export function forgetAccountResults() {
  try {
    for (const k of Object.keys(localStorage)) {
      const m = /^gg:summary:(\d{4}-\d{2}-\d{2})$/.exec(k);
      if (!m) continue;
      const s = readSummary(m[1]);
      let changed = false;
      for (const g of Object.keys(s)) {
        if (s[g]?.from === 'account') {
          delete s[g];
          changed = true;
        }
      }
      if (!changed) continue;
      if (Object.keys(s).length) save(summaryKey(m[1]), s);
      else remove(summaryKey(m[1]));
    }
  } catch {
    /* storage blocked */
  }
}

export function forgetResult(game: GameId, key = dayKey()) {
  const s = readSummary(key);
  if (!(game in s)) return;
  delete s[game];
  if (Object.keys(s).length) save(summaryKey(key), s);
  else remove(summaryKey(key));
}

/** The mean of some scores and its grade, or null when there are none (never 0% or NaN). */
export function averageOf(pcts: readonly number[]): DayResult | null {
  const vals = pcts.filter((p) => typeof p === 'number' && Number.isFinite(p));
  if (!vals.length) return null;
  // Grade the rounded figure that's shown, so "68% overall" never comes with a C+.
  const pct = toPct(vals.reduce((n, p) => n + toPct(p), 0) / vals.length);
  return { pct, grade: gradeFor(pct) };
}

/** Overall grade for the day: the average of the games played so far. */
export function overall(results: Partial<Record<GameId, DayResult>>): DayResult | null {
  return averageOf((Object.values(results).filter(Boolean) as DayResult[]).map((r) => r.pct));
}

/**
 * Show the letter grade at the top of a game's result card and save it for the landing page.
 * `pct` is the share of the best possible result (0–100).
 */
export function showGrade(game: GameId, pct: number, key: string) {
  const p = toPct(pct);
  const grade = gradeFor(p);
  // Count a finished game once for the anonymous dashboard (not again when a finished game is reopened).
  const before = readSummary(key)[game];
  const firstTime = !before;
  // Already played today somewhere else: that first score stands, this one is a replay.
  const replay = before?.from === 'account';
  if (!replay) recordResult(game, p, key);
  if (firstTime) {
    track({ t: 'finish', game, pct: p, grade, puzzle: dayIndex() + 1, secs: Math.round(performance.now() / 1000) });
    // Played today: no streak reminder tonight on this device.
    void import('./reminders').then((m) => m.reportPlayed()).catch(() => {});
  }
  const result = document.getElementById('result');
  if (!result) return;
  let box = result.querySelector<HTMLElement>('.grade');
  if (!box) {
    box = document.createElement('div');
    result.prepend(box);
  }
  gradeBlock(box, p);
  result.querySelectorAll('.save-offer, .result-history').forEach((n) => n.remove());
  // Today's standing, saved history and the save offer load separately so the grade never waits.
  const card = box;
  // If the grade is drawn again before the extras load, only the latest drawing gets them.
  const gen = String(Number(card.dataset.gen ?? 0) + 1);
  card.dataset.gen = gen;
  void import('./score-extras')
    .then((m) => (card.dataset.gen === gen ? m.enhance(card, game, p, key) : undefined))
    .catch(() => {});
  void import('./up-next').then((m) => m.upNext(result, game)).catch(() => {});
}
