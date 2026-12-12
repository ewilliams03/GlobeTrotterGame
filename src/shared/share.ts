// Sharing is always player-initiated. We hand text to the OS share sheet (touch devices)
// or the clipboard. 'cancelled' means the player closed the share sheet themselves: not an error.
//
// Every game writes its own plain result ("Rank the World No. 41 · 34/40", a line of marks per
// round, then its link). This file dresses it for a text message: the Trotle name, the grade,
// coloured squares instead of plain marks, the streak, and the playtrotle.com link that unfurls
// into the Trotle card in iMessage and WhatsApp.
import { streakNow } from './streak';
import { readToday, bandOf, GAMES, type GameId } from './grades';
import { POPULAR } from './games';
import { dayIndex } from './daily';

/** The public address: links shared from a test server still point at the test server. */
const home = () => (/^(localhost|127\.|\[::1\])/.test(location.hostname) ? location.origin : 'https://playtrotle.com');

const BAND_SQUARE: Record<string, string> = { A: '🟩', B: '🟦', C: '🟨', D: '🟥', F: '🟥' };

/** Plain marks become coloured squares, per game (each game uses its marks its own way). */
const MARKS: Partial<Record<GameId, Record<string, string>>> = {
  'globe-links': { '●': '🟩', '▲': '🟦', '■': '🟨', '◆': '🟪' },
  'rank-the-world': { '●': '🟩', '◐': '🟨', '○': '⬜' },
  'mystery-passport': { '■': '🟧', '□': '⬜' },
  'flag-dash': { '✓': '🟩', '·': '⬜' },
  'fact-or-fib': { '✓': '🟩', '✗': '🟥' },
};

function paint(game: GameId, line: string): string {
  const map = MARKS[game];
  if (!map) return line;
  return [...line].map((ch) => map[ch] ?? ch).join('');
}

function streakLine(): string {
  const s = streakNow();
  return s.current >= 2 ? `🔥 ${s.current}-day streak` : '';
}

/**
 * Dress a game's own share text. The game's text ends with its link; anything that doesn't
 * look like that is passed through untouched.
 */
export function withExtras(text: string): string {
  const lines = text.split('\n');
  const last = lines[lines.length - 1];
  const m = /^https?:\/\/[^/\s]+\/games\/([a-z-]+)$/.exec(last);
  if (!m) return text;
  const game = m[1] as GameId;
  const name = GAMES.find((g) => g.id === game)?.name ?? '';
  // "Rank the World No. 41 · 34/40" → "Rank the World #41" and the score after the grade.
  const [title, ...rest] = lines.slice(0, -1);
  const head = /^(.*?) No\. (\d+)(.*)$/.exec(title);
  const no = head ? head[2] : String(dayIndex() + 1);
  const detail = head ? head[3].replace(/^\s*·\s*/, '') : '';
  const r = readToday()[game];
  const grade = r ? `${BAND_SQUARE[bandOf(r.grade)] ?? ''} ${r.grade} · ${r.pct}%`.trim() : '';
  const body = rest.map((l) => paint(game, l)).filter((l) => l.trim());
  const out = [`🌍 Trotle · ${name || head?.[1] || ''} #${no}`];
  if (grade || detail) out.push([grade, detail].filter(Boolean).join(' · '));
  if (body.length) out.push('', ...body);
  const streak = streakLine();
  out.push('', ...(streak ? [streak] : []), `${home()}/games/${game}?src=share`);
  return out.join('\n');
}

/** Today's scores across every game played, for one message. */
export function dayText(): string {
  const results = readToday();
  const played = POPULAR.filter((g) => results[g.id]);
  const date = new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const total = played.length ? Math.round(played.reduce((n, g) => n + results[g.id]!.pct, 0) / played.length) : 0;
  const out = [`🌍 Trotle · ${date}`, `${played.length} of ${GAMES.length} games · ${total}% overall`, ''];
  for (const g of played) {
    const r = results[g.id]!;
    out.push(`${BAND_SQUARE[bandOf(r.grade)] ?? '⬜'} ${g.name} · ${r.grade}`);
  }
  const streak = streakLine();
  out.push('', ...(streak ? [streak] : []), `${home()}/?src=share-day`);
  return out.join('\n');
}

async function send(text: string): Promise<'shared' | 'copied' | 'cancelled' | 'failed'> {
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  if (coarse && typeof navigator.share === 'function') {
    try {
      await navigator.share({ text });
      return 'shared';
    } catch (e) {
      if ((e as DOMException).name === 'AbortError') return 'cancelled';
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    return 'copied';
  } catch {
    return 'failed';
  }
}

export const shareText = (raw: string) => send(withExtras(raw));
export const shareDay = () => send(dayText());

/** A nudge sent from your own phone (share sheet, else clipboard), for friends with no reminders on. */
export const shareNudge = () => send(`Your move on Trotle today. ${location.origin}/?src=nudge&c=share`);

/** What to tell the player after a share-sheet nudge. */
export const nudgeShareNote = (res: string, name: string) =>
  res === 'copied'
    ? `${name} hasn’t turned on reminders, so a message is copied. Paste it to them.`
    : res === 'failed'
      ? `${name} hasn’t turned on reminders yet. Send them the link yourself.`
      : res === 'shared'
        ? 'Sent from your phone.'
        : '';
