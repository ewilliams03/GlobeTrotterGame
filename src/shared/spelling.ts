// "Did you mean Chile?" for a misspelt country. It compares against all 194 countries, never just
// the answers, so a correction can't give a puzzle away.
import { WORLD, normalise } from '../data/world';

const squash = (s: string) => normalise(s.replace(/&/g, ' and ')).replace(/ /g, '');
const KEYS = Object.entries(WORLD).flatMap(([code, w]) => [w.name, ...(w.aka ?? [])].map((n) => ({ code, key: squash(n) })));

/** Edits (add, drop, change or swap two letters) needed to turn one word into the other. */
function distance(a: string, b: string): number {
  let before: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      let d = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, before[j - 2] + 1);
      row.push(d);
    }
    before = prev;
    prev = row;
  }
  return prev[b.length];
}

/** The closest country codes to a misspelling: usually one, a few on a tie, none if nothing is near. */
export function didYouMean(typed: string): string[] {
  const q = squash(typed);
  if (q.length < 4) return [];
  // Longer words earn more slack: "chili" may be one letter out, "kazakstan" two.
  let best = q.length < 6 ? 1 : q.length < 10 ? 2 : 3;
  let found = new Set<string>();
  for (const { code, key } of KEYS) {
    if (key.length < 4 || Math.abs(key.length - q.length) > best) continue;
    const d = distance(q, key);
    if (d > best) continue;
    if (d < best) found = new Set();
    best = d;
    found.add(code);
  }
  return found.size <= 3 ? [...found] : [];
}

/** The line shown under the box. */
export function didYouMeanText(codes: string[]): string {
  const names = codes.map((c) => WORLD[c].name);
  return names.length === 1
    ? `Did you mean ${names[0]}? Press Enter again or tap it to lock it in.`
    : `Did you mean ${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}? Pick one.`;
}
