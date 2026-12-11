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

/* ---------- Played today on another device? ---------- */
// Signed-in players keep their day across devices: a game finished on the phone shows as played
// on the laptop (and in the home-screen app), with a note on its page that a replay won't count.
import { pullToday } from './account';
import { playedElsewhere, readToday, GAMES, type GameId } from './grades';
import { dayKey } from './daily';
(() => {
  const m = /^\/games\/([a-z-]+)/.exec(location.pathname);
  const game = GAMES.find((g) => g.id === m?.[1])?.id as GameId | undefined;
  if (!game) return;
  const show = () => {
    if (!playedElsewhere(game) || document.querySelector('.played-elsewhere')) return;
    const r = readToday()[game];
    if (!r) return;
    const note = document.createElement('p');
    note.className = 'played-elsewhere';
    note.setAttribute('role', 'status');
    note.textContent = `You already played this today on another device: grade ${r.grade} (${r.pct}%). Play again here for fun; your score stays.`;
    const main = document.querySelector('main');
    const head = main?.querySelector('.game-head');
    if (head) head.after(note);
    else main?.prepend(note);
  };
  show();
  void pullToday(dayKey()).then(show, () => {});
  window.addEventListener('gg:account', (e) => {
    if ((e as CustomEvent<boolean>).detail) void pullToday(dayKey()).then(show, () => {});
  });
})();

