// Shared page setup: self-hosted fonts (no third-party font requests), base styles, header state.
// move must stay first: it hands saved progress from the old address before anything reads it.
import './move';
import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/instrument-sans';
import '@fontsource-variable/jetbrains-mono';
import './base.css';
import { trackPage } from './analytics';

trackPage();

const header = document.querySelector<HTMLElement>('.site-header');
if (header) {
  const onScroll = () => header.toggleAttribute('data-scrolled', window.scrollY > 4);
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });
}

document.querySelectorAll<HTMLElement>('[data-year]').forEach((el) => {
  el.textContent = String(new Date().getFullYear());
});

import { me } from './account';
import { buildNav } from './nav';
buildNav();

/* ---------- Sound on/off, in the header on every page ---------- */
import { soundOn, setSound, sound } from './sound';
(() => {
  const bar = document.querySelector<HTMLElement>('.site-header .wrap');
  if (!bar || location.pathname.startsWith('/admin')) return;
  const SVG = 'http://www.w3.org/2000/svg';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'sound-toggle';
  button.setAttribute('aria-label', 'Sound effects');
  const draw = () => {
    const on = soundOn();
    button.setAttribute('aria-pressed', String(on));
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '20');
    svg.setAttribute('height', '20');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', `M4 9.5h3.5L12 5.5v13l-4.5-4H4z${on ? 'M15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11' : 'M16 9.5l5 5m0-5-5 5'}`);
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '1.8');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    svg.append(path);
    button.replaceChildren(svg);
  };
  button.addEventListener('click', () => {
    setSound(!soundOn());
    draw();
    // Give the audio a beat to wake before the preview ding.
    if (soundOn()) setTimeout(() => sound.right(), 30);
  });
  draw();
  bar.append(button);
})();

/* ---------- Ask the server once per visit who's signed in ---------- */
// The labels above come from a hint saved in this browser, which can be lost (Safari clears site
// storage after 7 days away, a new home-screen app starts empty). Checking once per visit puts
// the labels right and also renews the 400-day sign-in cookie. Signed-out visitors cost nothing:
// without a cookie the server answers before touching the database.
(() => {
  if (location.pathname.startsWith('/admin') || location.pathname.replace(/\/$/, '') === '/account') return;
  try {
    if (sessionStorage.getItem('gg:me-checked')) return;
    sessionStorage.setItem('gg:me-checked', '1');
  } catch {
    /* storage blocked: check anyway */
  }
  void me().catch(() => {});
})();

/* ---------- Played today on another device? One play a day. ---------- */
// Signed-in players keep their day across devices. A game finished on the phone is done on the
// laptop too (and in the Home Screen app): its page shows that grade instead of the board, so
// nobody plays the same puzzle twice.
import { pullToday, betterThan } from './account';
import { playedElsewhere, readToday, gradeBlock, topShare, GAMES, type GameId } from './grades';
import { dayKey, msUntilTomorrow } from './daily';
(() => {
  const m = /^\/games\/([a-z-]+)/.exec(location.pathname);
  const game = GAMES.find((g) => g.id === m?.[1])?.id as GameId | undefined;
  if (!game) return;
  const lock = () => {
    if (!playedElsewhere(game) || document.getElementById('played-card')) return;
    const r = readToday()[game];
    const main = document.querySelector<HTMLElement>('main.game');
    if (!r || !main) return;
    const card = document.createElement('section');
    card.className = 'result played-card';
    card.id = 'played-card';
    card.setAttribute('aria-labelledby', 'played-title');
    const h = document.createElement('h2');
    h.id = 'played-title';
    h.textContent = 'Already played today';
    const box = document.createElement('div');
    const { rank } = gradeBlock(box, r.pct);
    void betterThan(game, r.pct).then((n) => rank.replaceChildren('Top ', Object.assign(document.createElement('strong'), { textContent: `${topShare(n)}%` }), ' of players today'));
    const note = document.createElement('p');
    note.className = 'played-note';
    const left = document.createElement('time');
    note.append('You played this one on another device today. One play a day: the next puzzle is in ', left, '.');
    const tick = () => {
      const sec = Math.floor(msUntilTomorrow() / 1000);
      left.textContent = [Math.floor(sec / 3600), Math.floor((sec % 3600) / 60), sec % 60].map((n) => String(n).padStart(2, '0')).join(':');
    };
    tick();
    setInterval(tick, 1000);
    const actions = document.createElement('div');
    actions.className = 'result-actions';
    const home = document.querySelector('#result .result-home')?.cloneNode(true) as HTMLElement | undefined;
    if (home) actions.append(home);
    card.append(h, box, note, actions);
    const head = main.querySelector('.game-head');
    if (head) head.after(card);
    else main.prepend(card);
    document.documentElement.classList.add('played-lock');
    void import('./up-next').then((u) => u.upNext(card, game)).catch(() => {});
  };
  let lastPull = 0;
  const sync = () => {
    lastPull = Date.now();
    void pullToday(dayKey()).then(lock, () => {});
  };
  lock();
  sync();
  window.addEventListener('gg:account', (e) => {
    if ((e as CustomEvent<boolean>).detail) sync();
  });
  // A tab left open from before can't be used for a second play: check again on coming back to
  // it (at most once a minute), and when the page is restored from the back/forward cache.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - lastPull > 60_000) sync();
  });
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) sync();
  });
})();

