import '../../shared/base';
import '../../shared/game.css';
import './ff.css';
import { COUNTRIES } from '../../data/countries';
import { dayIndex, dayKey, msUntilTomorrow } from '../../shared/daily';
import { load, save } from '../../shared/storage';
import { shareText } from '../../shared/share';
import { haptic } from '../../shared/haptics';
import { reducedMotion } from '../../shared/geo';
import { arrive, miniGlobe } from '../../shared/travel';
import { showGrade } from '../../shared/grades';
import { addTestReset } from '../../shared/testing';
import { watchDayChange, recordDay, readStats, focusQuietly, scrollToTop, showFromTop, showWhole } from '../../shared/session';
import { loadToday, showLoadError } from '../../shared/bank';
import { COLOURS, COLOUR_NAME, HEX, SYMBOLS, LAYOUTS, layoutOf, symbolOf, drawFlag, layoutTray, symbolTray, type Colour, type Layout, type Spec } from './shapes';

/* ---------- Model ---------- */
interface Flag {
  code: string;
  name: string;
  spec: Spec;
  sourceUrl: string;
}
interface Attempt {
  spec: Spec;
  score: number | null;
  hinted: boolean;
}
interface State {
  attempts: Attempt[];
  fp?: string; // which puzzle this progress belongs to
  cursor: number;
  done: boolean;
  counted: boolean;
}

/** Plain stripes: the right colours in the wrong direction still score. */
const STRIPES: Layout[] = ['h2', 'h3', 'v2', 'v3', 'h121', 'v121'];
const FREE_HINTS = 3;

