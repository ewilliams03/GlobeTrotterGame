import '../../shared/base';
import '../../shared/game.css';
import '../../shared/timed.css';
import './cg.css';
import { COUNTRIES } from '../../data/countries';
import { dayIndex, dayKey, msUntilTomorrow } from '../../shared/daily';
import { load, save } from '../../shared/storage';
import { shareText } from '../../shared/share';
import { haptic } from '../../shared/haptics';
import { arrive, miniGlobe } from '../../shared/travel';
import { showGrade } from '../../shared/grades';
import { addTestReset } from '../../shared/testing';
import { watchDayChange, recordDay, readStats, focusQuietly, scrollToTop, showFromTop } from '../../shared/session';
import { loadToday, showLoadError } from '../../shared/bank';
import { countryBox, countryName } from '../../shared/country-box';
import { didYouMeanText } from '../../shared/spelling';
import { runClock, idleClock } from '../../shared/clock';

/* ---------- Rules & data ---------- */
const SECONDS = 30;
interface Topic {
  id: string;
  title: string;
  note?: string;
  sourceUrl: string;
  answers: Record<string, number>; // country -> points (1 = everyone thinks of it, 4 = rare)
}
interface State {
  fp: string;
  round: number;
  startedAt: number | null; // when the current topic's clock started
  found: string[][];
  over: boolean[]; // each topic's time is up
  done: boolean;
  counted: boolean;
}

