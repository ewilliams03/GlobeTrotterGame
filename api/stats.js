// Private: returns the aggregate analytics for the owner's dashboard. Requires the ADMIN_KEY
// environment variable to be sent in the x-admin-key header. Only counts and averages exist.
import { timingSafeEqual } from 'node:crypto';
import { pipeline, redisReady, dayKey } from './_lib/redis.js';
import { pushReady, vapidProblem } from './_lib/push.js';

const GAMES = ['globe-links', 'fact-or-fib', 'rank-the-world', 'mystery-passport', 'outline-sketch', 'flag-forge', 'flag-dash', 'country-craft', 'countrygories'];
const json = (status, body) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' },
  });

function authorised(request) {
  const want = process.env.ADMIN_KEY || '';
  const got = request.headers.get('x-admin-key') || '';
  const g = Buffer.from(got);
  const w = Buffer.from(want);
  // Compare byte lengths, not string lengths: accented characters are more than one byte.
  if (w.length < 8 || g.length !== w.length) return false;
  return timingSafeEqual(g, w);
}

// Redis hashes come back as [field, value, field, value, ...].
const hashToObj = (arr) => {
  const o = {};
  if (Array.isArray(arr)) for (let i = 0; i < arr.length; i += 2) o[arr[i]] = Number(arr[i + 1]) || 0;
  return o;
};
const addInto = (into, obj) => {
  for (const [k, v] of Object.entries(obj)) into[k] = (into[k] || 0) + v;
  return into;
};

export async function GET(request) {
  if (!authorised(request)) return json(401, { error: 'Wrong or missing key.' });
  if (!redisReady()) return json(503, { error: 'Analytics storage is not connected yet.' });
  const daysWanted = Math.min(Math.max(Number(new URL(request.url).searchParams.get('days')) || 30, 1), 365);
  try {
    return json(200, await collectStats(daysWanted));
  } catch {
    return json(502, { error: 'Could not read analytics storage.' });
  }
}

