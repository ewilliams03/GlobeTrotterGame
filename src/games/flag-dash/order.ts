// Today's Flag Dash flags: every country once, in an order that's the same for everyone today.
// From 16 Dec 2026 the dash opens with a few flags most people know, so a first-time player
// names something before the hard ones arrive (on 14 Dec, 6 of the day's 10 finished dashes
// had named no flag at all). Earlier days keep exactly the order they always had.
import { WORLD } from '../../data/world';
import { seededRandom, shuffle } from '../../shared/daily';

/**
 * Well-known flags, any of which can open a day's dash. A few have a little-known look-alike
 * (Niger for India, Tunisia for Türkiye), which is fine: the famous one is the one shown.
 * Flags easily mixed up with another famous flag are left out: Australia (New Zealand) and
 * Italy (Mexico, Ireland).
 */
export const OPENERS: ReadonlySet<string> = new Set([
  'us', 'ca', 'jp', 'br', 'fr', 'de', 'es', 'mx', 'cn', 'in',
  'kr', 'ch', 'se', 'gr', 'tr', 'ar', 'jm', 'il', 'no', 'dk',
  'fi', 'pt', 'za', 'np', 'lb', 'ke', 'ua', 'gb',
]);
/** How many well-known flags open the dash. */
export const OPENING = 5;
/** dayIndex of 16 Dec 2026 (puzzle No. 46), the first day with the gentle opening. */
export const GENTLE_FROM = 45;
/**
 * 16 Dec 2026 was published with Australia and Italy still among the openers (its dash opens
 * with Australia), so that one day keeps them and its board never changes.
 */
const FIRST_GENTLE_DAY_ALSO = ['au', 'it'];

export function openersFor(day: number): ReadonlySet<string> {
  return day === GENTLE_FROM ? new Set([...OPENERS, ...FIRST_GENTLE_DAY_ALSO]) : OPENERS;
}

export function dailyOrder(day: number): string[] {
  const all = shuffle(Object.keys(WORLD).sort(), seededRandom(day * 7919 + 17));
  if (day < GENTLE_FROM) return all;
  // The day's first OPENING well-known flags (in today's shuffled order) move to the front.
  const openers = openersFor(day);
  const open = all.filter((c) => openers.has(c)).slice(0, OPENING);
  return [...open, ...all.filter((c) => !open.includes(c))];
}
