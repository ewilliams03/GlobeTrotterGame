import '../shared/base';
import './hub.css';
import { geoOrthographic, geoPath, geoGraticule10, geoInterpolate } from 'd3-geo';
import type { LineString } from 'geojson';
import { getLand, reducedMotion } from '../shared/geo';
import { COUNTRIES } from '../data/countries';
import { haptic } from '../shared/haptics';
import { depart, warm, type Rotation } from '../shared/travel';
import { GAMES, readToday, overall, bandOf, type GameId, type DayResult } from '../shared/grades';
import { betterThan, isSignedIn, history, pastFor, friends, pullToday, isHomeScreenApp, accountsEnabled, me, signedInHint } from '../shared/account';
import { load, save } from '../shared/storage';
import { icon } from '../shared/icons';
import { dayKey } from '../shared/daily';
import { watchDayChange } from '../shared/session';
import { streakNow, addAccountDays, type Streak } from '../shared/streak';
import { reminderControl, reminderState } from '../shared/reminders';
import { traveller, myLook, lookFor } from '../shared/avatar';
import { streakFlame } from '../shared/flame';

/** The streak line in the report card, and a reminder offer while reminders are off. */
function renderStreak(s: Streak = streakNow()) {
  const line = document.getElementById('report-streak');
  if (line) {
    if (s.current >= 1) {
      const head = `${s.current}-day streak`;
      const note = s.playedToday ? `Come back tomorrow to make it ${s.current + 1}.` : 'Play any game today to keep it going.';
      line.replaceChildren(streakFlame(s.current, 44), head, Object.assign(document.createElement('small'), { textContent: note }));
    } else line.replaceChildren(s.best >= 2 ? `Best streak: ${s.best} days. Play any game to start a new one.` : '');
  }
  const slot = document.getElementById('report-remind');
  if (slot && !slot.childElementCount && s.current >= 1 && !['on', 'blocked'].includes(reminderState())) {
    const c = reminderControl('Get a reminder in the evening if you haven\'t played yet.');
    if (c) slot.append(c);
  }
}

/* ---------- Departures-board clock ---------- */
const clock = document.getElementById('clock');
if (clock) {
  const fmt = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });
  const tick = () => (clock.textContent = fmt.format(new Date()));
  tick();
  setInterval(tick, 15_000);
}

// On click, not pointerdown: a finger that lands on a card only to scroll the page shouldn't buzz.
document.querySelectorAll('a.route-link, .hero-actions .btn').forEach((el) => el.addEventListener('click', () => haptic.tap()));

/* ---------- Today's report card (this browser's results, compared with today's players and your history) ---------- */
/** Departures board: each route shows today's grade, or that it's still to play. */
function renderDepartures(results: ReturnType<typeof readToday>) {
  for (const g of GAMES) {
    const status = document.querySelector<HTMLElement>(`.routes a[href="/games/${g.id}"] .route-status`);
    const text = status?.querySelector('.route-status-text');
    if (!status || !text) continue;
    const r = results[g.id];
    status.classList.toggle('is-done', Boolean(r));
    if (r) {
      status.dataset.band = bandOf(r.grade);
      status.title = `${r.pct}% of a perfect game`;
    } else {
      delete status.dataset.band;
      status.removeAttribute('title');
    }
    text.textContent = r ? `Grade ${r.grade}` : 'Not played today';
    setMeta(g.id, '');
  }
}

/** The small line under a game's description: how you did against others, or your usual score. */
function setMeta(game: GameId, text: string) {
  const main = document.querySelector(`.routes a[href="/games/${game}"] .route-main`);
  if (!main) return;
  let meta = main.querySelector<HTMLElement>('.route-meta');
  if (!meta) {
    meta = document.createElement('span');
    meta.className = 'route-meta';
    main.append(meta);
  }
  meta.textContent = text;
}