const flagUrls = import.meta.glob('/node_modules/flag-icons/flags/4x3/*.svg', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;
const flagUrl = (code: string) => flagUrls[`/node_modules/flag-icons/flags/4x3/${code}.svg`] ?? '';

const today = dayIndex();
const todayKey = dayKey(); // fixed before any await, so a slow load can't straddle midnight
const puzzleNo = today + 1;
const { flags } = await loadToday<{ flags: Flag[] }>('flag-forge').catch((e) => {
  showLoadError(document.getElementById('board'));
  throw e;
});
const ROUNDS = flags.length;
const MAX = ROUNDS * 100;
const STATE_KEY = `flag-forge:day:${todayKey}`;
const FP = flags.map((f) => f.code).join();
const STATS_KEY = 'flag-forge:stats';

const blank = (): Spec => ({ layout: 'v3', colors: [null, null, null], symbol: 'none', symbolColor: null });
function sanitize(s: State | null): State {
  const fresh: State = { attempts: flags.map(() => ({ spec: blank(), score: null, hinted: false })), cursor: 0, done: false, counted: false, fp: FP };
  // Progress saved for a different puzzle (e.g. after the puzzle bank changes) is discarded.
  if (s && s.fp !== FP) return fresh;
  if (!s || !Array.isArray(s.attempts) || s.attempts.length !== ROUNDS) return fresh;
  const colour = (c: unknown) => c === null || COLOURS.includes(c as Colour);
  const ok = s.attempts.every(
    (a) =>
      a?.spec &&
      LAYOUTS.some((l) => l.id === a.spec.layout) &&
      Array.isArray(a.spec.colors) &&
      a.spec.colors.length === layoutOf(a.spec.layout).slots.length &&
      a.spec.colors.every(colour) &&
      SYMBOLS.some((x) => x.id === a.spec.symbol) &&
      colour(a.spec.symbolColor ?? null) &&
      (a.score === null || (typeof a.score === 'number' && a.score >= 0 && a.score <= 100)),
  );
  if (!ok) return fresh;
  for (const a of s.attempts) a.hinted = a.hinted === true;
  s.cursor = Math.min(Math.max(0, s.cursor | 0), ROUNDS - 1);
  s.done = s.done === true && s.attempts.every((a) => a.score !== null);
  s.counted = s.counted === true;
  return s;
}
const state = sanitize(load<State | null>(STATE_KEY, null));
const persist = () => save(STATE_KEY, state);
const hintsUsed = () => state.attempts.filter((a) => a.hinted).length;
const score = () => state.attempts.reduce((n, a) => n + (a.score ?? 0), 0);
const scored = (a: Attempt) => a.score !== null;
let activeSlot = 0;
/** The first colour slot still to fill (or the first slot), so a returning player carries on where they were. */
const firstEmpty = () => Math.max(0, state.attempts[state.cursor].spec.colors.findIndex((c) => !c));

/* ---------- Elements ---------- */
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const NS = 'http://www.w3.org/2000/svg';
const preview = document.getElementById('preview') as unknown as SVGSVGElement;
const card = $('card');
const statusEl = $('status');
const hintBtn = $<HTMLButtonElement>('hint');
const mini = miniGlobe($('mini-globe'));
let busy = false;

$('puzzle-meta').textContent = `No. ${puzzleNo} · ${new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
}).format(new Date())}`;

/* ---------- Scoring ---------- */
interface Check {
  label: string;
  ok: boolean;
  detail: string;
}
function evaluate(target: Spec, guess: Spec): Check[] {
  const checks: Check[] = [];
  const tl = layoutOf(target.layout);
  checks.push({ label: 'Layout', ok: guess.layout === target.layout, detail: tl.label });
  // Stripes in the right order still count when only the direction is wrong (three across for three
  // down, say): the layout check already takes the point for that.
  const striped = (l: Layout) => STRIPES.includes(l);
  const sameSlots =
    guess.layout === target.layout || (striped(guess.layout) && striped(target.layout) && layoutOf(guess.layout).slots.length === tl.slots.length);
  tl.slots.forEach((slot, i) => {
    const want = target.colors[i] as Colour;
    checks.push({ label: `${slot} colour`, ok: sameSlots && guess.colors[i] === want, detail: COLOUR_NAME[want] });
  });
  checks.push({ label: 'Symbol', ok: guess.symbol === target.symbol, detail: symbolOf(target.symbol).label });
  if (symbolOf(target.symbol).coloured && target.symbolColor) {
    checks.push({ label: 'Symbol colour', ok: guess.symbol === target.symbol && guess.symbolColor === target.symbolColor, detail: COLOUR_NAME[target.symbolColor] });
  }
  return checks;
}
const scoreOf = (checks: Check[]) => Math.round((checks.filter((c) => c.ok).length / checks.length) * 100);

/* ---------- Rendering ---------- */
function chip(key: string, label: string, pressed: boolean, onClick: () => void, art?: SVGSVGElement): HTMLButtonElement {
  const b = document.createElement('button');
  b.dataset.key = key;
  b.type = 'button';
  b.className = 'chip-btn';
  b.setAttribute('aria-pressed', String(pressed));
  if (art) b.append(art);
  b.append(document.createTextNode(label));
  b.addEventListener('click', () => {
    haptic.select();
    onClick();
  });
  return b;
}

function layoutIcon(id: Layout): SVGSVGElement {
  const s = document.createElementNS(NS, 'svg') as SVGSVGElement;
  s.setAttribute('width', '28');
  s.setAttribute('height', '21');
  s.setAttribute('viewBox', '0 0 400 300');
  s.setAttribute('aria-hidden', 'true');
  const shades: Colour[] = ['lightblue', 'white', 'blue', 'yellow', 'red'];
  drawFlag(s, { layout: id, colors: shades.slice(0, layoutOf(id).slots.length), symbol: 'none' });
  return s;
}

function swatch(key: string, colour: Colour, pressed: boolean, onClick: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.dataset.key = key;
  b.type = 'button';
  b.className = 'swatch';
  b.dataset.color = colour;
  b.setAttribute('aria-pressed', String(pressed));
  b.setAttribute('aria-label', COLOUR_NAME[colour]);
  b.title = COLOUR_NAME[colour];
  b.addEventListener('click', () => {
    haptic.select();
    onClick();
  });
  return b;
}

function renderTools() {
  // The controls are rebuilt on every change; remember which one had focus and restore it after.
  const focusKey = (document.activeElement as HTMLElement | null)?.dataset?.key;
  const a = state.attempts[state.cursor];
  const spec = a.spec;
  const lay = layoutOf(spec.layout);
  activeSlot = Math.min(activeSlot, lay.slots.length - 1);
  const flag = flags[state.cursor];
  const seed = `${todayKey}:${flag.code}`;

  // Progress saved before an update may hold a choice outside today's tray; keep it pickable.
  const layouts = layoutTray(flag.spec.layout, seed);
  if (!layouts.some((l) => l.id === spec.layout)) layouts.push(layoutOf(spec.layout));
  const symbols = symbolTray(flag.spec.symbol, seed);
  if (!symbols.some((s) => s.id === spec.symbol)) symbols.push(symbolOf(spec.symbol));

  $('layouts').replaceChildren(
    ...layouts.map((l) => {
      const b = chip(`layout-${l.id}`, l.label, spec.layout === l.id, () => {
        if (a.hinted) return;
        spec.layout = l.id;
        spec.colors = Array.from({ length: l.slots.length }, (_, i) => spec.colors[i] ?? null);
        activeSlot = spec.colors.findIndex((c) => !c);
        if (activeSlot < 0) activeSlot = 0;
        update();
      }, layoutIcon(l.id));
      b.disabled = a.hinted && spec.layout !== l.id;
      return b;
    }),
  );

  $('slot-note').textContent = `pick a slot, then a colour`;
  $('slots').replaceChildren(
    ...lay.slots.map((name, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'slot';
      b.dataset.key = `slot-${i}`;
      b.setAttribute('aria-pressed', String(i === activeSlot));
      const dot = document.createElement('i');
      const c = spec.colors[i];
      if (c) dot.style.background = HEX[c];
      b.append(dot, document.createTextNode(name));
      b.setAttribute('aria-label', `${name} colour: ${c ? COLOUR_NAME[c] : 'not set'}`);
      b.addEventListener('click', () => {
        haptic.select();
        activeSlot = i;
        renderTools();
      });
      return b;
    }),
  );
  $('swatches').replaceChildren(
    ...COLOURS.map((c) =>
      swatch(`colour-${c}`, c, spec.colors[activeSlot] === c, () => {
        spec.colors[activeSlot] = c;
        // Move on to the next empty slot automatically.
        const nextEmpty = spec.colors.findIndex((x, i) => !x && i > activeSlot);
        if (nextEmpty >= 0) activeSlot = nextEmpty;
        update();
      }),
    ),
  );

  $('symbols').replaceChildren(
    ...symbols.map((s) =>
      chip(`symbol-${s.id}`, s.label, spec.symbol === s.id, () => {
        spec.symbol = s.id;
        if (!s.coloured) spec.symbolColor = null;
        update();
      }),
    ),
  );
  const sym = symbolOf(spec.symbol);
  $('symbol-colors').replaceChildren(
    ...(sym.coloured
      ? COLOURS.map((c) =>
          swatch(`symcolour-${c}`, c, spec.symbolColor === c, () => {
            spec.symbolColor = c;
            update();
          }),
        )
      : []),
  );
  if (focusKey) $('tools').querySelector<HTMLElement>(`[data-key="${focusKey}"]`)?.focus({ preventScroll: true });
}

function update() {
  persist();
  drawFlag(preview, state.attempts[state.cursor].spec);
  preview.classList.remove('is-pulse');
  void (preview as unknown as HTMLElement).getBoundingClientRect();
  if (!reducedMotion()) preview.classList.add('is-pulse');
  renderTools();
  const spec = state.attempts[state.cursor].spec;
  const missing = spec.colors.filter((c) => !c).length;
  statusEl.textContent = missing
    ? `${missing} colour ${missing === 1 ? 'slot' : 'slots'} still empty.`
    : symbolOf(spec.symbol).coloured && !spec.symbolColor
      ? 'Pick a colour for the symbol.'
      : 'Looks ready. Forge it when you are happy.';
}

function renderTrip() {
  $('trip').replaceChildren(
    ...flags.map((f, i) => {
      const a = state.attempts[i];
      const li = document.createElement('li');
      if (scored(a)) {
        li.className = 'is-done';
        li.dataset.level = a.score! >= 80 ? '1' : a.score! >= 50 ? '3' : '4';
      }
      if (i === state.cursor && !state.done) li.classList.add('is-current');
      const stop = document.createElement('span');
      stop.className = 'stop';
      if (scored(a)) {
        const img = document.createElement('img');
        img.src = flagUrl(f.code);
        img.alt = '';
        stop.append(img);
      } else stop.textContent = String(i + 1);
      const label = document.createElement('span');
      label.className = 'visually-hidden';
      label.textContent = `Flag ${i + 1}: ${f.name}${scored(a) ? `, ${a.score} points` : i === state.cursor ? ', current' : ''}`;
      li.append(stop, label);
      return li;
    }),
  );
}

function renderHint() {
  const left = FREE_HINTS - hintsUsed();
  $('hint-count').textContent = String(left);
  hintBtn.setAttribute('aria-label', `Use a hint. ${left} of ${FREE_HINTS} left.`);
  const a = state.attempts[state.cursor];
  hintBtn.disabled = busy || state.done || scored(a) || a.hinted || left <= 0;
}

function renderCard() {
  const i = state.cursor;
  const f = flags[i];
  const a = state.attempts[i];
  $('card-step').textContent = `Flag ${i + 1} of ${ROUNDS}`;
  $('card-title').textContent = f.name;
  $('score').textContent = String(score());
  drawFlag(preview, a.spec);
  const done = scored(a);
  $('tools').hidden = done;
  $('tool-tabs').hidden = done;
  $('forge-actions').hidden = done;
  $('real').hidden = !done;
  $('after').hidden = !done;
  $('checklist').hidden = !done;
  $('preview-label').textContent = done ? 'Your flag' : 'Your flag (live preview)';
  if (done) renderAfter();
  else {
    renderTools();
    if (!statusEl.textContent) statusEl.textContent = `How does ${f.name}'s flag look? Build it below.`;
  }
  renderHint();
  renderTrip();
  syncMini();
}

function renderAfter() {
  const i = state.cursor;
  const f = flags[i];
  const a = state.attempts[i];
  $<HTMLImageElement>('real-img').src = flagUrl(f.code);
  $<HTMLImageElement>('real-img').alt = `The flag of ${f.name}`;
  const checks = evaluate(f.spec, a.spec);
  $('checklist').replaceChildren(
    ...checks.map((c) => {
      const li = document.createElement('li');
      li.dataset.level = c.ok ? '1' : '4';
      const b = document.createElement('b');
      b.textContent = c.ok ? '✓' : '×';
      b.setAttribute('aria-hidden', 'true');
      const small = document.createElement('small');
      small.textContent = c.detail;
      li.append(b, document.createTextNode(c.label), small);
      li.setAttribute('aria-label', `${c.label}: ${c.ok ? 'correct' : 'wrong'}. Answer: ${c.detail}.`);
      return li;
    }),
  );
  const src = document.createElement('a');
  src.href = f.sourceUrl;
  src.target = '_blank';
  src.rel = 'noopener noreferrer';
  src.textContent = `About the flag of ${f.name}`;
  statusEl.replaceChildren(src);
  const v = $('verdict');
  const pts = document.createElement('span');
  pts.className = 'pts';
  pts.dataset.level = a.score! >= 80 ? '1' : a.score! >= 50 ? '3' : '4';
  pts.textContent = `+${a.score}`;
  const s = a.score!;
  v.replaceChildren(document.createTextNode(s === 100 ? 'Flawless forging.' : s >= 75 ? 'Nearly there.' : s >= 50 ? 'Half right.' : 'Back to the forge.'), pts);
  $('next').textContent = i === ROUNDS - 1 ? 'See your results' : 'Next flag';
}

function syncMini() {
  const dots = flags.flatMap((f, i) => {
    const a = state.attempts[i];
    const c = COUNTRIES[f.code];
    if (!c || (!scored(a) && i !== state.cursor)) return [];
    return [{ lon: c.lon, lat: c.lat, level: scored(a) ? (a.score! >= 80 ? 1 : a.score! >= 50 ? 3 : 4) : 5 }];
  });
  mini.setDots(dots);
  const c = COUNTRIES[flags[state.cursor].code];
  if (c && !state.done) mini.focus([c]);
}

/* ---------- Actions ---------- */
function forge() {
  const i = state.cursor;
  const a = state.attempts[i];
  if (busy || scored(a)) return;
  if (a.spec.colors.some((c) => !c)) {
    statusEl.textContent = 'Fill every colour slot first.';
    haptic.error();
    return;
  }
  if (symbolOf(a.spec.symbol).coloured && !a.spec.symbolColor) {
    statusEl.textContent = 'Pick a colour for the symbol first.';
    haptic.error();
    return;
  }
  a.score = scoreOf(evaluate(flags[i].spec, a.spec));
  persist();
  if (a.score >= 75) haptic.success();
  else haptic.error();
  renderCard();
  const el = $('score');
  el.classList.remove('is-bump');
  void el.offsetWidth;
  el.classList.add('is-bump');
  $('next').focus({ preventScroll: true });
  showWhole(card);
}

function reset() {
  const a = state.attempts[state.cursor];
  if (busy || scored(a)) return;
  haptic.tap();
  const keepLayout = a.hinted ? flags[state.cursor].spec.layout : 'v3';
  a.spec = { layout: keepLayout, colors: Array.from({ length: layoutOf(keepLayout).slots.length }, () => null), symbol: 'none', symbolColor: null };
  activeSlot = 0;
  update();
}

function useHint() {
  const i = state.cursor;
  const a = state.attempts[i];
  if (busy || state.done || scored(a) || a.hinted || hintsUsed() >= FREE_HINTS) return;
  haptic.tap();
  a.hinted = true;
  const target = flags[i].spec.layout;
  if (a.spec.layout !== target) {
    a.spec.layout = target;
    a.spec.colors = Array.from({ length: layoutOf(target).slots.length }, (_, k) => a.spec.colors[k] ?? null);
  }
  activeSlot = firstEmpty();
  update();
  renderHint();
  statusEl.textContent = `Hint: the layout is "${layoutOf(target).label}". It's locked in for you.`;
}

async function next() {
  if (busy) return;
  haptic.tap();
  if (state.cursor >= ROUNDS - 1) {
    finish();
    return;
  }
  busy = true;
  if (!reducedMotion()) {
    card.classList.add('is-leaving');
    await new Promise((r) => setTimeout(r, 170));
    card.classList.remove('is-leaving');
  }
  state.cursor += 1;
  activeSlot = firstEmpty();
  showTool('layout');
  persist();
  busy = false;
  statusEl.textContent = '';
  renderCard();
  focusQuietly(card.querySelector('h2'));
  if (!reducedMotion()) {
    card.classList.add('is-entering');
    setTimeout(() => card.classList.remove('is-entering'), 360);
  }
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
  $('result').hidden = !state.done;
  $('recap').hidden = !state.done;
  $('board').hidden = state.done;
  if (!state.done) return;
  showGrade('flag-forge', (score() / MAX) * 100, todayKey);
  const s = score();
  $('result-title').textContent = s >= 270 ? 'Master vexillologist.' : s >= 200 ? 'Sharp eye.' : s >= 120 ? 'Good trip.' : 'Rough seas.';
  const perfect = state.attempts.filter((a) => a.score === 100).length;
  $('result-sub').textContent = `You scored ${s} out of ${MAX}${perfect ? `, with ${perfect} flawless ${perfect === 1 ? 'flag' : 'flags'}` : ''}.`;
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
  $('recap-list').replaceChildren(
    ...flags.map((f, i) => {
      const a = state.attempts[i];
      const sec = document.createElement('section');
      sec.className = 'recap-flag';
      const pair = document.createElement('div');
      pair.className = 'pair';
      const mine = document.createElementNS(NS, 'svg') as SVGSVGElement;
      mine.setAttribute('viewBox', '0 0 400 300');
      mine.setAttribute('aria-hidden', 'true');
      drawFlag(mine, a.spec);
      const real = document.createElement('img');
      real.src = flagUrl(f.code);
      real.alt = `The flag of ${f.name}`;
      pair.append(mine, real);
      const body = document.createElement('div');
      const h = document.createElement('h3');
      h.textContent = f.name;
      const strong = document.createElement('strong');
      strong.textContent = `+${a.score ?? 0}`;
      body.append(h, strong);
      sec.append(pair, body);
      return sec;
    }),
  );
  startCountdown();
}

/** One round out of 100 as a coloured square and the score, for the share text. */
const roundMark = (s: number) => `${s >= 80 ? '🟩' : s >= 50 ? '🟨' : s > 0 ? '🟧' : '⬛'} ${s}`;

function shareString(): string {
  // Round scores only: naming today's countries would give the puzzle away to anyone who hasn't played.
  const parts = flags.map((_, i) => roundMark(state.attempts[i].score ?? 0)).join(' · ');
  const hints = hintsUsed() ? [`${hintsUsed()} ${hintsUsed() === 1 ? 'hint' : 'hints'} used`] : [];
  return [`Flag Forge No. ${puzzleNo} · ${score()}/${MAX}`, parts, ...hints, `${location.origin}/games/flag-forge`].join('\n');
}

let countdownTimer = 0;
function startCountdown() {
  const out = $('countdown');
  const tick = () => {
    const ms = msUntilTomorrow();
    // The day rollover itself is handled by watchDayChange; here we just stop at zero.
    const sec = Math.floor(ms / 1000);
    out.textContent = [Math.floor(sec / 3600), Math.floor((sec % 3600) / 60), sec % 60].map((n) => String(n).padStart(2, '0')).join(':');
  };
  clearInterval(countdownTimer);
  tick();
  countdownTimer = window.setInterval(tick, 1000);
}

function render() {
  if (!state.done) renderCard();
  else renderTrip();
  renderResult();
}

/* ---------- Events ---------- */
/* ---------- Tool tabs (phones show one tool at a time; laptops show all three and hide the tabs) ---------- */
type Tool = 'layout' | 'colours' | 'symbol';
function showTool(tool: Tool) {
  $('tools').dataset.tab = tool;
  $('tool-tabs').querySelectorAll<HTMLButtonElement>('[role="tab"]').forEach((t) => {
    const on = t.dataset.tab === tool;
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1; // one tab stop for the list; arrow keys move within it
  });
}
// Screen readers hear the tools as tab panels only while the tabs are on screen (phones).
// On a laptop all three tools show at once, so they stay plain labelled groups.
const phoneTools = matchMedia('(max-width: 640px)');
function syncToolPanels() {
  const asTabs = phoneTools.matches;
  $('tools').querySelectorAll<HTMLElement>('.tool').forEach((panel) => {
    if (asTabs) {
      panel.setAttribute('role', 'tabpanel');
      panel.setAttribute('aria-labelledby', `tab-${panel.dataset.tool}`);
    } else {
      panel.removeAttribute('role');
      panel.removeAttribute('aria-labelledby');
    }
  });
}
syncToolPanels();
phoneTools.addEventListener('change', syncToolPanels);
$('tool-tabs').addEventListener('click', (e) => {
  const tab = (e.target as HTMLElement).closest<HTMLButtonElement>('[role="tab"]');
  if (!tab || tab.getAttribute('aria-selected') === 'true') return;
  haptic.select();
  showTool(tab.dataset.tab as Tool);
});
// Arrow keys move between the tabs, as in any tab list.
$('tool-tabs').addEventListener('keydown', (e) => {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  const tabs = [...$('tool-tabs').querySelectorAll<HTMLButtonElement>('[role="tab"]')];
  const at = tabs.findIndex((t) => t.getAttribute('aria-selected') === 'true');
  const to = tabs[(at + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
  showTool(to.dataset.tab as Tool);
  to.focus();
});

$('submit').addEventListener('click', () => {
  haptic.tap();
  forge();
});
$('reset').addEventListener('click', reset);
hintBtn.addEventListener('click', useHint);
$('next').addEventListener('click', () => void next());
$('share').addEventListener('click', async () => {
  haptic.tap();
  const res = await shareText(shareString());
  const msg = $('result-msg');
  msg.textContent = res === 'copied' ? 'Result copied. Paste it anywhere.' : res === 'failed' ? "Couldn't share from this browser." : '';
  setTimeout(() => (msg.textContent = ''), 2600);
});

/* ---------- Boot ---------- */
activeSlot = firstEmpty();
render();
void arrive(mini, $('mini-globe'));
watchDayChange(todayKey);
addTestReset('flag-forge', STATE_KEY, todayKey);