const flagUrls = import.meta.glob('/node_modules/flag-icons/flags/4x3/*.svg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const flag = (code: string) => flagUrls[`/node_modules/flag-icons/flags/4x3/${code}.svg`] ?? '';

const today = dayIndex();
const todayKey = dayKey();
const puzzleNo = today + 1;
const { topics } = await loadToday<{ topics: Topic[] }>('countrygories').catch((e) => {
  showLoadError(document.getElementById('board'));
  throw e;
});
const ROUNDS = topics.length;
const STATE_KEY = `countrygories:day:${todayKey}`;
const STATS_KEY = 'countrygories:stats';
const FP = topics.map((t) => t.id).join();

const totalOf = (t: Topic) => Object.values(t.answers).reduce((a, b) => a + b, 0);
// A strong 30 seconds: half of what's available, capped at 12 points (about five or six answers).
const targetOf = (t: Topic) => Math.max(4, Math.min(12, Math.round(totalOf(t) / 2)));
const pointsIn = (r: number) => (state.found[r] ?? []).reduce((n, c) => n + (topics[r].answers[c] ?? 0), 0);
const score = () => topics.reduce((n, _, r) => n + pointsIn(r), 0);

function sanitize(s: State | null): State {
  const fresh: State = { fp: FP, round: 0, startedAt: null, found: topics.map(() => []), over: topics.map(() => false), done: false, counted: false };
  if (!s || typeof s !== 'object' || s.fp !== FP || !Array.isArray(s.found) || !Array.isArray(s.over)) return fresh;
  const found = topics.map((t, r) => [...new Set((Array.isArray(s.found[r]) ? s.found[r] : []).filter((c) => typeof c === 'string' && c in t.answers))]);
  const round = Math.min(Math.max(0, Number(s.round) | 0), ROUNDS - 1);
  const over = topics.map((_, r) => r < round || s.over[r] === true);
  const startedAt = typeof s.startedAt === 'number' && Number.isFinite(s.startedAt) && s.startedAt <= Date.now() ? s.startedAt : null;
  if (startedAt !== null && Date.now() - startedAt >= SECONDS * 1000) over[round] = true;
  return { fp: FP, round, startedAt, found, over, done: s.done === true && over.every(Boolean), counted: s.counted === true };
}
const state = sanitize(load<State | null>(STATE_KEY, null));
const persist = () => save(STATE_KEY, state);

/* ---------- Elements ---------- */
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const card = $('card');
const readyEl = $('ready');
const guessArea = $('guess-area');
const input = $<HTMLInputElement>('guess-input');
const statusEl = $('status');
const scoreEl = $('score');
const foundEl = $('found');
const missedEl = $('missed');
const afterEl = $('after');
const nextBtn = $<HTMLButtonElement>('next');
const clockEl = $('clock');
const fill = $('clock-fill');
const clockText = $('clock-text');
const mini = miniGlobe($('mini-globe'));
let stopClock: (() => void) | null = null;

$('puzzle-meta').textContent = `No. ${puzzleNo} · ${new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date())}`;

/* ---------- Rendering ---------- */
function chip(code: string, pts: number, missed = false) {
  const li = document.createElement('li');
  li.className = missed ? 'is-missed' : 'is-found';
  const img = document.createElement('img');
  img.src = flag(code);
  img.alt = '';
  const name = document.createElement('span');
  name.textContent = countryName(code);
  const p = document.createElement('span');
  p.className = 'cg-pts';
  p.dataset.rare = String(pts);
  p.textContent = missed ? String(pts) : `+${pts}`;
  p.setAttribute('aria-label', `${pts} ${pts === 1 ? 'point' : 'points'}`);
  li.append(img, name, p);
  return li;
}

function renderCard() {
  const r = state.round;
  const t = topics[r];
  const running = state.startedAt !== null && !state.over[r];
  const over = state.over[r];
  $('card-step').textContent = `Topic ${r + 1} of ${ROUNDS}`;
  $('topic').textContent = t.title;
  scoreEl.textContent = String(score());
  readyEl.hidden = state.startedAt !== null || over;
  const count = Object.keys(t.answers).length;
  $('ready-sub').textContent = `${count} countries fit. You have ${SECONDS} seconds; rarer answers score more.`;
  guessArea.hidden = !running;
  if (!running && !over) idleClock(fill, clockText, SECONDS);
  if (over) {
    fill.style.transform = 'scaleX(0)';
    clockText.textContent = '0';
    clockEl.classList.remove('is-low');
  }

  const found = state.found[r];
  // Newest first, as they appear while playing.
  foundEl.replaceChildren(...[...found].reverse().map((c) => chip(c, t.answers[c])));
  foundEl.hidden = !found.length && !running;

  missedEl.hidden = !over;
  afterEl.hidden = !over;
  if (over) {
    const missed = Object.keys(t.answers)
      .filter((c) => !found.includes(c))
      .sort((a, b) => t.answers[b] - t.answers[a] || countryName(a).localeCompare(countryName(b)));
    const h = document.createElement('p');
    h.className = 'cg-missed-title';
    h.textContent = missed.length ? `The ${missed.length} you didn't name` : 'You named every one.';
    const list = document.createElement('ul');
    list.className = 'cg-chips';
    list.setAttribute('role', 'list');
    list.append(...missed.map((c) => chip(c, t.answers[c], true)));
    const foot = document.createElement('p');
    foot.className = 'cg-source';
    if (t.note) foot.append(t.note + ' ');
    const a = document.createElement('a');
    a.href = t.sourceUrl;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.textContent = 'Source';
    foot.append(a);
    missedEl.replaceChildren(h, list, foot);

    const pts = pointsIn(r);
    const v = $('verdict');
    v.replaceChildren(document.createTextNode(`${found.length} of ${count} named.`));
    const tag = document.createElement('span');
    tag.className = 'pts';
    tag.dataset.level = String(pts >= targetOf(t) ? 1 : pts >= targetOf(t) / 2 ? 2 : pts > 0 ? 3 : 4);
    tag.textContent = `+${pts}`;
    v.append(tag);
    nextBtn.textContent = r === ROUNDS - 1 ? 'See your results' : 'Next topic';
  }
  syncMini();
}

function syncMini() {
  const dots = state.found.flat().flatMap((c) => (COUNTRIES[c] ? [{ lon: COUNTRIES[c].lon, lat: COUNTRIES[c].lat, level: 1 }] : []));
  mini.setDots(dots);
}

/* ---------- Actions ---------- */
function start() {
  if (state.startedAt !== null || state.done) return;
  haptic.tap();
  state.startedAt = Date.now();
  persist();
  renderCard();
  input.focus({ preventScroll: true });
  beginClock();
}

function beginClock() {
  if (state.startedAt === null) return;
  stopClock?.();
  stopClock = runClock({ root: clockEl, fill, text: clockText, startedAt: state.startedAt, seconds: SECONDS, onDone: roundOver });
}

/** Counts an answer if it fits and is new. Returns whether it counted. */
function take(code: string): boolean {
  const r = state.round;
  const t = topics[r];
  if (!(code in t.answers) || state.found[r].includes(code)) return false;
  state.found[r].push(code);
  persist();
  haptic.success();
  foundEl.hidden = false;
  foundEl.prepend(chip(code, t.answers[code]));
  scoreEl.textContent = String(score());
  scoreEl.classList.remove('is-bump');
  void scoreEl.offsetWidth;
  scoreEl.classList.add('is-bump');
  statusEl.textContent = `${countryName(code)}: +${t.answers[code]}`;
  syncMini();
  return true;
}

function answer(code: string | null, typed: string) {
  const r = state.round;
  if (state.startedAt === null || state.over[r]) return;
  if (code && take(code)) {
    box.clear();
    return;
  }
  // An Enter on an empty box (the name already counted itself) isn't a wrong answer.
  if (typed) haptic.error();
  statusEl.textContent = !typed
    ? 'Type a country.'
    : !code
      ? 'Pick a country from the list.'
      : state.found[r].includes(code)
        ? `You already have ${countryName(code)}.`
        : `${countryName(code)} doesn't fit.`;
  if (code) box.clear();
  guessArea.classList.remove('is-wrong');
  void guessArea.offsetWidth;
  guessArea.classList.add('is-wrong');
}

function roundOver() {
  const r = state.round;
  stopClock?.();
  state.over[r] = true;
  persist();
  input.blur();
  // Half-typed text belongs to this round: the next round starts with an empty box.
  box.clear();
  statusEl.textContent = '';
  haptic.tap();
  renderCard();
  nextBtn.focus({ preventScroll: true });
  showFromTop(card);
}

function next() {
  haptic.tap();
  if (state.round >= ROUNDS - 1) return finish();
  state.round += 1;
  state.startedAt = null;
  persist();
  box.clear();
  renderCard();
  focusQuietly($('topic'));
  showFromTop(card);
}

function finish() {
  state.done = true;
  if (!state.counted) {
    state.counted = true;
    recordDay(STATS_KEY, today, score());
  }
  persist();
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
  // A fitting name typed in full counts at once; anything else waits for Enter.
  onTyped: (code) => (state.startedAt !== null && !state.over[state.round] ? take(code) : false),
});

