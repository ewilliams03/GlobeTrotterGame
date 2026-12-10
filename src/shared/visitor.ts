// Where each player first came from, so we can see which links and posts bring players who
// stay. A link like playtrotle.com/?src=reddit&c=r-geography-1215 tags the visit; otherwise the
// referring site (or "direct") is used. Saved on this device with a random visitor ID, but only
// after the server confirms the visitor is outside the EU/UK (there, consent would be needed,
// so we keep to anonymous totals) and only if the browser doesn't send Global Privacy Control.
import { load, save } from './storage';
import { dayKey } from './daily';

export interface Origin {
  src: string;
  c: string;
  day: string;
  vid: string;
}
interface Returns {
  last: string;
  r1: boolean;
  r7: boolean;
}

const KEY = 'origin';
const TAG_PARAMS = ['src', 'c', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'];
const clean = (v: unknown, n: number) =>
  String(v ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, n);

export const gpc = () => {
  const n = navigator as Navigator & { globalPrivacyControl?: boolean };
  return n.globalPrivacyControl === true;
};

export const origin = (): Origin | null => load<Origin | null>(KEY, null);

let arrived: { src: string; c: string } | null = null;

/** This visit's tag (from the link or the referring site). Removes tag parameters from the address bar. */
export function arrival(): { src: string; c: string } {
  if (arrived) return arrived;
  let src = '';
  let c = '';
  try {
    const u = new URL(location.href);
    src = clean(u.searchParams.get('src') || u.searchParams.get('utm_source'), 40);
    c = clean(u.searchParams.get('c') || u.searchParams.get('utm_campaign'), 60);
    if (TAG_PARAMS.some((p) => u.searchParams.has(p))) {
      TAG_PARAMS.forEach((p) => u.searchParams.delete(p));
      history.replaceState(history.state, '', u.pathname + (u.search === '?' ? '' : u.search) + u.hash);
    }
  } catch {
    /* odd URL: fall back to the referrer */
  }
  if (!src) {
    try {
      const r = document.referrer ? new URL(document.referrer).hostname.replace(/^www\./, '') : '';
      src = r && r !== location.hostname.replace(/^www\./, '') ? clean(r, 40) : '';
    } catch {
      /* no referrer */
    }
  }
  arrived = { src: src || 'direct', c };
  return arrived;
}

/** First visit on this device (as far as we know). */
export const isFirstVisit = () => !origin();

/** Called with the server's answer to the first page view: remember the origin if allowed. */
export function remember(eu: boolean) {
  if (eu || gpc() || origin()) return;
  const a = arrival();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const vid = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '').slice(0, 22);
  save(KEY, { src: a.src, c: a.c, day: dayKey(), vid } satisfies Origin);
}

const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);

/**
 * Tags for a finished game: the player's origin, plus one-off flags the first time they play on a
 * given day ("dayFirst"), on the day after their first visit ("r1") and within a week of it ("r7").
 * The server turns these into "players and returns per source" without needing to know who anyone is.
 */
export function finishTags(): Record<string, string | boolean> {
  const o = origin();
  if (!o) return {};
  const today = dayKey();
  const tags: Record<string, string | boolean> = { src: o.src, c: o.c, fd: o.day, vid: o.vid };
  const st = load<Returns>('returns', { last: '', r1: false, r7: false });
  if (st.last !== today) {
    const age = daysBetween(o.day, today);
    tags.dayFirst = true;
    if (age === 1 && !st.r1) tags.r1 = st.r1 = true;
    if (age >= 1 && age <= 7 && !st.r7) tags.r7 = st.r7 = true;
    st.last = today;
    save('returns', st);
  }
  return tags;
}

/** Origin fields sent with sign-up, so we can count sign-ups per source. */
export function signupTags(): { src?: string; c?: string; vid?: string } {
  const o = origin();
  return o ? { src: o.src, c: o.c, vid: o.vid } : {};
}
