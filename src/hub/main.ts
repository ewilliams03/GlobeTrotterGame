import '../shared/base';
import './hub.css';
import { geoOrthographic, geoPath, geoGraticule10, geoInterpolate } from 'd3-geo';
import type { Feature, FeatureCollection, LineString } from 'geojson';
import { getLand, reducedMotion } from '../shared/geo';
import { COUNTRIES } from '../data/countries';
import { haptic } from '../shared/haptics';
import { depart, warm, type Rotation } from '../shared/travel';
import { GAMES, readToday, overall, bandOf, gradeName, topShare, type GameId, type DayResult } from '../shared/grades';
import { betterThan, isSignedIn, history, pullToday, isHomeScreenApp, accountsEnabled, me, signedInHint } from '../shared/account';
import { POPULAR, unplayed } from '../shared/games';
import { load, save } from '../shared/storage';
import { icon } from '../shared/icons';
import { dayKey } from '../shared/daily';
import { watchDayChange } from '../shared/session';
import { streakNow, addAccountDays, type Streak } from '../shared/streak';
import { reminderControl, reminderState } from '../shared/reminders';
import { installCard, onInstallable } from '../shared/install';
import { traveller, myLook } from '../shared/avatar';
import { streakFlame } from '../shared/flame';
import { myPlaces, shapesFor, routeStops, coordOf, angularDistance, type Places } from './places';

/** The streak line in the report card, and a reminder offer while reminders are off. */
function renderStreak(s: Streak = streakNow()) {
  const line = document.getElementById('report-streak');
  if (line) {
    // A big flame and the number beside it; screen readers get the words instead.
    if (s.current >= 1) {
      const n = span('report-streak-n', String(s.current));
      n.setAttribute('aria-hidden', 'true');
      line.replaceChildren(streakFlame(s.current, 54), n, span('visually-hidden', `${s.current}-day streak`));
    }
    else line.replaceChildren();
  }
  // Only say more when the streak needs something from you today.
  const note = document.getElementById('report-note');
  if (note) note.textContent = s.current >= 1 ? (s.playedToday ? '' : 'Play any game today to keep it going.') : s.best >= 2 ? `Best streak: ${s.best} days. Play any game to start a new one.` : '';
  renderNudgeCard();
}
const span = (className: string, textContent: string) => Object.assign(document.createElement('span'), { className, textContent });

/* ---------- One card under the report: get the app (phones), else streak reminders ---------- */
// On a phone that isn't using the Home Screen app yet, the app comes first: on iPhone, reminders
// only work from there anyway. Either card has an X, and stays away for a while once closed.
const REMIND_SNOOZE = 'remind-snooze';
function renderNudgeCard() {
  const slot = document.getElementById('report-remind');
  if (!slot || slot.childElementCount) return;
  const install = installCard();
  if (install) {
    slot.append(install);
    return;
  }
  const snoozedAt = load<number>(REMIND_SNOOZE, 0);
  if (snoozedAt && Date.now() - snoozedAt < 60 * 86_400_000) return;
  if (streakNow().current < 1 || reminderState() !== 'off') return;
  const c = reminderControl("Get a reminder in the evening if you haven't played yet.", { onClose: () => save(REMIND_SNOOZE, Date.now()) });
  if (c) slot.append(c);
}
// Chrome on Android says it can install a moment after the page loads.
onInstallable(() => {
  const slot = document.getElementById('report-remind');
  if (!slot || slot.querySelector('.install')) return;
  const install = installCard();
  if (install) slot.replaceChildren(install);
});

// On click, not pointerdown: a finger that lands on a card only to scroll the page shouldn't buzz.
document.querySelectorAll('a.route-link, .hero-actions .btn').forEach((el) => el.addEventListener('click', () => haptic.tap()));

