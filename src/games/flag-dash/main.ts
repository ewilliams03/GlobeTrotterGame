import '../../shared/base';
import '../../shared/game.css';
import '../../shared/timed.css';
import './fd.css';
import { COUNTRIES } from '../../data/countries';
import { dayIndex, dayKey, msUntilTomorrow } from '../../shared/daily';
import { load, save } from '../../shared/storage';
import { shareText } from '../../shared/share';
import { haptic } from '../../shared/haptics';
import { arrive, miniGlobe } from '../../shared/travel';
import { showGrade } from '../../shared/grades';
import { addTestReset } from '../../shared/testing';
import { watchDayChange, recordDay, readStats, focusQuietly, scrollToTop } from '../../shared/session';
import { countryBox, countryName } from '../../shared/country-box';
import { didYouMeanText } from '../../shared/spelling';
import { runClock, idleClock } from '../../shared/clock';
import { dailyOrder } from './order';

/* ---------- Rules & data ---------- */
const SECONDS = 45;
// Naming this many flags is a perfect day; the grade scales up to it.
const TARGET = 12;

interface Seen {
  code: string;
  ok: boolean; // false = skipped (or on screen when time ran out)
}
interface State {
  fp: string;
  startedAt: number | null;
  seen: Seen[];
  done: boolean;
  counted: boolean;
}