function renderReport() {
  const results = readToday();
  renderDepartures(results);
  document.getElementById('report-me')?.replaceChildren(traveller(myLook(), 64));
  const total = overall(results);
  const played = Object.keys(results).length;
  const box = document.getElementById('report-overall')!;
  const letter = document.getElementById('report-letter')!;
  const sub = document.getElementById('report-sub')!;
  if (total) {
    box.dataset.band = bandOf(total.grade);
    letter.textContent = total.grade;
    letter.setAttribute('aria-label', `Overall grade ${total.grade}`);
    sub.textContent = played === GAMES.length ? `All ${GAMES.length} games done: ${total.pct}% overall. Come back tomorrow for a new trip.` : `${played} of ${GAMES.length} games played, ${total.pct}% so far.`;
  } else {
    delete box.dataset.band;
    letter.textContent = '–';
    sub.textContent = 'Play any game today and your grades show up here.';
  }
  // With a streak running, the line under it already says to play today.
  sub.hidden = !total && streakNow().current >= 1;
  renderStreak();
  void compare(results, total);
}

/** "Better than X% of today's players" per game, plus your usual scores when signed in. */
let compareRun = 0;
async function compare(results: Partial<Record<GameId, DayResult>>, total: DayResult | null) {
  const run = ++compareRun;
  const played = GAMES.filter((g) => results[g.id]);
  const today = dayKey();
  const signed = await isSignedIn();
  const [ranks, past] = await Promise.all([
    Promise.all(played.map((g) => betterThan(g.id, results[g.id]!.pct))),
    signed ? history().catch(() => []) : Promise.resolve([]),
  ]);
  if (run !== compareRun) return;
  // Days played on other devices count toward the streak too.
  if (past.length) {
    addAccountDays(past.map((s) => s.day));
    renderStreak();
    const sub = document.getElementById('report-sub');
    if (sub && !total) sub.hidden = streakNow().current >= 1;
  }
  played.forEach((g, i) => {
    const mine = pastFor(past, g.id, today);
    setMeta(g.id, `Better than ${ranks[i]}%` + (mine ? ` · your avg ${mine.avg}%` : ''));
  });
  if (signed) {
    for (const g of GAMES) {
      if (results[g.id]) continue;
      const mine = pastFor(past, g.id, today);
      if (mine) setMeta(g.id, `Your avg ${mine.avg}%`);
    }
  }
  const line = document.getElementById('report-compare');
  if (!line) return;
  if (!total || !ranks.length) {
    line.textContent = '';
    return;
  }
  const avgRank = Math.round(ranks.reduce((a, b) => a + b, 0) / ranks.length);
  const parts = [`Better than ${avgRank}% of today's players`];
  // Your usual day: the average of each past day's overall score.
  const byDay = new Map<string, number[]>();
  for (const s of past) if (s.day < today) byDay.set(s.day, [...(byDay.get(s.day) ?? []), s.pct]);
  if (byDay.size) {
    const usual = Math.round([...byDay.values()].reduce((n, d) => n + d.reduce((a, b) => a + b, 0) / d.length, 0) / byDay.size);
    const diff = total.pct - usual;
    parts.push(diff > 0 ? `${diff} points above your usual ${usual}%` : diff < 0 ? `${-diff} points below your usual ${usual}%` : `right on your usual ${usual}%`);
  }
  line.textContent = parts.join(' · ');
}
renderReport();

/** One line about your friends' day, linking to the Friends tab (only signed-in players ask). */
function renderFriendsSection() {
  const text = document.getElementById('friends-text');
  const faces = document.getElementById('friends-faces');
  if (!text || !faces) return;
  if (friendsRun) return;
  friendsRun = isSignedIn()
    .then((signed) => {
      if (signed) showFriends(text, faces);
    })
    .finally(() => (friendsRun = null));
}
let friendsRun: Promise<void> | null = null;
function showFriends(text: HTMLElement, faces: HTMLElement) {
  void friends(dayKey()).then(
    (info) => {
      if (!info.friends.length) {
        text.textContent = 'Invite a friend and compare scores';
        return;
      }
      const played = info.friends.filter((f) => Object.keys(f.today).length);
      const shown = (played.length ? played : info.friends).slice(0, 3);
      faces.replaceChildren(...shown.map((f) => traveller(f.avatar ?? lookFor(f.name), 32)));
      const others = played.length - 1;
      text.textContent = !played.length
        ? 'None of your friends have played yet today'
        : others
          ? `${played[0].name} and ${others} ${others === 1 ? 'other' : 'others'} played today`
          : `${played[0].name} played today`;
    },
    () => {},
  );
}
renderFriendsSection();

