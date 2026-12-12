import '../../shared/base';
import '../../shared/game.css';
import './cc.css';
import { COUNTRIES } from '../../data/countries';
import { dayIndex, dayKey, msUntilTomorrow } from '../../shared/daily';
import { load, save } from '../../shared/storage';
import { shareText } from '../../shared/share';
import { haptic } from '../../shared/haptics';
import { reducedMotion } from '../../shared/geo';
import { arrive, miniGlobe } from '../../shared/travel';
import { showGrade } from '../../shared/grades';
import { addTestReset } from '../../shared/testing';
import { watchDayChange, recordDay, readStats, focusQuietly, scrollToTop, showFromTop } from '../../shared/session';
import { loadToday, showLoadError } from '../../shared/bank';
import { countryName } from '../../shared/country-box';

/* ---------- Types & data ---------- */
interface Cat {
  id: string;
  title: string;
  blurb: string;
  unit: string;
  lower?: boolean; // the smallest figure ranks first (air pollution)
  years: string;
  sourceUrl: string;
  n: number; // countries ranked in this category
}
interface Day {
  countries: string[];
  cats: Cat[];
  stats: Record<string, Record<string, [number, number]>>; // country -> category -> [value, rank]
  best: number;
  bestPlan: Record<string, string>; // category -> country
}
interface State {
  fp: string;
  picks: string[]; // category id chosen for each country so far
  cursor: number;
  done: boolean;
  counted: boolean;
}