const flagUrls = import.meta.glob('/node_modules/flag-icons/flags/4x3/*.svg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const flag = (code: string) => flagUrls[`/node_modules/flag-icons/flags/4x3/${code}.svg`] ?? '';

const today = dayIndex();
const todayKey = dayKey();
const puzzleNo = today + 1;
// Every country once, in an order that's the same for everyone today (well-known flags first).
const ORDER = dailyOrder(today);
const FP = ORDER.slice(0, 8).join();
const STATE_KEY = `flag-dash:day:${todayKey}`;
const STATS_KEY = 'flag-dash:stats';

function sanitize(s: State | null): State {
  const fresh: State = { fp: FP, startedAt: null, seen: [], done: false, counted: false };
  if (!s || typeof s !== 'object' || s.fp !== FP || !Array.isArray(s.seen)) return fresh;
  // The flags seen must be today's flags, in today's order.
  const seen = s.seen.filter((x, i) => x && x.code === ORDER[i]).map((x) => ({ code: x.code, ok: x.ok === true }));
  const startedAt = typeof s.startedAt === 'number' && Number.isFinite(s.startedAt) && s.startedAt <= Date.now() ? s.startedAt : null;
  return { fp: FP, startedAt, seen, done: s.done === true || (startedAt !== null && Date.now() - startedAt >= SECONDS * 1000), counted: s.counted === true };
}
const state = sanitize(load<State | null>(STATE_KEY, null));
const persist = () => save(STATE_KEY, state);
const named = () => state.seen.filter((s) => s.ok).length;
const current = () => ORDER[state.seen.length];

/* ---------- Elements ---------- */
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const flagImg = $<HTMLImageElement>('fd-flag');
const readyEl = $('ready');
const guessArea = $('guess-area');
const input = $<HTMLInputElement>('guess-input');
const statusEl = $('status');
const scoreEl = $('score');
const mini = miniGlobe($('mini-globe'));
const clockEl = $('clock');
const fill = $('clock-fill');
const clockText = $('clock-text');
let stopClock: (() => void) | null = null;

$('puzzle-meta').textContent = `No. ${puzzleNo} · ${new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date())}`;

// Fetch the first few flags ahead of time so each one appears the instant it's needed.
function preload(from: number) {
  for (const code of ORDER.slice(from, from + 3)) {
    const img = new Image();
    img.src = flag(code);
  }
}

/* ---------- Rendering ---------- */
function renderFlag() {
  const code = current();
  flagImg.src = flag(code);
  flagImg.alt = 'Flag to name';
  preload(state.seen.length + 1);
}

function bumpScore() {
  scoreEl.textContent = String(named());
  scoreEl.classList.remove('is-bump');
  void scoreEl.offsetWidth;
  scoreEl.classList.add('is-bump');
}

function syncMini() {
  mini.setDots(state.seen.filter((s) => s.ok && COUNTRIES[s.code]).map((s) => ({ lon: COUNTRIES[s.code].lon, lat: COUNTRIES[s.code].lat, level: 1 })));
}

function renderBoard() {
  scoreEl.textContent = String(named());
  const running = state.startedAt !== null && !state.done;
  readyEl.hidden = state.startedAt !== null;
  flagImg.hidden = !running;
  guessArea.hidden = !running;
  if (running) renderFlag();
  else idleClock(fill, clockText, SECONDS);
  syncMini();
}

/* ---------- Actions ---------- */
function start() {
  if (state.startedAt !== null) return;
  haptic.tap();
  state.startedAt = Date.now();
  persist();
  renderBoard();
  // First-timers often sit on a flag they don't know: say once that Skip is there.
  statusEl.textContent = "Type the country's name, or tap Skip.";
  // Focus inside the tap itself, so a phone opens its keyboard straight away.
  input.focus({ preventScroll: true });
  beginClock();
}

function beginClock() {
  if (state.startedAt === null) return;
  stopClock?.();
  stopClock = runClock({ root: clockEl, fill, text: clockText, startedAt: state.startedAt, seconds: SECONDS, onDone: timeUp });
}

function advance(ok: boolean) {
  state.seen.push({ code: current(), ok });
  persist();
  if (ok) {
    haptic.success();
    bumpScore();
    syncMini();
  }
  if (state.seen.length >= ORDER.length) return timeUp();
  renderFlag();
}

function answer(code: string | null, typed: string) {
  if (state.done || state.startedAt === null) return;
  if (code === current()) {
    box.clear();
    statusEl.textContent = '';
    advance(true);
    return;
  }
  // An Enter on an empty box (the name already counted itself) isn't a wrong answer.
  if (typed) haptic.error();
  statusEl.textContent = !typed ? 'Type a country, or skip.' : code ? `Not ${countryName(code)}.` : 'Pick a country from the list.';
  guessArea.classList.remove('is-wrong');
  void guessArea.offsetWidth;
  guessArea.classList.add('is-wrong');
}

function skip() {
  if (state.done || state.startedAt === null) return;
  haptic.tap();
  box.clear();
  statusEl.textContent = `That was ${countryName(current())}.`;
  advance(false);
  input.focus({ preventScroll: true });
}

function timeUp() {
  if (state.done && state.counted) return render();
  stopClock?.();
  state.done = true;
  if (!state.counted) {
    state.counted = true;
    recordDay(STATS_KEY, today, named());
  }
  persist();
  input.blur();
  box.close();
  haptic.success();
  render();
  focusQuietly($('result-title'));
  scrollToTop();
}

const box = countryBox({
  input,
  list: $<HTMLUListElement>('guess-list'),
  onSubmit: answer,
  onSuggest: (codes) => {
    haptic.tap();
    statusEl.textContent = didYouMeanText(codes);
  },
  // A name typed in full counts at once, but only when it's right: a wrong one waits for Enter.
  onTyped: (code) => {
    if (code !== current() || state.done) return false;
    statusEl.textContent = '';
    advance(true);
    return true;
  },
});

/* ---------- Result ---------- */
function renderResult() {
  const resultBox = $('result');
  const recap = $('recap');
  resultBox.hidden = !state.done;
  recap.hidden = !state.done;
  $('board').hidden = state.done;
  if (!state.done) return;
  const n = named();
  showGrade('flag-dash', (100 * n) / TARGET, todayKey);
  $('result-title').textContent = n >= 14 ? 'Flag legend.' : n >= 10 ? 'Quick on the draw.' : n >= 6 ? 'Good dash.' : n >= 1 ? 'Off the mark.' : 'Tough flags today.';
  const skipped = state.seen.filter((s) => !s.ok).length;
  $('result-sub').textContent = `You named ${n} ${n === 1 ? 'flag' : 'flags'} in ${SECONDS} seconds${skipped ? ` and skipped ${skipped}` : ''}.`;

  const st = readStats(STATS_KEY);
  const streak = st.lastDay >= today - 1 ? st.streak : 0;
  const rows: [string, string][] = [
    ['Played', String(st.played)],
    ['Average', st.played ? (st.total / st.played).toFixed(1) : '0'],
    ['Best', String(st.best)],
    ['Game streak', String(streak)],
  ];
  $('stats').replaceChildren(...rows.map(([k, v]) => statRow(k, v)));

  const list = document.createElement('ol');
  list.className = 'fd-recap';
  list.setAttribute('role', 'list');
  list.append(
    ...state.seen.map((s) => {
      const li = document.createElement('li');
      li.className = s.ok ? 'is-ok' : 'is-missed';
      const img = document.createElement('img');
      img.src = flag(s.code);
      img.alt = '';
      const name = document.createElement('span');
      name.textContent = countryName(s.code);
      const mark = document.createElement('span');
      mark.className = 'fd-mark';
      mark.textContent = s.ok ? 'Named' : 'Missed';
      li.append(img, name, mark);
      return li;
    }),
  );
  $('recap-body').replaceChildren(list);
  startCountdown();
}

function statRow(k: string, v: string) {
  const d = document.createElement('div');
  const dt = document.createElement('dt');
  dt.textContent = k;
  const dd = document.createElement('dd');
  dd.textContent = v;
  d.append(dt, dd);
  return d;
}

function shareString(): string {
  const marks = state.seen.map((s) => (s.ok ? '✓' : '·')).join('');
  return `Flag Dash No. ${puzzleNo} · ${named()} flags in ${SECONDS}s\n${marks}\n${location.origin}/games/flag-dash`;
}

let countdownTimer = 0;
function startCountdown() {
  const el = $('countdown');
  const tick = () => {
    const sec = Math.floor(msUntilTomorrow() / 1000);
    el.textContent = [Math.floor(sec / 3600), Math.floor((sec % 3600) / 60), sec % 60].map((n) => String(n).padStart(2, '0')).join(':');
  };
  clearInterval(countdownTimer);
  tick();
  countdownTimer = window.setInterval(tick, 1000);
}

function render() {
  if (!state.done) renderBoard();
  else syncMini();
  renderResult();
}

/* ---------- Events ---------- */
$('start').addEventListener('click', start);
$('skip').addEventListener('click', skip);
let shareMsgTimer = 0;
$('share').addEventListener('click', async () => {
  haptic.tap();
  const res = await shareText(shareString());
  const msg = $('result-msg');
  msg.textContent = res === 'copied' ? 'Result copied. Paste it anywhere.' : res === 'failed' ? "Couldn't share from this browser." : '';
  clearTimeout(shareMsgTimer);
  shareMsgTimer = window.setTimeout(() => (msg.textContent = ''), 2600);
});

/* ---------- Boot ---------- */
if (state.done && !state.counted) timeUp();
else render();
// A dash already under way (the page was reloaded) carries on with the time that's left.
if (state.startedAt !== null && !state.done) beginClock();
else preload(0);
void arrive(mini, $('mini-globe'));
watchDayChange(todayKey);
addTestReset('flag-dash', STATE_KEY, todayKey);