/* ---------- Result ---------- */
function renderResult() {
  const resultBox = $('result');
  const recap = $('recap');
  resultBox.hidden = !state.done;
  recap.hidden = !state.done;
  $('board').hidden = state.done;
  if (!state.done) return;
  // Each topic counts equally, so one long list can't carry the day.
  const pct = (100 * topics.reduce((n, t, r) => n + Math.min(1, pointsIn(r) / targetOf(t)), 0)) / ROUNDS;
  showGrade('countrygories', pct, todayKey);
  const s = score();
  const n = state.found.flat().length;
  $('result-title').textContent = pct >= 90 ? 'Encyclopedic.' : pct >= 70 ? 'Well travelled.' : pct >= 45 ? 'Good trip.' : 'Plenty left to explore.';
  $('result-sub').textContent = `You named ${n} ${n === 1 ? 'country' : 'countries'} across ${ROUNDS} topics for ${s} points.`;

  const st = readStats(STATS_KEY);
  const streak = st.lastDay >= today - 1 ? st.streak : 0;
  const rows: [string, string][] = [
    ['Played', String(st.played)],
    ['Average', st.played ? (st.total / st.played).toFixed(1) : '0'],
    ['Best', String(st.best)],
    ['Game streak', String(streak)],
  ];
  $('stats').replaceChildren(
    ...rows.map(([k, v]) => {
      const d = document.createElement('div');
      const dt = document.createElement('dt');
      dt.textContent = k;
      const dd = document.createElement('dd');
      dd.textContent = v;
      d.append(dt, dd);
      return d;
    }),
  );

  $('recap-body').replaceChildren(
    ...topics.map((t, r) => {
      const sec = document.createElement('section');
      sec.className = 'cg-recap';
      const h = document.createElement('h3');
      h.textContent = t.title;
      const meta = document.createElement('p');
      meta.className = 'cg-recap-meta';
      meta.textContent = `${state.found[r].length} of ${Object.keys(t.answers).length} named · ${pointsIn(r)} points`;
      const list = document.createElement('ul');
      list.className = 'cg-chips';
      list.setAttribute('role', 'list');
      const codes = Object.keys(t.answers).sort((a, b) => countryName(a).localeCompare(countryName(b)));
      list.append(...codes.map((c) => chip(c, t.answers[c], !state.found[r].includes(c))));
      const src = document.createElement('p');
      src.className = 'cg-source';
      if (t.note) src.append(t.note + ' ');
      const a = document.createElement('a');
      a.href = t.sourceUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = 'Source';
      a.setAttribute('aria-label', `Source for ${t.title}`);
      src.append(a);
      sec.append(h, meta, list, src);
      return sec;
    }),
  );
  startCountdown();
}

function shareString(): string {
  // Counts only, so the topics stay a surprise for friends who haven't played yet.
  const parts = topics.map((_, r) => `${state.found[r].length} named, ${pointsIn(r)} pts`).join(' · ');
  return `Countrygories No. ${puzzleNo} · ${score()} points\n${parts}\n${location.origin}/games/countrygories`;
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
  if (!state.done) renderCard();
  else syncMini();
  renderResult();
}

/* ---------- Events ---------- */
$('start').addEventListener('click', start);
// Start stays disabled in the page until the day's topic is in, so an early tap is never lost.
$<HTMLButtonElement>('start').disabled = false;
nextBtn.addEventListener('click', next);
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
render();
// A topic already under way (the page was reloaded) carries on with the time that's left.
if (state.startedAt !== null && !state.over[state.round] && !state.done) beginClock();
void arrive(mini, $('mini-globe'));
watchDayChange(todayKey);
addTestReset('countrygories', STATE_KEY, todayKey);