const flagUrls = import.meta.glob('/node_modules/flag-icons/flags/4x3/*.svg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const flag = (code: string) => flagUrls[`/node_modules/flag-icons/flags/4x3/${code}.svg`] ?? '';

const today = dayIndex();
const todayKey = dayKey();
const puzzleNo = today + 1;
const day = await loadToday<Day>('country-craft').catch((e) => {
  showLoadError(document.getElementById('board'));
  throw e;
});
const { countries, cats } = day;
const ROUNDS = countries.length;
const catById = Object.fromEntries(cats.map((c) => [c.id, c]));
const STATE_KEY = `country-craft:day:${todayKey}`;
const STATS_KEY = 'country-craft:stats';
const FP = countries.join();

/** 100 points for first place in the world, 0 for last. */
const points = (catId: string, code: string) => {
  const c = catById[catId];
  const rank = day.stats[code][catId][1];
  return Math.round((100 * (c.n - rank)) / (c.n - 1));
};
const rankOf = (catId: string, code: string) => day.stats[code][catId][1];

function sanitize(s: State | null): State {
  const fresh: State = { fp: FP, picks: [], cursor: 0, done: false, counted: false };
  if (!s || typeof s !== 'object' || s.fp !== FP || !Array.isArray(s.picks)) return fresh;
  const picks: string[] = [];
  for (const p of s.picks.slice(0, ROUNDS)) {
    if (typeof p !== 'string' || !catById[p] || picks.includes(p)) return fresh;
    picks.push(p);
  }
  const cursor = Math.min(Math.max(0, Number(s.cursor) | 0), ROUNDS - 1, picks.length);
  return { fp: FP, picks, cursor, done: s.done === true && picks.length === ROUNDS, counted: s.counted === true };
}
const state = sanitize(load<State | null>(STATE_KEY, null));
const persist = () => save(STATE_KEY, state);
const score = () => state.picks.reduce((n, cat, i) => n + points(cat, countries[i]), 0);
const pickedBy = (catId: string) => {
  const i = state.picks.indexOf(catId);
  return i >= 0 ? countries[i] : null;
};

/* ---------- Figures, written the way people say them ---------- */
const big = new Intl.NumberFormat('en', { notation: 'compact', compactDisplay: 'long', maximumFractionDigits: 1 });
/** "2025-2025" reads as "2025"; a real range gets an en dash. */
function yearsText(years: string): string {
  const [a, b] = years.split(/[-–]/);
  return !b || a === b ? a : `${a}–${b}`;
}

function figure(cat: Cat, value: number): string {
  switch (cat.unit) {
    case 'km²':
      return `${value >= 1e6 ? big.format(value) : Math.round(value).toLocaleString('en')} km²`;
    case 'people':
      return `${big.format(value)} people`;
    case 'US$':
      return `$${big.format(value)}`;
    case '%': // clean power
      return `${Math.round(value)}% renewable`;
    case '% forest':
      return `${value < 10 ? value.toFixed(1) : Math.round(value)}% forest`;
    case 'µg/m³':
      return `${value.toFixed(1)} µg/m³ PM2.5`;
    case 'km of coast':
      return value === 0 ? 'landlocked' : `${Math.round(value).toLocaleString('en')} km of coast`;
    case 'visitors':
      return `${big.format(value)} visitors`;
    case 'years':
      return `${value.toFixed(1)} years`;
    case 'out of 10':
      return `${value.toFixed(2)} out of 10`;
    default:
      return String(value);
  }
}
const ordinal = (n: number) => `#${n}`;

/* ---------- Elements ---------- */
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const card = $('card');
const catsEl = $('cats');
const afterEl = $('after');
const nextBtn = $<HTMLButtonElement>('next');
const scoreEl = $('score');
const mini = miniGlobe($('mini-globe'));
let busy = false;

$('puzzle-meta').textContent = `No. ${puzzleNo} · ${new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date())}`;

/* ---------- Rendering ---------- */
function renderCard() {
  const i = state.cursor;
  const code = countries[i];
  const chosen = state.picks[i];
  $<HTMLImageElement>('card-flag').src = flag(code);
  $('card-step').textContent = `Country ${i + 1} of ${ROUNDS}`;
  $('card-country').textContent = countryName(code);
  scoreEl.textContent = String(score());
  $('prompt').textContent = chosen ? 'Here is where it ranks in every category still open.' : 'Where does this country rank best?';

  catsEl.replaceChildren(
    ...cats.map((cat) => {
      const li = document.createElement('li');
      const owner = pickedBy(cat.id);
      const isMine = chosen === cat.id;
      const filledEarlier = owner && !isMine;
      const el = document.createElement(chosen || filledEarlier ? 'div' : 'button');
      el.className = 'cc-cat';
      if (el instanceof HTMLButtonElement) {
        el.type = 'button';
        el.dataset.cat = cat.id;
      }
      const title = document.createElement('span');
      title.className = 'cc-cat-title';
      title.textContent = cat.title;
      const blurb = document.createElement('span');
      blurb.className = 'cc-cat-blurb';
      blurb.textContent = cat.blurb;
      el.append(title, blurb);

      if (filledEarlier) {
        // Already taken by an earlier country: show who and what it scored.
        el.classList.add('is-filled');
        el.append(slot(owner, points(cat.id, owner)));
      } else if (chosen) {
        // After the pick: this country's world rank in each category that was still open.
        const rank = rankOf(cat.id, code);
        const pts = points(cat.id, code);
        el.classList.add(isMine ? 'is-mine' : 'is-option');
        const r = document.createElement('span');
        r.className = 'cc-rank';
        r.dataset.level = String(levelFor(pts));
        r.textContent = `${ordinal(rank)} · ${pts}`;
        r.setAttribute('aria-label', `Ranked ${rank} of ${cat.n}, ${pts} points`);
        el.append(r);
      }
      li.append(el);
      return li;
    }),
  );

  afterEl.hidden = !chosen;
  if (chosen) {
    const pts = points(chosen, code);
    const cat = catById[chosen];
    const v = $('verdict');
    const val = day.stats[code][chosen][0];
    v.replaceChildren(document.createTextNode(`${ordinal(rankOf(chosen, code))} of ${cat.n} in ${cat.title}: ${figure(cat, val)}.`));
    const tag = document.createElement('span');
    tag.className = 'pts';
    tag.dataset.level = String(levelFor(pts));
    tag.textContent = `+${pts}`;
    v.append(tag);
    nextBtn.textContent = i === ROUNDS - 1 ? 'See your country' : 'Next country';
  }
  syncMini();
}

/** A small flag + name + points, for a category another country already holds. */
function slot(code: string, pts: number) {
  const s = document.createElement('span');
  s.className = 'cc-slot';
  const img = document.createElement('img');
  img.src = flag(code);
  img.alt = '';
  const name = document.createElement('span');
  name.textContent = countryName(code);
  const p = document.createElement('span');
  p.className = 'cc-slot-pts';
  p.textContent = `+${pts}`;
  s.append(img, name, p);
  return s;
}

/** Colour band for points (1 = great, 4 = poor), shared with the other games' chips. */
const levelFor = (pts: number) => (pts >= 80 ? 1 : pts >= 60 ? 2 : pts >= 35 ? 3 : 4);

function syncMini() {
  const dots = countries.flatMap((c, i) => {
    if (i > state.cursor && !state.done) return [];
    const p = COUNTRIES[c];
    if (!p) return [];
    const pick = state.picks[i];
    return [{ lon: p.lon, lat: p.lat, level: pick ? levelFor(points(pick, c)) : 5 }];
  });
  mini.setDots(dots);
  if (!state.done && COUNTRIES[countries[state.cursor]]) mini.focus([COUNTRIES[countries[state.cursor]]]);
}

/* ---------- Actions ---------- */
function choose(catId: string) {
  const i = state.cursor;
  if (busy || state.done || state.picks[i] || pickedBy(catId)) return;
  state.picks[i] = catId;
  persist();
  const pts = points(catId, countries[i]);
  if (pts >= 60) haptic.success();
  else haptic.tap();
  renderCard();
  scoreEl.classList.remove('is-bump');
  void scoreEl.offsetWidth;
  scoreEl.classList.add('is-bump');
  nextBtn.focus({ preventScroll: true });
  showFromTop(card);
}

async function next() {
  if (busy) return;
  haptic.tap();
  if (state.cursor >= ROUNDS - 1) return finish();
  busy = true;
  if (!reducedMotion()) {
    card.classList.add('is-leaving');
    await new Promise((r) => setTimeout(r, 170));
    card.classList.remove('is-leaving');
  }
  state.cursor += 1;
  persist();
  renderCard();
  focusQuietly(card.querySelector('h2'));
  if (!reducedMotion()) {
    card.classList.add('is-entering');
    setTimeout(() => card.classList.remove('is-entering'), 360);
  }
  busy = false;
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

/* ---------- Result ---------- */
function renderResult() {
  const resultBox = $('result');
  const recap = $('recap');
  resultBox.hidden = !state.done;
  recap.hidden = !state.done;
  $('board').hidden = state.done;
  if (!state.done) return;
  const s = score();
  const pct = (100 * s) / day.best;
  showGrade('country-craft', pct, todayKey);
  $('result-title').textContent = pct >= 97 ? 'A perfect nation.' : pct >= 88 ? 'A superpower.' : pct >= 75 ? 'A strong country.' : pct >= 60 ? 'A promising start.' : 'A work in progress.';
  $('result-sub').textContent = s >= day.best ? `You scored ${s}, the best build possible with today's countries.` : `You scored ${s}. The best build possible with today's countries scores ${day.best}.`;

  const st = readStats(STATS_KEY);
  const streak = st.lastDay >= today - 1 ? st.streak : 0;
  const rows: [string, string][] = [
    ['Played', String(st.played)],
    ['Average', st.played ? String(Math.round(st.total / st.played)) : '0'],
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

  // Category by category: your country, and the one the best build would have used.
  const table = document.createElement('ol');
  table.className = 'cc-recap';
  table.setAttribute('role', 'list');
  table.append(
    ...cats.map((cat) => {
      const li = document.createElement('li');
      const head = document.createElement('div');
      head.className = 'cc-recap-head';
      const t = document.createElement('strong');
      t.textContent = cat.title;
      const src = document.createElement('a');
      src.href = cat.sourceUrl;
      src.target = '_blank';
      src.rel = 'noopener noreferrer';
      src.textContent = `Source, ${yearsText(cat.years)}`;
      src.setAttribute('aria-label', `Source for ${cat.title}, figures from ${yearsText(cat.years)}`);
      head.append(t, src);
      const mine = pickedBy(cat.id)!;
      const best = day.bestPlan[cat.id];
      li.append(head, recapRow('Yours', mine, cat), recapRow('Best build', best, cat, mine === best));
      return li;
    }),
  );
  $('recap-body').replaceChildren(table);
  startCountdown();
}

function recapRow(label: string, code: string, cat: Cat, same = false) {
  const row = document.createElement('div');
  row.className = 'cc-recap-row' + (same ? ' is-same' : '');
  const l = document.createElement('span');
  l.className = 'cc-recap-label';
  l.textContent = label;
  const img = document.createElement('img');
  img.src = flag(code);
  img.alt = '';
  const body = document.createElement('span');
  body.className = 'cc-recap-body';
  const name = document.createElement('span');
  name.className = 'cc-recap-name';
  name.textContent = countryName(code);
  const fig = document.createElement('span');
  fig.className = 'cc-recap-fig';
  fig.textContent = `${ordinal(rankOf(cat.id, code))} of ${cat.n} · ${figure(cat, day.stats[code][cat.id][0])}`;
  body.append(name, fig);
  const pts = document.createElement('span');
  pts.className = 'pts';
  const p = points(cat.id, code);
  pts.dataset.level = String(levelFor(p));
  pts.textContent = String(p);
  row.append(l, img, body, pts);
  return row;
}

function shareString(): string {
  const s = score();
  const lines = cats.map((c) => `${c.title} ${ordinal(rankOf(c.id, pickedBy(c.id)!))}`).join(' · ');
  return `Country Craft No. ${puzzleNo} · ${s}/${day.best}\n${lines}\n${location.origin}/games/country-craft`;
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
catsEl.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button.cc-cat');
  if (btn?.dataset.cat) choose(btn.dataset.cat);
});
nextBtn.addEventListener('click', () => void next());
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
void arrive(mini, $('mini-globe'));
watchDayChange(todayKey);
addTestReset('country-craft', STATE_KEY, todayKey);