/* ---------- Today's report card (this browser's results, compared with today's players and your history) ---------- */
/** The list: each game shows its grade once played; the strip and Play now follow along. */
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
    const chip = status.querySelector('.route-grade');
    if (chip) chip.textContent = r ? r.grade : '';
    setMeta(g.id, '');
  }
  // Progress strip, in list order.
  const cells = document.querySelectorAll<HTMLElement>('#today-strip li');
  POPULAR.forEach((g, i) => {
    const r = results[g.id];
    if (!cells[i]) return;
    if (r) cells[i].dataset.band = bandOf(r.grade);
    else delete cells[i].dataset.band;
  });
  const played = Object.keys(results).length;
  const count = document.getElementById('today-count');
  if (count) count.textContent = played ? `${played} of ${GAMES.length} played` : `${GAMES.length} games`;
  // Play now goes straight into the first game in the list still to play today.
  const next = unplayed(results)[0];
  const play = document.getElementById('play-now') as HTMLAnchorElement | null;
  if (play) {
    play.href = next ? `/games/${next.id}` : '#today';
    play.textContent = next ? (played ? 'Play next' : 'Play now') : "Today's scores";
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
  document.getElementById('report-me')?.replaceChildren(traveller(myLook(), 52));
  const total = overall(results);
  const played = Object.keys(results).length;
  const box = document.getElementById('report-overall')!;
  const letter = document.getElementById('report-letter')!;
  const pct = document.getElementById('report-pct')!;
  const sub = document.getElementById('report-sub')!;
  if (total) {
    box.dataset.band = bandOf(total.grade);
    letter.textContent = total.grade;
    // The grade's name, big; the score sits beside the letter.
    sub.replaceChildren(Object.assign(document.createElement('strong'), { className: 'report-name', textContent: gradeName(total.grade) }));
    pct.replaceChildren(`${total.pct}%`, span('visually-hidden', played === GAMES.length ? ' overall' : ' overall so far'));
  } else {
    delete box.dataset.band;
    letter.textContent = '';
    pct.textContent = '';
    emptySub();
  }
  renderStreak();
  void compare(results, total);
}

/** Nothing played today: with a streak running, the line beside the flame says what to do. */
function emptySub() {
  const sub = document.getElementById('report-sub');
  if (sub) sub.textContent = streakNow().current >= 1 ? 'Today’s games are ready.' : 'Play any game and your grades show up here.';
}

/** "Top X% of players" over today's games, plus your usual scores when signed in. */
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
    if (!total) emptySub();
  }
  const line = document.getElementById('report-compare');
  if (!line) return;
  if (!total || !ranks.length) {
    line.textContent = '';
    return;
  }
  const avgRank = Math.round(ranks.reduce((a, b) => a + b, 0) / ranks.length);
  const parts = [`Top ${topShare(avgRank)}% of players`];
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

/** Sign up in the hero is for signed-out visitors only. */
function renderSignup(signed = signedInHint()) {
  const btn = document.getElementById('hero-signup');
  if (btn) btn.hidden = signed;
}
renderSignup();
void isSignedIn().then((signed) => renderSignup(signed), () => {});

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
  renderSignup(true);
  void syncFromAccount();
});
// Left open past midnight: start the new day with a fresh report card.
watchDayChange(dayKey());
// Coming back from a game with the back button restores this page from cache: refresh the grades.
window.addEventListener('pageshow', (e) => {
  if (e.persisted) {
    renderReport();
    renderSignup();
    void syncFromAccount();
    if (signedInHint()) document.querySelector('.app-signin-wrap')?.remove();
  }
});

/* ---------- Draggable globe ---------- */
const svg = document.getElementById('globe') as SVGSVGElement | null;
const globe = svg ? drawGlobe(svg) : null;

