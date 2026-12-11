// Control: the owner's private room for the agent team. Talk to the assistant (typed or by voice,
// answers read aloud), see every agent on a transit-map org chart, read their latest reports,
// and leave instructions they pick up on their next run. Also a small check-in form for agents
// (/control?checkin) that can't call the API directly, such as Claude Duet in its browser.
import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/instrument-sans';
import '@fontsource-variable/jetbrains-mono';
import '../shared/base.css';
import './control.css';

type State = 'ok' | 'warn' | 'fail' | 'running';
interface Status { state: State; summary: string; report?: string; next?: string; at: string }
interface Order { id: string; text: string; at: string; note?: string; doneAt?: string }
interface Agent {
  id: string; name: string; title: string; line: string; head?: boolean; planned?: boolean; where: string; role: string; schedule: string;
  status: Status | null; log: { state: State; summary: string; at: string }[]; orders: Order[]; done: Order[];
}
interface Line { id: string; name: string; route: number }
interface Team { lines: Line[]; team: Agent[]; setup: { assistant: boolean; agentKey: boolean } }
interface Proposal { agent: string; instruction: string; sent?: boolean; dismissed?: boolean }
interface Msg { role: 'user' | 'assistant' | 'note'; text: string; proposals?: Proposal[] }
interface Stats { summary: { players: number; games: number }; series: { day: string; players: number; games: number; signups?: number }[] }

// For the check-in form, which has no admin key to read the roster with.
const CHECKIN_AGENTS: [string, string][] = [
  ['duet', 'Claude Duet (head of growth)'],
  ['growth-lead', 'Growth engineer'],
  ['qa-reviewer', 'QA reviewer (head of quality)'],
  ['nightly-check', 'Nightly check'],
  ['fact-checker', 'Fact checker'],
  ['question-master', 'Question master (head of content)'],
];
const STATE_WORDS: Record<State, string> = { ok: 'All good', warn: 'Needs you', fail: 'Failed', running: 'Working' };

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const h = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text) n.textContent = text;
  return n;
};
const KEY_STORE = 'gg-admin-key';
const CONVO_STORE = 'gg-control-convo';
const VOICE_STORE = 'gg-control-voice';
const store = {
  get: (k: string, s: Storage = localStorage) => {
    try {
      return s.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string, s: Storage = localStorage) => {
    try {
      s.setItem(k, v);
    } catch {
      /* private mode */
    }
  },
  del: (k: string, s: Storage = localStorage) => {
    try {
      s.removeItem(k);
    } catch {
      /* ignore */
    }
  },
};

let key = '';
let team: Team | null = null;
let openAgent = '';
let convo: Msg[] = [];
let busy = false;
let timer = 0;

/* ---------- time ---------- */
function ago(iso: string) {
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (!Number.isFinite(s)) return '';
  if (s < 90) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86_400) return `${Math.round(s / 3600)} h ago`;
  const d = Math.round(s / 86_400);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}
