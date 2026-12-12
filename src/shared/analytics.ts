// Analytics for the site owner's dashboard: what was viewed, which games were finished and how
// well, and (outside the EU/UK) where each player first came from and whether they came back.
// See visitor.ts for the origin and visitor ID, and privacy.html for the plain-words version.
import { MOVING } from './move';
import { arrival, finishTags, isFirstVisit, needsOrigin, remember, stripTags } from './visitor';
import { dayKey } from './daily';

type Event =
  | { t: 'view'; path: string; ref: string; dev: 'phone' | 'tablet' | 'computer' }
  | { t: 'leave'; secs: number }
  | { t: 'finish'; game: string; pct: number; grade: string; puzzle: number; secs: number }
  | { t: 'install'; step: 'ios' | 'prompt' | 'dismiss' };

const skip = () => MOVING || location.pathname.startsWith('/admin') || !/^https?:$/.test(location.protocol);

function send(body: string, leaving: boolean): Promise<Response | null> {
  try {
    // While leaving the page, a beacon is the only request the browser reliably finishes.
    if (leaving && navigator.sendBeacon?.('/api/track', new Blob([body], { type: 'application/json' }))) return Promise.resolve(null);
    return fetch('/api/track', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true, credentials: 'omit' }).catch(() => null);
  } catch {
    /* never let analytics break the page */
    return Promise.resolve(null);
  }
}

export function track(ev: Event, leaving = false) {
  if (skip()) return;
  const extra = ev.t === 'finish' ? finishTags() : {};
  void send(JSON.stringify({ ...ev, ...extra }), leaving);
}

/** Page view now, then the time the page was actually on screen when it's left. */
export function trackPage() {
  if (skip()) return;
  let ref = '';
  try {
    const r = document.referrer ? new URL(document.referrer).hostname : '';
    ref = r && r !== location.hostname ? r : '';
  } catch {
    /* no referrer */
  }
  const w = Math.min(screen.width, screen.height);
  const dev = w < 600 ? 'phone' : w < 1000 && navigator.maxTouchPoints > 0 ? 'tablet' : 'computer';
  // The first view also carries this visit's source; the reply says whether we may remember it.
  // With Global Privacy Control or "don't measure this device", views carry no source at all.
  const ask = needsOrigin();
  const a = ask ? arrival() : (stripTags(), { src: '', c: '' });
  const first = isFirstVisit();
  const view = { t: 'view', path: location.pathname.replace(/\/$/, '') || '/', ref: ref || 'direct', dev, ...(ask ? { src: a.src, c: a.c } : {}), ...(first ? { first: true, fd: dayKey() } : {}) };
  void send(JSON.stringify(view), false).then(async (res) => {
    if (!ask || !res || res.status !== 200) return;
    const { eu } = (await res.json().catch(() => ({ eu: true }))) as { eu?: boolean };
    remember(eu !== false);
  });

  let shownSince = document.hidden ? 0 : performance.now();
  let total = 0;
  const pause = () => {
    if (shownSince) total += performance.now() - shownSince;
    shownSince = 0;
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      pause();
      // Phones often never fire pagehide; report what we have so far each time the page hides.
      if (total >= 1000) track({ t: 'leave', secs: Math.round(total / 1000) }, true);
      total = 0;
    } else shownSince = performance.now();
  });
  addEventListener('pagehide', () => {
    pause();
    if (total >= 1000) track({ t: 'leave', secs: Math.round(total / 1000) }, true);
    total = 0;
  });
}
