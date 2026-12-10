// Sharing is always player-initiated. We hand text to the OS share sheet (touch devices)
// or the clipboard.
// 'cancelled' means the player closed the share sheet themselves: not an error, so show nothing.
import { streakNow, streakLabel } from './streak';

/**
 * Every game's share text ends with its link. Add the player's streak just above it, and tag the
 * link with ?src=share so the dashboard can count players who arrive from shared results.
 */
export function withExtras(text: string): string {
  const lines = text.split('\n');
  const last = lines[lines.length - 1];
  if (!/^https?:\/\/[^/\s]+\/games\/[a-z-]+$/.test(last)) return text;
  const streak = streakLabel(streakNow());
  return [...lines.slice(0, -1), ...(streak ? [streak] : []), `${last}?src=share`].join('\n');
}

export async function shareText(raw: string): Promise<'shared' | 'copied' | 'cancelled' | 'failed'> {
  const text = withExtras(raw);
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