/** The dashboard's numbers for the last `daysWanted` days (also used by the Control page's assistant). */
export async function collectStats(daysWanted) {
  const days = [];
  for (let i = daysWanted - 1; i >= 0; i--) days.push(dayKey(new Date(Date.now() - i * 86_400_000)));
  // Daylight-saving shifts can repeat a date; keep each once.
  const uniqDays = [...new Set(days)];

  const PER_DAY = ['hll:v', 'hll:p', 'views', 'secs', 'fb', 'pages', 'refs', 'dev', 'fin', 'pct', 'gsecs', 'gsecsn', ...GAMES.map((g) => `grades:${g}`)];
  const cmds = [];
  for (const d of uniqDays) {
    const k = (s) => `d:${d}:${s}`;
    cmds.push(
      ['PFCOUNT', k('hll:v')],
      ['PFCOUNT', k('hll:p')],
      ['GET', k('views')],
      ['GET', k('secs')],
      ['GET', k('fb')],
      ['HGETALL', k('pages')],
      ['HGETALL', k('refs')],
      ['HGETALL', k('dev')],
      ['HGETALL', k('fin')],
      ['HGETALL', k('pct')],
      ['HGETALL', k('gsecs')],
      ['HGETALL', k('gsecsn')],
      ...GAMES.map((g) => ['HGETALL', k(`grades:${g}`)]),
    );
  }
  // Unique visitors across the whole range (a union of the daily counters).
  cmds.push(['PFCOUNT', ...uniqDays.map((d) => `d:${d}:hll:v`)]);
  cmds.push(['PFCOUNT', ...uniqDays.map((d) => `d:${d}:hll:p`)]);
  for (const g of GAMES) cmds.push(['HGETALL', `pz:${g}`]);

  const r = await pipeline(cmds);

  const totals = { pages: {}, refs: {}, dev: {}, fin: {}, pct: {}, gsecs: {}, gsecsn: {}, grades: Object.fromEntries(GAMES.map((g) => [g, {}])) };
  const series = uniqDays.map((d, i) => {
    const o = r.slice(i * PER_DAY.length, (i + 1) * PER_DAY.length);
    const fin = hashToObj(o[8]);
    addInto(totals.pages, hashToObj(o[5]));
    addInto(totals.refs, hashToObj(o[6]));
    addInto(totals.dev, hashToObj(o[7]));
    addInto(totals.fin, fin);
    addInto(totals.pct, hashToObj(o[9]));
    addInto(totals.gsecs, hashToObj(o[10]));
    addInto(totals.gsecsn, hashToObj(o[11]));
    GAMES.forEach((g, gi) => addInto(totals.grades[g], hashToObj(o[12 + gi])));
    return {
      day: d,
      visitors: Number(o[0]) || 0,
      players: Number(o[1]) || 0,
      views: Number(o[2]) || 0,
      secs: Number(o[3]) || 0,
      feedback: Number(o[4]) || 0,
      games: Object.values(fin).reduce((a, b) => a + b, 0),
    };
  });
  const base = uniqDays.length * PER_DAY.length;
  const visitors = Number(r[base]) || 0;
  const players = Number(r[base + 1]) || 0;

  const games = GAMES.map((g, gi) => {
    const n = totals.fin[g] || 0;
    const pz = hashToObj(r[base + 2 + gi]);
    const puzzles = Object.keys(pz)
      .filter((f) => f.endsWith(':n'))
      .map((f) => {
        const no = Number(f.split(':')[0]);
        const count = pz[f];
        return { puzzle: no, plays: count, avg: count ? Math.round(pz[`${no}:sum`] / count) : 0 };
      })
      .filter((p) => p.plays >= 1)
      .sort((a, b) => a.puzzle - b.puzzle);
    return {
      id: g,
      finishes: n,
      avgPct: n ? Math.round((totals.pct[g] || 0) / n) : null,
      avgSecs: totals.gsecsn[g] ? Math.round(totals.gsecs[g] / totals.gsecsn[g]) : null,
      grades: totals.grades[g],
      puzzles,
    };
  });

  // Accounts: totals and daily sign-ups / sign-ins / signed-in players (counts only, never who).
  let accounts = { total: 0, signups: 0, signins: 0, activeSignedIn: 0 };
  try {
    const acc = await pipeline([
      ['SCARD', 'acct:users'],
      ...uniqDays.flatMap((d) => [['GET', `d:${d}:signups`], ['GET', `d:${d}:signins`]]),
      ['PFCOUNT', ...uniqDays.map((d) => `d:${d}:hll:acct`)],
    ]);
    accounts.total = Number(acc[0]) || 0;
    uniqDays.forEach((d, i) => {
      const up = Number(acc[1 + i * 2]) || 0;
      const inn = Number(acc[2 + i * 2]) || 0;
      accounts.signups += up;
      accounts.signins += inn;
      series[i].signups = up;
      series[i].signins = inn;
    });
    accounts.activeSignedIn = Number(acc[acc.length - 1]) || 0;
  } catch {
    /* accounts are optional on the dashboard */
  }

  // Retention tools: reminder sign-ups and sends, email opt-ins and streak emails (counts only).
  // Also push health: sends the push services refused (by reply code, "keys" when our own VAPID
  // keys were refused), the last daily reminder run, a cron call turned away for a bad secret, and
  // what is wrong with the VAPID keys themselves (in words, never the keys).
  let reach = { remindersTurnedOn: 0, remindersSent: 0, streakEmailsSent: 0, devicesWithReminders: 0, emailOptIns: 0, pushFailures: {}, lastReminderRun: null, cronRefused: null, keyProblem: pushReady() ? vapidProblem() : null };
  try {
    const r = await pipeline([
      ...uniqDays.flatMap((d) => [['GET', `d:${d}:pushon`], ['GET', `d:${d}:pushsent`], ['GET', `d:${d}:mailsent`], ['HGETALL', `d:${d}:pushfail`]]),
      ['SCARD', 'push:devs'],
      ['SCARD', 'acct:news'],
      ['GET', 'push:lastrun'],
      ['GET', 'push:cronrefused'],
    ]);
    const parse = (v) => {
      try {
        return v ? JSON.parse(v) : null;
      } catch {
        return null;
      }
    };
    uniqDays.forEach((_, i) => {
      reach.remindersTurnedOn += Number(r[i * 4]) || 0;
      reach.remindersSent += Number(r[i * 4 + 1]) || 0;
      reach.streakEmailsSent += Number(r[i * 4 + 2]) || 0;
      const fails = r[i * 4 + 3];
      addInto(reach.pushFailures, hashToObj(fails));
    });
    const n = uniqDays.length * 4;
    reach.devicesWithReminders = Number(r[n]) || 0;
    reach.emailOptIns = Number(r[n + 1]) || 0;
    reach.lastReminderRun = parse(r[n + 2]);
    reach.cronRefused = parse(r[n + 3]);
  } catch {
    /* optional */
  }

  // Sources: per "source|campaign", new visitors, player-days, sign-ups, and how many came back
  // the next day / within a week (only counting first-visit days old enough to tell).
  let sources = [];
  try {
    const sr = await pipeline(uniqDays.flatMap((d) => [['HGETALL', `d:${d}:new`], ['HGETALL', `d:${d}:srcp`], ['HGETALL', `d:${d}:srcsu`], ['HGETALL', `coh:${d}`]]));
    const today = uniqDays[uniqDays.length - 1];
    const ageOf = (d) => Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${d}T12:00:00Z`)) / 86_400_000);
    const rows = {};
    const row = (tag) => (rows[tag] ??= { newVisitors: 0, playerDays: 0, signups: 0, n1: 0, r1: 0, n7: 0, r7: 0 });
    uniqDays.forEach((d, i) => {
      for (const [tag, v] of Object.entries(hashToObj(sr[i * 4]))) row(tag).newVisitors += v;
      for (const [tag, v] of Object.entries(hashToObj(sr[i * 4 + 1]))) row(tag).playerDays += v;
      for (const [tag, v] of Object.entries(hashToObj(sr[i * 4 + 2]))) row(tag).signups += v;
      const age = ageOf(d);
      for (const [field, v] of Object.entries(hashToObj(sr[i * 4 + 3]))) {
        const cut = field.lastIndexOf('|');
        const tag = field.slice(0, cut);
        const kind = field.slice(cut + 1);
        const r = row(tag);
        if (kind === 'n') {
          if (age >= 3) r.n1 += v;
          if (age >= 9) r.n7 += v;
        } else if (kind === 'r1' && age >= 3) r.r1 += v;
        else if (kind === 'r7' && age >= 9) r.r7 += v;
      }
    });
    const pct = (a, b) => (b ? Math.min(100, Math.round((100 * a) / b)) : null);
    sources = Object.entries(rows)
      .map(([tag, r]) => {
        const [source, campaign] = tag.split('|');
        return { source, campaign, newVisitors: r.newVisitors, playerDays: r.playerDays, signups: r.signups, day1Return: pct(r.r1, r.n1), week1Return: pct(r.r7, r.n7), cohort1: r.n1, cohort7: r.n7 };
      })
      .sort((a, b) => b.newVisitors - a.newVisitors || b.playerDays - a.playerDays)
      .slice(0, 60);
  } catch {
    /* sources are optional on the dashboard */
  }

  const sum = (key) => series.reduce((a, d) => a + d[key], 0);
  return {
    range: { from: uniqDays[0], to: uniqDays[uniqDays.length - 1], days: uniqDays.length },
    summary: {
      visitors,
      players,
      views: sum('views'),
      games: sum('games'),
      feedback: sum('feedback'),
      secs: sum('secs'),
      // Daily visitors summed (a person counted once per day they came), used for per-visit averages.
      visitorDays: sum('visitors'),
    },
    series,
    pages: totals.pages,
    refs: totals.refs,
    devices: totals.dev,
    games,
    accounts,
    reach,
    sources,
  };
}
