// Daily streak: a day counts once you finish at least one game (by your own calendar date).
// Played days come from the results this browser already keeps (gg:summary:<day>), plus the
// days saved in your account when signed in, so a streak follows you across devices.
import { dayKey } from './daily';

export interface Streak {
  /** Days in a row, ending today if you've played today, else ending yesterday (still alive). */
  current: number;
  best: number;
  playedToday: boolean;
}

const SUMMARY = /^gg:summary:(\d{4}-\d{2}-\d{2})$/;
let accountDays: string[] = [];

/** Days this browser has a finished game for. */
export function localDays(): Set<string> {
  const out = new Set<string>();
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const m = SUMMARY.exec(localStorage.key(i) ?? '');
      if (!m) continue;
      const v = JSON.parse(localStorage.getItem(m[0]) || '{}');
      if (v && typeof v === 'object' && Object.keys(v).length) out.add(m[1]);
    }
  } catch {
    /* storage blocked */
  }
  return out;
}

/** Add days known from the account (history), so the streak counts play on other devices. */
export function addAccountDays(days: string[]) {
  accountDays = days.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
}

const shift = (day: string, by: number) => {
  const d = new Date(`${day}T12:00:00`);
  d.setDate(d.getDate() + by);
  return dayKey(d);
};

export function computeStreak(days: Iterable<string>, today = dayKey()): Streak {
  const set = new Set(days);
  const playedToday = set.has(today);
  let current = 0;
  for (let d = playedToday ? today : shift(today, -1); set.has(d); d = shift(d, -1)) current++;
  let best = current;
  const sorted = [...set].filter((d) => d <= today).sort();
  let run = 0;
  let prev = '';
  for (const d of sorted) {
    run = prev && shift(prev, 1) === d ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  return { current, best, playedToday };
}

export const streakNow = (): Streak => computeStreak([...localDays(), ...accountDays]);

/** "🔥 6-day streak", or '' below 2 days (one day isn't a streak yet). */
export function streakLabel(s: Streak = streakNow()): string {
  return s.current >= 2 ? `🔥 ${s.current}-day streak` : '';
}
