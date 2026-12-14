// Today's Flag Dash flags: every country once, in an order that's the same for everyone today.
// From 16 Dec 2026 the dash opens with a few flags most people know, so a first-time player
// names something before the hard ones arrive (on 14 Dec, 6 of the day's 10 finished dashes
// had named no flag at all). Earlier days keep exactly the order they always had.
import { WORLD } from '../../data/world';
import { seededRandom, shuffle } from '../../shared/daily';

/** Well-known flags with no close look-alike, any of which can open a day's dash. */
export const OPENERS: ReadonlySet<string> = new Set([
  'us', 'ca', 'jp', 'br', 'fr', 'de', 'it', 'es', 'mx', 'cn',
  'in', 'kr', 'ch', 'se', 'gr', 'tr', 'ar', 'jm', 'il', 'no',
  'dk', 'fi', 'pt', 'za', 'np', 'lb', 'ke', 'ua', 'gb', 'au',
]);
/** How many well-known flags open the dash. */
export const OPENING = 5;
/** dayIndex of 16 Dec 2026 (puzzle No. 46), the first day with the gentle opening. */
export const GENTLE_FROM = 45;

export function dailyOrder(day: number): string[] {
  const all = shuffle(Object.keys(WORLD).sort(), seededRandom(day * 7919 + 17));
  if (day < GENTLE_FROM) return all;
  // The day's first OPENING well-known flags (in today's shuffled order) move to the front.
  const open = all.filter((c) => OPENERS.has(c)).slice(0, OPENING);
  return [...open, ...all.filter((c) => !open.includes(c))];
}