/* ---------- Home Screen app: sign in once here ---------- */
// The Home Screen app has its own cookies, separate from Safari, so a player signed in there
// looks signed out here. Say so once, plainly, with a way in (and a way to wave it off).
const APP_SIGNIN_SNOOZE = 'app-signin-snooze';
async function renderAppSignIn() {
  if (!isHomeScreenApp() || document.querySelector('.app-signin-wrap')) return;
  const snoozed = load<number>(APP_SIGNIN_SNOOZE, 0);
  if (snoozed && Date.now() - snoozed < 7 * 86_400_000) return;
  if (signedInHint() || !(await accountsEnabled().catch(() => false))) return;
  // Only when the server really says "signed out" (not when it couldn't be reached).
  const who = await me().catch(() => null);
  if (!who || who.signedIn) return;
  if (document.querySelector('.app-signin-wrap')) return;
  const outer = document.createElement('div');
  outer.className = 'wrap app-signin-wrap';
  const box = document.createElement('aside');
  box.className = 'app-signin';
  box.setAttribute('aria-label', 'Sign in on this app');
  const link = document.createElement('a');
  link.className = 'app-signin-link';
  link.href = '/account';
  const title = document.createElement('span');
  title.className = 'app-signin-title';
  title.append('Sign in once on this app');
  const arrow = document.createElement('span');
  arrow.className = 'app-signin-arrow';
  arrow.setAttribute('aria-hidden', 'true');
  arrow.textContent = ' \u2192';
  title.append(arrow);
  const sub = document.createElement('span');
  sub.className = 'app-signin-sub';
  sub.textContent = 'The Home Screen app keeps its own sign-in, separate from Safari. Your scores and streak follow you.';
  link.append(title, sub);
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'app-signin-close';
  close.setAttribute('aria-label', 'Not now');
  close.append(icon('close', 16));
  close.addEventListener('click', () => {
    save(APP_SIGNIN_SNOOZE, Date.now());
    outer.remove();
  });
  box.append(link, close);
  outer.append(box);
  document.getElementById('report')?.before(outer);
}
void renderAppSignIn();

/** Games played today on other devices (saved to the account) show as played here too. */
async function syncFromAccount() {
  if ((await pullToday(dayKey())) > 0) renderReport();
}
void syncFromAccount();
// The server just confirmed a sign-in this page didn't know about: redraw with the account's data.
window.addEventListener('gg:account', (e) => {
  if (!(e as CustomEvent<boolean>).detail) return;
  document.querySelector('.app-signin-wrap')?.remove();
  renderReport();
  renderFriendsSection();
  void syncFromAccount();
});
// Left open past midnight: start the new day with a fresh report card.
watchDayChange(dayKey());
// Coming back from a game with the back button restores this page from cache: refresh the grades.
window.addEventListener('pageshow', (e) => {
  if (e.persisted) {
    renderReport();
    renderFriendsSection();
    void syncFromAccount();
    if (signedInHint()) document.querySelector('.app-signin-wrap')?.remove();
  }
});

/* ---------- Draggable globe ---------- */
const svg = document.getElementById('globe') as SVGSVGElement | null;
const globe = svg ? drawGlobe(svg) : null;