function tickClock() {
  $('clock').textContent = new Date().toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

/* ---------- api ---------- */
async function api<T>(path: string, init: RequestInit = {}): Promise<{ status: number; body: T & { error?: string } }> {
  const res = await fetch(path, {
    ...init,
    cache: 'no-store',
    headers: { 'content-type': 'application/json', 'x-admin-key': key, ...(init.headers || {}) },
  }).catch(() => null);
  if (!res) return { status: 0, body: { error: 'Offline. Check the connection.' } as T & { error?: string } };
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  return { status: res.status, body };
}

/* ---------- core (the animated assistant mark) ---------- */
type CoreState = 'idle' | 'listening' | 'thinking' | 'speaking';
const CORE_WORDS: Record<CoreState, string> = { idle: 'Ready', listening: 'Listening', thinking: 'Thinking', speaking: 'Speaking. Tap to stop' };
function core(state: CoreState) {
  $('core').dataset.state = state;
  $('core').setAttribute('aria-label', state === 'speaking' ? 'Stop speaking' : state === 'listening' ? 'Stop listening' : 'Talk');
  $('state-label').textContent = CORE_WORDS[state];
}

/* ---------- voice out ---------- */
let voiceOn = store.get(VOICE_STORE) !== 'off';
let unlocked = false;
const synth = 'speechSynthesis' in window ? window.speechSynthesis : null;
function pickVoice() {
  if (!synth) return null;
  const voices = synth.getVoices().filter((v) => /^en(-|_|$)/i.test(v.lang));
  const pref = [/premium|enhanced|neural|natural/i, /^(Ava|Zoe|Evan|Daniel|Samantha|Serena|Karen|Moira)/i, /Google (UK|US) English/i];
  for (const re of pref) {
    const v = voices.find((x) => re.test(x.name));
    if (v) return v;
  }
  return voices.find((v) => v.default) || voices[0] || null;
}
/** iOS only lets a page speak after speech starts inside a tap, so prime it on the first tap. */
function unlockSpeech() {
  if (!synth || unlocked) return;
  const u = new SpeechSynthesisUtterance(' ');
  u.volume = 0;
  synth.speak(u);
  unlocked = true;
}
function speak(text: string, then?: () => void) {
  if (!synth || !voiceOn) return then?.();
  synth.cancel();
  // Chrome cuts long utterances off, so queue sentence by sentence.
  const parts = text.match(/[^.!?]+[.!?]+["')\]]*|[^.!?]+$/g)?.map((s) => s.trim()).filter(Boolean) ?? [text];
  const voice = pickVoice();
  parts.forEach((p, i) => {
    const u = new SpeechSynthesisUtterance(p);
    if (voice) u.voice = voice;
    u.rate = 1.04;
    if (i === 0) u.onstart = () => core('speaking');
    if (i === parts.length - 1) {
      u.onend = () => {
        core('idle');
        then?.();
      };
      u.onerror = () => core('idle');
    }
    synth.speak(u);
  });
}
function stopSpeaking() {
  synth?.cancel();
  core('idle');
}

/* ---------- voice in ---------- */
interface SRResult { isFinal: boolean; 0: { transcript: string } }
interface SREvent { resultIndex: number; results: ArrayLike<SRResult> }
interface SR {
  lang: string; interimResults: boolean; continuous: boolean;
  onresult: ((e: SREvent) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null;
  start(): void; stop(): void; abort(): void;
}
const SRClass = ((window as unknown as { SpeechRecognition?: new () => SR }).SpeechRecognition ||
  (window as unknown as { webkitSpeechRecognition?: new () => SR }).webkitSpeechRecognition) as (new () => SR) | undefined;
let rec: SR | null = null;
let heard = '';
let handsFree = false; // a spoken question gets a spoken answer, then the mic opens again

function listen() {
  stopSpeaking();
  unlockSpeech();
  if (!SRClass) {
    note("This browser can't listen. Type instead, or use dictation (Wispr Flow or your keyboard's mic) in the box.");
    $('say').focus();
    return;
  }
  rec?.abort();
  heard = '';
  rec = new SRClass();
  rec.lang = navigator.language || 'en-US';
  rec.interimResults = true;
  rec.continuous = false;
  rec.onresult = (e) => {
    let text = '';
    for (let i = 0; i < e.results.length; i++) text += e.results[i][0].transcript;
    heard = text.trim();
    $<HTMLTextAreaElement>('say').value = heard;
    grow();
  };
  rec.onerror = (e) => {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') note('The microphone is blocked. Allow it for playtrotle.com in the browser settings, then tap the mic again.');
    handsFree = false;
  };
  rec.onend = () => {
    rec = null;
    $('mic').setAttribute('aria-pressed', 'false');
    if (heard) {
      handsFree = true;
      void send(heard);
    } else {
      handsFree = false;
      if ($('core').dataset.state === 'listening') core('idle');
    }
  };
  try {
    rec.start();
    $('mic').setAttribute('aria-pressed', 'true');
    core('listening');
  } catch {
    core('idle');
  }
}
function stopListening() {
  rec?.stop();
}
function cancelListening() {
  heard = '';
  rec?.abort();
}

/* ---------- conversation ---------- */
function saveConvo() {
  store.set(CONVO_STORE, JSON.stringify(convo.slice(-40)), sessionStorage);
}
function agentName(id: string) {
  return team?.team.find((a) => a.id === id)?.name ?? id;
}
function note(text: string) {
  convo.push({ role: 'note', text });
  saveConvo();
  renderLog();
}
function renderLog() {
  const log = $('log');
  log.replaceChildren();
  if (!convo.length) {
    const empty = h('div', 'ctl-empty');
    empty.append(h('p', 'ctl-empty-title', 'Good to see you.'));
    empty.append(h('p', '', 'Ask how the site is doing, what the team did today, or tell an agent what to do next.'));
    const tries = h('div', 'ctl-tries');
    for (const q of ['How did we do this week?', 'What is the team working on?', 'Which puzzle was hardest lately?']) {
      const b = h('button', 'ctl-try', q);
      b.type = 'button';
      b.addEventListener('click', () => {
        unlockSpeech();
        handsFree = false;
        void send(q);
      });
      tries.append(b);
    }
    empty.append(tries);
    log.append(empty);
    return;
  }
  convo.forEach((m, mi) => {
    const row = h('div', `ctl-msg ctl-${m.role}`);
    if (m.role === 'assistant') row.append(h('span', 'ctl-who', 'Control'));
    row.append(h('p', 'ctl-text', m.text));
    for (const [pi, p] of (m.proposals ?? []).entries()) {
      if (p.dismissed) continue;
      const card = h('div', 'ctl-proposal');
      card.append(h('span', 'ctl-who', `Instruction for ${agentName(p.agent)}`));
      card.append(h('p', '', p.instruction));
      const row2 = h('div', 'ctl-row');
      if (p.sent) {
        row2.append(h('span', 'ctl-sent', `Sent. ${agentName(p.agent)} picks it up on its next run.`));
      } else {
        const send = h('button', 'btn btn-primary ctl-small-btn', 'Send');
        send.type = 'button';
        send.addEventListener('click', async () => {
          send.disabled = true;
          const r = await api<{ order: Order }>('/api/agents?a=order', { method: 'POST', body: JSON.stringify({ agent: p.agent, text: p.instruction }) });
          if (r.status !== 200) {
            send.disabled = false;
            note(r.body.error ?? 'That did not send. Try again.');
            return;
          }
          convo[mi].proposals![pi].sent = true;
          saveConvo();
          renderLog();
          void loadTeam();
        });
        const skip = h('button', 'btn btn-ghost ctl-small-btn', 'Dismiss');
        skip.type = 'button';
        skip.addEventListener('click', () => {
          convo[mi].proposals![pi].dismissed = true;
          saveConvo();
          renderLog();
        });
        row2.append(send, skip);
      }
      card.append(row2);
      row.append(card);
    }
    log.append(row);
  });
  if (busy) {
    const t = h('div', 'ctl-msg ctl-assistant ctl-typing');
    t.append(h('span', 'ctl-who', 'Control'), h('span', 'ctl-dots'));
    log.append(t);
  }
  log.lastElementChild?.scrollIntoView({ block: 'end', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

async function send(text: string) {
  const q = text.trim();
  if (!q || busy) return;
  const say = $<HTMLTextAreaElement>('say');
  say.value = '';
  grow();
  convo.push({ role: 'user', text: q });
  busy = true;
  core('thinking');
  saveConvo();
  renderLog();
  const history = convo.filter((m) => m.role !== 'note').slice(-16).map((m) => ({ role: m.role, text: m.text.slice(0, 3000) }));
  const r = await api<{ reply: string; proposals: Proposal[] }>('/api/agents?a=ask', { method: 'POST', body: JSON.stringify({ messages: history }) });
  busy = false;
  if (r.status === 401) return lockOut();
  if (r.status !== 200 || typeof r.body.reply !== 'string') {
    core('idle');
    handsFree = false;
    note(r.body.error ?? 'Something went wrong. Try again.');
    return;
  }
  convo.push({ role: 'assistant', text: r.body.reply, proposals: r.body.proposals ?? [] });
  saveConvo();
  core('idle');
  renderLog();
  speak(r.body.reply, () => {
    if (handsFree && voiceOn && !(r.body.proposals ?? []).length) listen();
  });
}

function grow() {
  const say = $<HTMLTextAreaElement>('say');
  say.style.height = 'auto';
  say.style.height = `${Math.min(say.scrollHeight, 160)}px`;
}

/* ---------- team map ---------- */
function stationState(a: Agent) {
  if (a.planned) return 'planned';
  return a.status?.state ?? 'none';
}
function renderTeam() {
  if (!team) return;
  const map = $('map');
  map.replaceChildren();
  const hub = h('div', 'ctl-hub');
  hub.append(h('span', 'ctl-hub-dot'), h('span', 'ctl-hub-name', 'You'), h('span', 'ctl-hub-sub', 'Owner'));
  map.append(hub);
  for (const line of team.lines) {
    const row = h('div', `ctl-line route-${line.route}`);
    row.append(h('span', 'ctl-line-name', line.name));
    const ol = h('ol', 'ctl-stations');
    for (const a of team.team.filter((x) => x.line === line.id)) {
      const li = h('li');
      const b = h('button', 'ctl-station');
      b.type = 'button';
      b.dataset.state = stationState(a);
      b.dataset.agent = a.id;
      if (a.head) b.dataset.head = '';
      if (openAgent === a.id) b.setAttribute('aria-current', 'true');
      b.append(h('span', 'ctl-dot'));
      const txt = h('span', 'ctl-st-txt');
      txt.append(h('span', 'ctl-st-name', a.name), h('span', 'ctl-st-title', a.title));
      const when = a.planned ? 'Planned' : a.status ? ago(a.status.at) : 'No report yet';
      txt.append(h('span', 'ctl-st-when', when));
      b.append(txt);
      if (a.orders.length) b.append(h('span', 'ctl-badge', String(a.orders.length)));
      b.setAttribute('aria-label', `${a.name}, ${a.title}. ${a.planned ? 'Planned' : a.status ? `${STATE_WORDS[a.status.state]}, ${ago(a.status.at)}` : 'No report yet'}${a.orders.length ? `, ${a.orders.length} instructions waiting` : ''}`);
      b.addEventListener('click', () => showAgent(a.id));
      li.append(b);
      ol.append(li);
    }
    row.append(ol);
    map.append(row);
  }
  const active = team.team.filter((a) => !a.planned);
  const reporting = active.filter((a) => a.status).length;
  const needs = active.filter((a) => a.status && (a.status.state === 'warn' || a.status.state === 'fail')).length;
  $('team-meta').textContent = `${reporting} of ${active.length} reporting${needs ? ` · ${needs} need${needs === 1 ? 's' : ''} you` : ''}`;
  const notes: string[] = [];
  if (!team.setup.assistant) notes.push('The assistant is off until ANTHROPIC_API_KEY is added in Vercel.');
  if (!team.setup.agentKey) notes.push('Agents can report here once AGENT_KEY is added in Vercel.');
  $('setup-note').hidden = !notes.length;
  $('setup-note').textContent = notes.join(' ');
  if (openAgent) renderDetail();
}

function showAgent(id: string) {
  openAgent = openAgent === id ? '' : id;
  renderTeam();
  renderDetail();
  if (openAgent) $('detail').scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

function renderDetail() {
  const box = $('detail');
  const a = team?.team.find((x) => x.id === openAgent);
  box.hidden = !a;
  box.replaceChildren();
  if (!a) return;
  const line = team!.lines.find((l) => l.id === a.line)!;
  box.className = `ctl-panel ctl-detail route-${line.route}`;
  const head = h('div', 'ctl-panel-head');
  const t = h('div');
  t.append(h('h2', '', a.name), h('p', 'ctl-meta', `${a.title} · ${a.where} · ${a.schedule}`));
  const close = h('button', 'ctl-chip', 'Close');
  close.type = 'button';
  close.addEventListener('click', () => showAgent(a.id));
  head.append(t, close);
  box.append(head, h('p', 'ctl-role', a.role));

  if (a.planned) {
    box.append(h('p', 'ctl-note', 'Not built yet. Ask Control to plan it, or ask Claude Code to build it.'));
    return;
  }
  const st = h('div', 'ctl-report');
  if (a.status) {
    const top = h('p', 'ctl-report-top');
    const pill = h('span', `ctl-pill is-${a.status.state}`, STATE_WORDS[a.status.state]);
    top.append(pill, document.createTextNode(` ${ago(a.status.at)}${a.status.next ? ` · next ${a.status.next}` : ''}`));
    st.append(top, h('p', 'ctl-summary', a.status.summary));
    if (a.status.report) st.append(h('p', 'ctl-report-body', a.status.report));
  } else {
    st.append(h('p', 'ctl-note', 'No report yet. It appears here after the agent\'s next run.'));
  }
  box.append(st);

  if (a.orders.length) {
    box.append(h('h3', 'ctl-h3', 'Waiting for its next run'));
    const ul = h('ul', 'ctl-orders');
    for (const o of a.orders) {
      const li = h('li');
      li.append(h('p', '', o.text), h('span', 'ctl-meta', ago(o.at)));
      const x = h('button', 'ctl-chip', 'Withdraw');
      x.type = 'button';
      x.addEventListener('click', async () => {
        x.disabled = true;
        await api('/api/agents?a=cancel', { method: 'POST', body: JSON.stringify({ agent: a.id, id: o.id }) });
        void loadTeam();
      });
      li.append(x);
      ul.append(li);
    }
    box.append(ul);
  }

  const form = h('form', 'ctl-give');
  const label = h('label', 'ctl-field');
  label.append(h('span', '', `New instruction for ${a.name}`));
  const ta = h('textarea');
  ta.rows = 3;
  ta.maxLength = 1500;
  ta.placeholder = 'Picked up on its next run';
  label.append(ta);
  const btn = h('button', 'btn btn-primary ctl-small-btn', 'Send instruction');
  btn.type = 'submit';
  form.append(label, btn);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!ta.value.trim()) return;
    btn.disabled = true;
    const r = await api('/api/agents?a=order', { method: 'POST', body: JSON.stringify({ agent: a.id, text: ta.value }) });
    btn.disabled = false;
    if (r.status === 200) {
      ta.value = '';
      void loadTeam();
    } else note(r.body.error ?? 'That did not send.');
  });
  box.append(form);

  const hist = [...a.done.map((o) => ({ at: o.doneAt ?? o.at, text: `Done: ${o.text}${o.note ? ` (${o.note})` : ''}` })), ...a.log.slice(1).map((l) => ({ at: l.at, text: `${STATE_WORDS[l.state]}: ${l.summary}` }))]
    .sort((x, y) => Date.parse(y.at) - Date.parse(x.at))
    .slice(0, 6);
  if (hist.length) {
    box.append(h('h3', 'ctl-h3', 'Earlier'));
    const ul = h('ul', 'ctl-history');
    for (const x of hist) {
      const li = h('li');
      li.append(h('span', 'ctl-meta', ago(x.at)), h('span', '', x.text));
      ul.append(li);
    }
    box.append(ul);
  }
}

/* ---------- pulse ---------- */
function renderPulse(s: Stats) {
  const today = s.series[s.series.length - 1];
  const signups = s.series.reduce((a, d) => a + (d.signups ?? 0), 0);
  const kpis = $('kpis');
  kpis.replaceChildren();
  const kpi = (n: number, label: string) => {
    const k = h('div', 'ctl-kpi');
    k.append(h('span', 'ctl-kpi-n', n.toLocaleString()), h('span', 'ctl-kpi-l', label));
    kpis.append(k);
  };
  kpi(today?.players ?? 0, 'Players today');
  kpi(s.summary.players, 'Players, 7 days');
  kpi(s.summary.games, 'Games finished, 7 days');
  kpi(signups, 'New accounts, 7 days');
  const max = Math.max(1, ...s.series.map((d) => d.players));
  const bars = h('div', 'ctl-bars');
  bars.setAttribute('aria-hidden', 'true');
  for (const d of s.series) {
    const b = h('span', 'ctl-day');
    b.style.setProperty('--h', String(Math.max(0.04, d.players / max)));
    b.title = `${d.day}: ${d.players} players`;
    bars.append(b);
  }
  kpis.append(bars);
  $('pulse-meta').textContent = 'Last 7 days';
}

/* ---------- loading + login ---------- */
async function loadTeam(): Promise<{ status: number; error?: string }> {
  const r = await api<Team>('/api/agents?a=team');
  if (r.status === 200) {
    team = r.body;
    renderTeam();
  } else if (team) {
    $('team-meta').textContent = r.body.error ?? 'Could not load the team.';
  }
  return { status: r.status, error: r.body.error };
}
async function loadPulse() {
  const r = await api<Stats>('/api/stats?days=7');
  if (r.status === 200 && r.body.series) renderPulse(r.body);
}
function lockOut() {
  store.del(KEY_STORE, sessionStorage);
  store.del(KEY_STORE);
  key = '';
  team = null;
  openAgent = '';
  convo = [];
  store.del(CONVO_STORE, sessionStorage);
  clearInterval(timer);
  $('room').hidden = true;
  $('bar-actions').hidden = true;
  $('login').hidden = false;
  stopSpeaking();
}
async function open() {
  const r = await loadTeam();
  if (r.status !== 200) {
    const wrong = r.status === 401;
    lockOut();
    $('login-error').textContent = wrong ? 'That key is not right.' : (r.error ?? 'Control could not be reached. Try again in a minute.');
    return;
  }
  $('login').hidden = true;
  $('room').hidden = false;
  $('bar-actions').hidden = false;
  renderLog();
  void loadPulse();
  clearInterval(timer);
  timer = window.setInterval(() => {
    if (document.hidden) return;
    void loadTeam();
    void loadPulse();
  }, 60_000);
}

function setVoiceToggle() {
  const b = $('voice-toggle');
  b.setAttribute('aria-pressed', String(voiceOn));
  b.textContent = voiceOn ? 'Voice on' : 'Voice off';
}

/* ---------- check-in (agents) ---------- */
function setupCheckin() {
  $('checkin').hidden = false;
  const sel = $<HTMLSelectElement>('ci-agent');
  for (const [id, name] of CHECKIN_AGENTS) sel.append(new Option(name, id));
  const msg = $('ci-msg');
  const agentHeaders = () => ({ 'content-type': 'application/json', 'x-agent-key': $<HTMLInputElement>('ci-key').value.trim() });
  $('checkin-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    msg.textContent = 'Sending...';
    const res = await fetch('/api/agents?a=status', {
      method: 'POST',
      headers: agentHeaders(),
      body: JSON.stringify({ agent: sel.value, state: $<HTMLSelectElement>('ci-state').value, summary: $<HTMLInputElement>('ci-summary').value, report: $<HTMLTextAreaElement>('ci-report').value, next: $<HTMLInputElement>('ci-next').value }),
    }).catch(() => null);
    const b = (await res?.json().catch(() => ({}))) as { error?: string } | undefined;
    msg.textContent = res?.ok ? 'Report sent. The owner sees it on Control now.' : (b?.error ?? 'Could not send. Check the connection.');
  });
  const showOrders = async () => {
    const box = $('ci-orders');
    box.replaceChildren();
    const res = await fetch(`/api/agents?a=orders&agent=${encodeURIComponent(sel.value)}`, { headers: agentHeaders(), cache: 'no-store' }).catch(() => null);
    const b = (await res?.json().catch(() => ({}))) as { orders?: Order[]; error?: string } | undefined;
    if (!res?.ok || !b?.orders) {
      msg.textContent = b?.error ?? 'Could not load instructions.';
      return;
    }
    if (!b.orders.length) box.append(h('p', 'ctl-note', 'No instructions waiting.'));
    for (const o of b.orders) {
      const li = h('div', 'ctl-order');
      li.append(h('p', '', o.text), h('span', 'ctl-meta', ago(o.at)));
      const done = h('button', 'btn btn-ghost ctl-small-btn', 'Mark done');
      done.type = 'button';
      done.addEventListener('click', async () => {
        done.disabled = true;
        await fetch('/api/agents?a=done', { method: 'POST', headers: agentHeaders(), body: JSON.stringify({ agent: sel.value, id: o.id }) }).catch(() => null);
        void showOrders();
      });
      li.append(done);
      box.append(li);
    }
  };
  $('ci-orders-btn').addEventListener('click', () => void showOrders());
}

/* ---------- wiring ---------- */
tickClock();
setInterval(tickClock, 30_000);

if (new URLSearchParams(location.search).has('checkin')) {
  setupCheckin();
} else {
  try {
    convo = JSON.parse(store.get(CONVO_STORE, sessionStorage) || '[]') as Msg[];
  } catch {
    convo = [];
  }
  setVoiceToggle();
  $('voice-toggle').addEventListener('click', () => {
    voiceOn = !voiceOn;
    store.set(VOICE_STORE, voiceOn ? 'on' : 'off');
    if (!voiceOn) stopSpeaking();
    setVoiceToggle();
  });
  $('lock').addEventListener('click', lockOut);
  $('login-form').addEventListener('submit', (e) => {
    e.preventDefault();
    key = $<HTMLInputElement>('key').value.trim();
    if (!key) return;
    store.set(KEY_STORE, key, sessionStorage);
    if ($<HTMLInputElement>('remember').checked) store.set(KEY_STORE, key);
    $('login-error').textContent = '';
    void open();
  });
  $('composer').addEventListener('submit', (e) => {
    e.preventDefault();
    unlockSpeech();
    handsFree = false;
    void send($<HTMLTextAreaElement>('say').value);
  });
  $('say').addEventListener('input', grow);
  $('say').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      $<HTMLFormElement>('composer').requestSubmit();
    }
  });
  const toggleVoice = () => {
    const s = $('core').dataset.state;
    if (s === 'speaking') {
      handsFree = false;
      stopSpeaking();
    } else if (s === 'listening') stopListening();
    else if (s === 'idle') listen();
  };
  $('mic').addEventListener('click', toggleVoice);
  $('core').addEventListener('click', toggleVoice);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      handsFree = false;
      cancelListening();
      stopSpeaking();
    }
  });
  if (synth) synth.onvoiceschanged = () => pickVoice();

  key = store.get(KEY_STORE, sessionStorage) || store.get(KEY_STORE) || '';
  if (key) void open();
  else $('login').hidden = false;
}
