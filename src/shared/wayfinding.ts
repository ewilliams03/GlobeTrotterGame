// How players move around: back from a game always lands on home, game-to-game links never stack
// up in the history, and on the three tab pages (Friends | Play | Profile) a sideways swipe moves
// to the neighbouring tab, in the tab bar's order.

/** The tab bar's order, left to right. */
export const TABS = ['/friends', '/', '/account'] as const;

const BEHIND = 'gg-nav-behind'; // the page under this game in the history ('/' when it's home)
const HOP = 'gg-nav-hop'; // set just before a game-to-game move, so the next game keeps BEHIND

const ss = {
  get: (k: string) => {
    try {
      return sessionStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string | null) => {
    try {
      if (v === null) sessionStorage.removeItem(k);
      else sessionStorage.setItem(k, v);
    } catch {
      /* storage blocked: links still work, just without the history tidy-up */
    }
  },
};

const plainClick = (e: MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && !e.defaultPrevented;
const clean = (p: string) => p.replace(/\/$/, '') || '/';

/** The same-origin page this click goes to, or null for anything we leave to the browser. */
function sameOriginTarget(e: MouseEvent): { a: HTMLAnchorElement; url: URL } | null {
  if (!plainClick(e)) return null;
  const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
  if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return null;
  const url = new URL(a.href, location.href);
  if (url.origin !== location.origin) return null;
  return { a, url };
}

/**
 * On a game page: work out what sits under it in the history, send every link to another game
 * through location.replace, and make every link home (the back arrow, "All games") step back to
 * the home page already in the history instead of stacking a new one on top.
 */
export function gameHistory() {
  const here = clean(location.pathname);
  const reload = (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type === 'reload';
  if (ss.get(HOP) === here) {
    // Arrived from another game by replace: the page under us is still whatever was under that one.
    ss.set(HOP, null);
  } else if (reload) {
    // A reload keeps what was under this page (after a hop the referrer is the previous game).
  } else {
    let behind: string | null = null;
    try {
      const ref = document.referrer ? new URL(document.referrer) : null;
      if (ref && ref.origin === location.origin && history.length > 1) behind = clean(ref.pathname);
    } catch {
      /* no usable referrer */
    }
    ss.set(BEHIND, behind && !behind.startsWith('/games/') ? behind : null);
  }

  document.addEventListener('click', (e) => {
    const hit = sameOriginTarget(e);
    if (!hit) return;
    const path = clean(hit.url.pathname);
    // Game to game replaces this page only when home is underneath, so Back still lands somewhere
    // on Trotle when the game was opened straight from a shared link.
    if (path.startsWith('/games/') && path !== here && ss.get(BEHIND) === '/') {
      e.preventDefault();
      ss.set(HOP, path);
      location.replace(hit.url.href);
    } else if (path === '/' && !hit.url.search && !hit.url.hash) {
      e.preventDefault();
      goHome();
    }
  });
}

/** Back to the home page: a real step back when home is under this game, else replace this page with it. */
export function goHome() {
  if (ss.get(BEHIND) === '/') history.back();
  else location.replace('/');
}

/** Elements a sideways swipe should leave alone: typing, the globe, dialogs and anything that scrolls sideways. */
function swipeBlocked(start: Element | null): boolean {
  if (!start) return false;
  if (document.querySelector('dialog[open]')) return true;
  if (start.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"], canvas, dialog, #globe, .hero-globe, [data-no-swipe]')) return true;
  for (let el: Element | null = start; el && el !== document.body; el = el.parentElement) {
    if (el.scrollWidth > el.clientWidth + 1) {
      const ox = getComputedStyle(el).overflowX;
      if (ox === 'auto' || ox === 'scroll') return true;
    }
  }
  return false;
}

const EDGE = 24; // iOS uses the outer 24px or so for its own back and forward swipes
const MIN_DX = 64;

/** The tab to the left (-1) or right (+1) of this one, or null at either end. */
export function neighbourTab(path: string, dir: -1 | 1): string | null {
  const i = TABS.indexOf(clean(path) as (typeof TABS)[number]);
  if (i < 0) return null;
  return TABS[i + dir] ?? null;
}

const TAB_IN = 'gg-tab-in'; // 'next' or 'prev': the tab page about to open slides in from that side

/** Remember which way a move between two tabs goes, so the next page can slide in from that side. */
function markTabMove(from: string, to: string) {
  const a = TABS.indexOf(clean(from) as (typeof TABS)[number]);
  const b = TABS.indexOf(clean(to) as (typeof TABS)[number]);
  if (a < 0 || b < 0 || a === b) return false;
  ss.set(TAB_IN, b > a ? 'next' : 'prev');
  return true;
}

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Browsers that animate from one page to the next (Safari 18.2+, Chrome 126+). */
const pageTransitions = () => 'onpagereveal' in window;

/** Back to a page from the history: put the page back where the finger left it. (public/tab-in.js handles the slide in.) */
function tabArrival() {
  window.addEventListener('pageshow', () => {
    const main = document.querySelector<HTMLElement>('main');
    if (main) Object.assign(main.style, { transform: '', opacity: '', transition: '' });
  });
}

/**
 * On Friends, Play and Profile: swipe left for the next tab, right for the previous one. The page
 * follows the finger, then slides the rest of the way while the next tab slides in. Tapping the tab
 * bar slides the same way.
 */
export function tabSwipe() {
  const here = clean(location.pathname);
  // Settings shares the Profile stylesheet that turns page animations on: arriving there (or
  // anywhere that isn't a tab move) stays instant.
  tabArrival();
  if (!(TABS as readonly string[]).includes(here)) return;
  document.querySelector('.tabbar')?.addEventListener('click', (e) => {
    const hit = sameOriginTarget(e as MouseEvent);
    if (hit) markTabMove(here, hit.url.pathname);
  });

  const main = document.querySelector<HTMLElement>('main');
  let start: { x: number; y: number; t: number } | null = null;
  let dragging = false;
  const follow = (dx: number) => {
    if (!main || reducedMotion()) return;
    // Past the first or last tab the page only gives a little, like a rubber band.
    const to = neighbourTab(here, dx < 0 ? 1 : -1);
    main.style.transition = 'none';
    main.style.transform = `translateX(${(to ? dx : dx * 0.2).toFixed(1)}px)`;
  };
  const settle = () => {
    dragging = false;
    if (!main || !main.style.transform) return;
    main.style.transition = 'transform 260ms cubic-bezier(0.23, 1, 0.32, 1)';
    main.style.transform = '';
  };
  const go = (to: string, dx: number) => {
    markTabMove(here, to);
    if (!main || reducedMotion() || pageTransitions()) return location.replace(to);
    // No page-to-page animation in this browser: slide this page out, then open the next one.
    main.style.transition = 'transform 180ms cubic-bezier(0.55, 0, 1, 0.45), opacity 180ms ease';
    main.style.transform = `translateX(${dx < 0 ? '-' : ''}100%)`;
    main.style.opacity = '0';
    setTimeout(() => location.replace(to), 170);
  };

  document.addEventListener(
    'touchstart',
    (e) => {
      start = null;
      dragging = false;
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      if (t.clientX < EDGE || t.clientX > window.innerWidth - EDGE) return;
      if (swipeBlocked(e.target as Element)) return;
      start = { x: t.clientX, y: t.clientY, t: performance.now() };
    },
    { passive: true },
  );
  document.addEventListener(
    'touchmove',
    (e) => {
      if (!start || e.touches.length !== 1) return;
      const t = e.touches[0];
      const dx = t.clientX - start.x;
      const dy = t.clientY - start.y;
      if (!dragging) {
        // Mostly up or down: it's a scroll, not a swipe. Decide once and stop watching.
        if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) {
          start = null;
          return;
        }
        if (Math.abs(dx) > 12 && Math.abs(dx) > 1.5 * Math.abs(dy)) dragging = true;
      }
      if (dragging) follow(dx);
    },
    { passive: true },
  );
  document.addEventListener(
    'touchend',
    (e) => {
      if (!start || e.changedTouches.length !== 1) return settle();
      const t = e.changedTouches[0];
      const dx = t.clientX - start.x;
      const dy = t.clientY - start.y;
      const quick = performance.now() - start.t < 900;
      start = null;
      // A quick flick, or a slow drag past a third of the screen.
      const far = dragging && Math.abs(dx) > window.innerWidth / 3;
      // Swipe left (finger moves left) brings in the tab on the right, like turning a page.
      const to = neighbourTab(here, dx < 0 ? 1 : -1);
      if (to && (far || (quick && Math.abs(dx) >= MIN_DX && Math.abs(dx) >= 2 * Math.abs(dy)))) {
        dragging = false;
        go(to, dx);
      } else settle();
    },
    { passive: true },
  );
  document.addEventListener(
    'touchcancel',
    () => {
      start = null;
      settle();
    },
    { passive: true },
  );
}