/* ---------- Travel into a game: the globe zooms in, the game page zooms back out ---------- */
// Delegated, so the report-card links (re-rendered when the page comes back from the cache) travel too.
document.addEventListener('click', (e) => {
  const link = (e.target as Element | null)?.closest?.<HTMLAnchorElement>('a[href^="/games/"]');
  if (!link || !svg || !globe || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  depart(link.getAttribute('href')!, svg, globe.rotation());
});

function drawGlobe(svg: SVGSVGElement) {
  const NS = 'http://www.w3.org/2000/svg';
  const size = 600;
  const projection = geoOrthographic()
    .scale(size / 2 - 8)
    .translate([size / 2, size / 2])
    .clipAngle(90)
    .precision(0.6)
    .rotate([-20, -18, 0]);
  // One decimal is plenty at this size and keeps each frame's path strings short.
  const path = geoPath(projection).digits(1);
  const land = getLand();
  const graticule = geoGraticule10();

  const el = (tag: string, cls: string) => {
    const node = document.createElementNS(NS, tag);
    node.setAttribute('class', cls);
    svg.appendChild(node);
    return node;
  };

  const sphere = el('path', 'globe-sphere');
  const grat = el('path', 'globe-grat');
  const landPath = el('path', 'globe-land');

  // Decorative "flight routes" between capitals, in the route-line colours.
  // Spain isn't in the country table, so add it locally for the decoration.
  const extra: Record<string, [number, number]> = { es: [-3.7, 40.42] };
  const coord = (c: string): [number, number] => extra[c] ?? [COUNTRIES[c].lon, COUNTRIES[c].lat];
  const routes = [
    ['gb', 'jp', '--signal'],
    ['br', 'za', '--route-1'],
    ['us', 'in', '--route-2'],
    ['eg', 'au', '--route-4'],
    ['mx', 'es', '--route-3'],
    ['ke', 'id', '--route-1'],
    ['ar', 'nz', '--route-2'],
  ].map(([a, b, color]) => {
    const interp = geoInterpolate(coord(a), coord(b));
    const line: LineString = { type: 'LineString', coordinates: Array.from({ length: 48 }, (_, i) => interp(i / 47)) };
    const arc = el('path', 'globe-arc');
    arc.setAttribute('stroke', `var(${color})`);
    const stops = [coord(a), coord(b)].map(() => {
      const dot = el('circle', 'globe-stop');
      dot.setAttribute('r', '5');
      dot.setAttribute('fill', `var(${color})`);
      return dot;
    });
    return { line, arc, stops, ends: [coord(a), coord(b)] as [number, number][] };
  });

  const rim = el('path', 'globe-rim');

  const render = () => {
    sphere.setAttribute('d', path({ type: 'Sphere' }) ?? '');
    rim.setAttribute('d', path({ type: 'Sphere' }) ?? '');
    grat.setAttribute('d', path(graticule) ?? '');
    landPath.setAttribute('d', path(land) ?? '');
    const [lambda, phi] = projection.rotate();
    const center: [number, number] = [-lambda, -phi];
    for (const r of routes) {
      r.arc.setAttribute('d', path(r.line) ?? '');
      r.ends.forEach((p, i) => {
        const visible = angularDistance(p, center) < 90;
        const xy = projection(p);
        const dot = r.stops[i];
        if (visible && xy) {
          dot.setAttribute('cx', xy[0].toFixed(1));
          dot.setAttribute('cy', xy[1].toFixed(1));
          dot.setAttribute('opacity', '1');
        } else {
          dot.setAttribute('opacity', '0');
        }
      });
    }
  };

  // Spin: slow idle rotation, drag with pointer capture, release with momentum.
  let velocity = reducedMotion() ? 0 : 0.06; // degrees per ms of longitude
  const idleSpeed = velocity; // reduced-motion visitors get a still globe they can drag
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  let lastT = 0;
  let pointerId: number | null = null;
  let buzzed = false;

  svg.addEventListener('pointerdown', (e) => {
    if (pointerId !== null) return; // ignore extra fingers
    pointerId = e.pointerId;
    dragging = true;
    svg.setPointerCapture(e.pointerId);
    lastX = e.clientX;
    lastY = e.clientY;
    lastT = performance.now();
    velocity = 0;
    buzzed = false;
    svg.closest('.hero-globe')?.setAttribute('data-touched', '');
  });
  svg.addEventListener('pointermove', (e) => {
    if (!dragging || e.pointerId !== pointerId) return;
    const now = performance.now();
    const k = 180 / (svg.getBoundingClientRect().width || size);
    const dx = (e.clientX - lastX) * k;
    const dy = (e.clientY - lastY) * k;
    // Buzz once the globe actually turns (a vertical swipe that scrolls the page never gets here).
    if (!buzzed && Math.abs(dx) > 0.5) {
      buzzed = true;
      haptic.select();
    }
    const [l, p] = projection.rotate();
    projection.rotate([l + dx, Math.max(-60, Math.min(60, p - dy)), 0]);
    velocity = dx / Math.max(1, now - lastT);
    lastX = e.clientX;
    lastY = e.clientY;
    lastT = now;
    render();
  });
  const release = (e: PointerEvent) => {
    if (e.pointerId !== pointerId) return;
    dragging = false;
    pointerId = null;
    wake(); // let the throw's momentum play out
  };
  svg.addEventListener('pointerup', release);
  svg.addEventListener('pointercancel', release);

  let prev = performance.now();
  const frame = (now: number) => {
    const dt = Math.min(48, now - prev);
    prev = now;
    if (!dragging) {
      // Momentum decays smoothly back toward the gentle idle spin.
      velocity += (idleSpeed - velocity) * Math.min(1, dt * 0.0025);
      if (Math.abs(velocity) > 0.0005) {
        const [l, p] = projection.rotate();
        projection.rotate([l + velocity * dt * 0.4, p, 0]);
        render();
      }
    }
    // Nothing left to animate (paused and settled): stop the loop entirely until something wakes it.
    const settled = !dragging && idleSpeed === 0 && Math.abs(velocity) <= 0.0005;
    if (!document.hidden && onScreen && !settled) requestAnimationFrame(frame);
    else running = false;
  };
  render();
  // Only animate while the globe is actually on screen and the tab is visible (saves battery on phones).
  let onScreen = true;
  let running = true;
  const wake = () => {
    if (running || document.hidden || !onScreen) return;
    running = true;
    prev = performance.now();
    requestAnimationFrame(frame);
  };
  new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    wake();
  }).observe(svg);
  requestAnimationFrame(frame);
  document.addEventListener('visibilitychange', () => {
    wake();
  });
  return { rotation: () => projection.rotate() as Rotation };
}