/* ---------- Your places on the globe (signed in, from your own profile only) ---------- */
let placesRun = 0;
async function showPlaces(fresh = false) {
  if (!globe) return;
  const run = ++placesRun;
  const places = await myPlaces(fresh).catch(() => null);
  const shapes = places ? await shapesFor([...places.countries, ...(places.fav ? [places.fav] : [])]).catch(() => new Map()) : new Map();
  if (run === placesRun) globe.setPlaces(places, shapes);
}
void showPlaces();
window.addEventListener('gg:account', (e) => void ((e as CustomEvent<boolean>).detail ? showPlaces(true) : globe?.setPlaces(null, new Map())));
// Back from Profile with the back button: the countries may have changed there.
window.addEventListener('pageshow', (e) => e.persisted && void showPlaces(true));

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

  // Your visited countries (shaded) and favourite (warmer), under the route lines. Empty until you have some.
  const mineFill = el('path', 'globe-mine');
  const favFill = el('path', 'globe-mine-fav');

  // Decorative "flight routes" between capitals, in the route-line colours. Your own routes replace them.
  const coord = (c: string): [number, number] => [COUNTRIES[c].lon, COUNTRIES[c].lat];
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
  const decor = [...routes.flatMap((r) => [r.arc, ...r.stops])];

  // Your own lines and marks: route lines between your places, a station dot on each, a pin on your favourite.
  const mineLayer = el('g', 'globe-me');
  let mine: {
    fills: FeatureCollection;
    fav: Feature | null;
    arcs: { line: LineString; arc: SVGElement }[];
    stations: { p: [number, number]; dot: SVGElement }[];
    pin: { p: [number, number]; g: SVGElement } | null;
  } | null = null;

  const rim = el('path', 'globe-rim');

  const render = () => {
    sphere.setAttribute('d', path({ type: 'Sphere' }) ?? '');
    rim.setAttribute('d', path({ type: 'Sphere' }) ?? '');
    grat.setAttribute('d', path(graticule) ?? '');
    landPath.setAttribute('d', path(land) ?? '');
    const [lambda, phi] = projection.rotate();
    const center: [number, number] = [-lambda, -phi];
    const place = (p: [number, number], node: SVGElement, edge = 90) => {
      const xy = angularDistance(p, center) < edge ? projection(p) : null;
      if (xy) node.setAttribute('transform', `translate(${xy[0].toFixed(1)} ${xy[1].toFixed(1)})`);
      node.setAttribute('opacity', xy ? '1' : '0');
    };
    if (mine) {
      mineFill.setAttribute('d', path(mine.fills) ?? '');
      favFill.setAttribute('d', mine.fav ? path(mine.fav) ?? '' : '');
      for (const a of mine.arcs) a.arc.setAttribute('d', path(a.line) ?? '');
      for (const s of mine.stations) place(s.p, s.dot);
      if (mine.pin) place(mine.pin.p, mine.pin.g, 88);
      if (mine.arcs.length) return; // your routes stand in for the decorative ones
    }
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
  let touched = false;
  let steered = false;
  // A gentle turn toward your places when they arrive (cancelled the moment you grab the globe).
  let steer: { from: [number, number]; by: [number, number]; t0: number } | null = null;
  const STEER_MS = 1600;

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
    touched = true;
    steer = null;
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
    if (steer && !dragging) {
      const t = Math.min(1, (now - steer.t0) / STEER_MS);
      const k = easeInOut(t);
      // The idle spin carries on underneath, so the turn blends into it with no stop.
      const drift = idleSpeed * (now - steer.t0) * 0.4;
      projection.rotate([steer.from[0] + steer.by[0] * k + drift, steer.from[1] + steer.by[1] * k, 0]);
      if (t >= 1) steer = null;
      render();
    } else if (!dragging) {
      // Momentum decays smoothly back toward the gentle idle spin.
      velocity += (idleSpeed - velocity) * Math.min(1, dt * 0.0025);
      if (Math.abs(velocity) > 0.0005) {
        const [l, p] = projection.rotate();
        projection.rotate([l + velocity * dt * 0.4, p, 0]);
        render();
      }
    }
    // Nothing left to animate (paused and settled): stop the loop entirely until something wakes it.
    const settled = !dragging && !steer && idleSpeed === 0 && Math.abs(velocity) <= 0.0005;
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
  /** Draw (or clear) your places, then turn the globe gently to face them. */
  function setPlaces(p: Places | null, shapes: Map<string, Feature>) {
    mineLayer.replaceChildren();
    mineFill.removeAttribute('d');
    favFill.removeAttribute('d');
    delete svg.dataset.mineVisited;
    delete svg.dataset.mineFav;
    delete svg.dataset.mineRoutes;
    mine = null;
    if (!p) {
      decor.forEach((n) => n.removeAttribute('display'));
      render();
      return;
    }
    const make = (tag: string, cls: string, parent: Element = mineLayer) => {
      const n = document.createElementNS(NS, tag) as SVGElement;
      n.setAttribute('class', cls);
      parent.append(n);
      return n;
    };
    // Route lines: a short trip through a handful of your places.
    const stops = routeStops(p);
    const colors = ['--signal', '--route-2', '--route-1', '--route-4', '--route-3'];
    const arcs = stops.slice(1).map((c, i) => {
      const interp = geoInterpolate(coordOf(stops[i]), coordOf(c));
      const line: LineString = { type: 'LineString', coordinates: Array.from({ length: 40 }, (_, k) => interp(k / 39)) };
      const arc = make('path', 'globe-arc globe-me-arc');
      arc.setAttribute('stroke', `var(${colors[i % colors.length]})`);
      return { line, arc };
    });
    // Station dots: every place on the route, plus small countries too tiny to shade (capped, to stay tidy).
    const dotted = [...new Set([...stops, ...p.countries.filter((c) => !shapes.has(c))])].filter((c) => c !== p.fav).slice(0, 24);
    const stations = dotted.map((c) => {
      const dot = make('circle', 'globe-station');
      dot.setAttribute('r', '4.6');
      return { p: coordOf(c), dot };
    });
    let pin: { p: [number, number]; g: SVGElement } | null = null;
    if (p.fav) {
      const g = make('g', 'globe-pin');
      make('circle', 'globe-pin-halo', g).setAttribute('r', '11');
      make('path', 'globe-pin-head', g).setAttribute('d', 'M0 0C-2.6-7.6-11-12.4-11-21.5a11 11 0 1 1 22 0C11-12.4 2.6-7.6 0 0Z');
      const eye = make('circle', 'globe-pin-eye', g);
      eye.setAttribute('cy', '-21.5');
      eye.setAttribute('r', '4.2');
      pin = { p: coordOf(p.fav), g };
    }
    const visited = p.countries.filter((c) => c !== p.fav && shapes.has(c)).map((c) => shapes.get(c)!);
    mine = { fills: { type: 'FeatureCollection', features: visited }, fav: (p.fav && shapes.get(p.fav)) || null, arcs, stations, pin };
    decor.forEach((n) => (arcs.length ? n.setAttribute('display', 'none') : n.removeAttribute('display')));
    svg.dataset.mineVisited = String(p.countries.length);
    if (p.fav) svg.dataset.mineFav = p.fav;
    svg.dataset.mineRoutes = String(arcs.length);
    // Bring your favourite (or a place you've been) round to the front, unless you're already turning the globe.
    const face = p.fav ?? stops[0] ?? p.countries[0];
    if (face && !touched && !steered) {
      steered = true;
      const [lon, lat] = coordOf(face);
      const to: [number, number] = [-(lon + 24), -Math.max(-30, Math.min(40, lat * 0.75))];
      const [l, ph] = projection.rotate();
      if (idleSpeed === 0) projection.rotate([to[0], to[1], 0]);
      else steer = { from: [l, ph], by: [wrap180(to[0] - l), to[1] - ph], t0: performance.now() };
    }
    render();
    wake();
  }

  return { rotation: () => projection.rotate() as Rotation, setPlaces };
}

const wrap180 = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180;
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);


/* ---------- Warm a game up the moment someone shows interest, so the dive never waits ---------- */
const warmFrom = (e: Event) => {
  const link = (e.target as Element | null)?.closest?.<HTMLAnchorElement>('a[href^="/games/"]');
  if (link) warm(link.getAttribute('href')!);
};
document.addEventListener('pointerover', warmFrom, { passive: true });
document.addEventListener('pointerdown', warmFrom, { passive: true });
document.addEventListener('focusin', warmFrom);
