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
  old?: boolean;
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

// "Don't measure this device" (privacy page). Kept outside the gg: keys so clearing game data keeps it.
const OPT_OUT = 'trotle-no-measure';
export const optedOut = () => {
  try {
    return localStorage.getItem(OPT_OUT) === '1';
  } catch {
    return false;
  }
};
export function setOptOut(on: boolean) {
  try {
    if (on) localStorage.setItem(OPT_OUT, '1');
    else localStorage.removeItem(OPT_OUT);
  } catch {
    /* storage blocked */
  }
}
/** Whether this device may be measured per source (the server still decides for the EU/UK). */
export const measurable = () => !gpc() && !optedOut();

export const origin = (): Origin | null => load<Origin | null>(KEY, null);

/** This device already played before origins were recorded: not a new visitor. */
const hasProgress = () => {
  try {
    return Object.keys(localStorage).some((k) => k.startsWith('gg:summary:'));
  } catch {
    return false;
  }
};

let arrived: { src: string; c: string } | null = null;

/**
 * This visit's tag (from the link or the referring site). Removes tag parameters from the address
 * bar. Kept for the browser session, so a quick tap into a game before the first reply arrives
 * doesn't turn a Reddit visitor into a "direct" one.
 */
// The tag in this page's address, read once and then removed from the address bar for everyone.
let fromUrl: { src: string; c: string } | null = null;
export function stripTags(): { src: string; c: string } {
  if (fromUrl) return fromUrl;
  fromUrl = { src: '', c: '' };
  try {
    const u = new URL(location.href);
    fromUrl = { src: clean(u.searchParams.get('src') || u.searchParams.get('utm_source'), 40), c: clean(u.searchParams.get('c') || u.searchParams.get('utm_campaign'), 60) };
    if (TAG_PARAMS.some((p) => u.searchParams.has(p))) {
      TAG_PARAMS.forEach((p) => u.searchParams.delete(p));
      history.replaceState(history.state, '', u.pathname + (u.search === '?' ? '' : u.search) + u.hash);
    }
  } catch {
    /* odd URL */
  }
  return fromUrl;
}

const ARRIVAL = 'gg:arrival';
const forgetArrival = () => {
  try {
    sessionStorage.removeItem(ARRIVAL);
  } catch {
    /* nothing kept */
  }
};

/**
 * This visit's tag (from the link or the referring site), only for devices that may be measured.
 * Kept in this tab's session storage until the server's first reply, so a quick tap into a game
 * before that reply arrives doesn't turn a Reddit visitor into a "direct" one.
 */
export function arrival(): { src: string; c: string } {
  if (arrived) return arrived;
  const here = stripTags();
  try {
    const kept = JSON.parse(sessionStorage.getItem(ARRIVAL) || 'null');
    if (kept && typeof kept.src === 'string') return (arrived = { src: clean(kept.src, 40) || 'direct', c: clean(kept.c, 60) });
  } catch {
    /* none kept */
  }
  let src = here.src;
  if (!src) {
    try {
      const r = document.referrer ? new URL(document.referrer).hostname.replace(/^www\./, '') : '';
      src = r && r !== location.hostname.replace(/^www\./, '') ? clean(r, 40) : '';
    } catch {
      /* no referrer */
    }
  }
  arrived = { src: src || 'direct', c: here.c };
  try {
    sessionStorage.setItem(ARRIVAL, JSON.stringify(arrived));
  } catch {
    /* storage blocked */
  }
  return arrived;
}

/** No origin saved yet, and measuring is allowed: this view should ask the server. */
export const needsOrigin = () => measurable() && !origin();
/** A brand-new visitor (not someone who played before origins were recorded). */
export const isFirstVisit = () => needsOrigin() && !hasProgress();

/** Called with the server's answer to a page view: remember the origin if allowed. */
export function remember(eu: boolean) {
  if (eu || !needsOrigin()) return forgetArrival();
  const a = arrival();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const vid = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '').slice(0, 22);
  // Players from before this was recorded get the source "existing", and no return flags.
  const old = hasProgress();
  save(KEY, { src: old ? 'existing' : a.src, c: old ? '' : a.c, day: dayKey(), vid, ...(old ? { old: true } : {}) } satisfies Origin);
  forgetArrival();
}

const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);

/**
 * Tags for a finished game: the player's origin, plus one-off flags the first time they play on a
 * given day ("dayFirst"), on the day after their first visit ("r1") and within a week of it ("r7").
 * The server turns these into "players and returns per source" without needing to know who anyone is.
 */
export function finishTags(): Record<string, string | boolean> {
  const o = origin();
  if (!o || !measurable()) return {};
  const today = dayKey();
  const tags: Record<string, string | boolean> = { src: o.src, c: o.c, fd: o.day, vid: o.vid };
  const st = load<Returns>('returns', { last: '', r1: false, r7: false });
  if (st.last !== today) {
    const age = daysBetween(o.day, today);
    tags.dayFirst = true;
    if (!o.old && age === 1 && !st.r1) tags.r1 = st.r1 = true;
    if (!o.old && age >= 1 && age <= 7 && !st.r7) tags.r7 = st.r7 = true;
    st.last = today;
    save('returns', st);
  }
  return tags;
}

/** Origin fields sent with sign-up, so we can count sign-ups per source. */
export function signupTags(): { src?: string; c?: string; vid?: string } {
  const o = origin();
  return o && measurable() ? { src: o.src, c: o.c, vid: o.vid } : {};
}