function angularDistance([l1, p1]: [number, number], [l2, p2]: [number, number]): number {
  const r = Math.PI / 180;
  const c = Math.sin(p1 * r) * Math.sin(p2 * r) + Math.cos(p1 * r) * Math.cos(p2 * r) * Math.cos((l1 - l2) * r);
  return Math.acos(Math.max(-1, Math.min(1, c))) / r;
}

/* ---------- Recommendations form: posts to this site's own /api/feedback, which emails it on ---------- */
(() => {
  const form = document.getElementById('ideas-form') as HTMLFormElement | null;
  if (!form) return;
  const status = document.getElementById('ideas-status')!;
  const send = document.getElementById('ideas-send') as HTMLButtonElement;
  const message = document.getElementById('ideas-message') as HTMLTextAreaElement;
  const email = document.getElementById('ideas-email') as HTMLInputElement;
  const opened = performance.now();
  let sending = false;
  class ServerSaid extends Error {}
  const say = (text: string, kind: '' | 'ok' | 'error' = '') => {
    status.textContent = text;
    status.classList.toggle('is-ok', kind === 'ok');
    status.classList.toggle('is-error', kind === 'error');
  };
  // Once they start fixing what the error pointed at, clear it.
  form.addEventListener('input', () => {
    if (status.classList.contains('is-error')) say('');
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = message.value.trim();
    if (text.length < 5) {
      say('Please write a little more first.', 'error');
      message.focus();
      return;
    }
    if (email.value && !email.checkValidity()) {
      say('That email address looks off. You can also leave it blank.', 'error');
      email.focus();
      return;
    }
    if (sending) return; // a second tap or Enter while the first send is in flight
    const data = new FormData(form);
    sending = true;
    send.disabled = true;
    say('Sending…');
    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          game: data.get('game'),
          message: text,
          email: email.value.trim(),
          website: data.get('website'),
          elapsed: Math.round(performance.now() - opened),
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: unknown };
      if (!res.ok) throw new ServerSaid(typeof body.error === 'string' ? body.error : '');
      form.reset();
      haptic.success();
      say('Thank you! Your recommendation is on its way.', 'ok');
    } catch (err) {
      haptic.error();
      // Only the server's own sentences are shown; browser network errors ("Failed to fetch",
      // Safari's "Load failed", Firefox's "NetworkError…") get one friendly line instead.
      const msg = err instanceof ServerSaid && err.message ? err.message : "Couldn't send right now. Please try again in a bit.";
      say(msg, 'error');
    } finally {
      sending = false;
      send.disabled = false;
    }
  });
})();

/* ---------- Warm a game up the moment someone shows interest, so the dive never waits ---------- */
const warmFrom = (e: Event) => {
  const link = (e.target as Element | null)?.closest?.<HTMLAnchorElement>('a[href^="/games/"]');
  if (link) warm(link.getAttribute('href')!);
};
document.addEventListener('pointerover', warmFrom, { passive: true });
document.addEventListener('pointerdown', warmFrom, { passive: true });
document.addEventListener('focusin', warmFrom);
