// Reminders by push notification (home-screen app on iPhone, or the browser on computers and
// Android). Anyone can turn them on; no account needed. Each device is stored by a hash of its
// push address with its time zone, the last day it played and its streak, and (if signed in)
// the account it belongs to.
//   GET  ?a=key           the public key browsers need to subscribe
//   POST ?a=subscribe     { sub, tz, last, streak }  -> { id }
//   POST ?a=played        { id, last, streak }
//   POST ?a=unsubscribe   { id }
//   GET  ?a=remind        Vercel Cron only (Authorization: Bearer CRON_SECRET)
import { createHash, timingSafeEqual } from 'node:crypto';
import { pipeline, redisReady, dayKey, TTL } from './_lib/redis.js';
import { currentUser, sameOrigin, json, readJson, allow, ipKey } from './_lib/auth.js';
import { pushReady, cleanSubscription, sendTo, forget } from './_lib/push.js';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[a-f0-9]{32}$/;
const validTz = (tz) => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: String(tz) });
    return typeof tz === 'string' && tz.length <= 64;
  } catch {
    return false;
  }
};
const localDay = (tz, d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const localHour = (tz, d = new Date()) => Number(new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', hourCycle: 'h23' }).format(d));
const dayBefore = (day) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};
const streakOf = (v) => Math.max(0, Math.min(5000, Math.round(Number(v) || 0)));

const actions = {
  async key() {
    if (!pushReady()) return json(503, { error: 'Reminders are not available yet.' });
    return json(200, { key: process.env.VAPID_PUBLIC_KEY }, { 'cache-control': 'public, max-age=3600' });
  },

  async subscribe(request, body) {
    if (!pushReady()) return json(503, { error: 'Reminders are not available yet.' });
    if (!(await allow('push-sub', ipKey(request), 30, 3600))) return json(429, { error: 'Slow down a little.' });
    const sub = cleanSubscription(body.sub);
    if (!sub) return json(400, { error: "This browser's reminder address didn't look right." });
    const tz = validTz(body.tz) ? body.tz : 'America/New_York';
    const id = createHash('sha256').update(sub.endpoint).digest('hex').slice(0, 32);
    const user = await currentUser(request).catch(() => null);
    const fields = ['sub', JSON.stringify(sub), 'tz', tz, 'streak', streakOf(body.streak), 'created', Date.now()];
    if (DAY.test(String(body.last))) fields.push('last', body.last);
    const cmds = [['HSET', `push:dev:${id}`, ...fields], ['SADD', 'push:devs', id], ['INCR', `d:${dayKey()}:pushon`], ['EXPIRE', `d:${dayKey()}:pushon`, TTL]];
    if (user) cmds.push(['HSET', `push:dev:${id}`, 'uid', user.uid], ['SADD', `acct:push:${user.uid}`, id]);
    await pipeline(cmds);
    return json(200, { ok: true, id });
  },

  async played(request, body) {
    if (!ID.test(String(body.id)) || !DAY.test(String(body.last))) return json(400, { error: 'Bad request.' });
    const [exists] = await pipeline([['EXISTS', `push:dev:${body.id}`]]);
    if (!exists) return json(404, { error: 'Reminders are off on this device.' });
    await pipeline([['HSET', `push:dev:${body.id}`, 'last', body.last, 'streak', streakOf(body.streak)]]);
    return json(200, { ok: true });
  },

  async unsubscribe(request, body) {
    if (!ID.test(String(body.id))) return json(400, { error: 'Bad request.' });
    await forget(body.id);
    return json(200, { ok: true });
  },

  /**
   * Daily streak reminder. Vercel Cron calls this four times a day (every 6 hours); each device
   * is reminded in the run that lands in its own late afternoon or evening (4pm to 10pm), at most
   * once a day, and only if it has a streak going and hasn't played yet today.
   */
  async remind(request) {
    const want = process.env.CRON_SECRET || '';
    const got = (request.headers.get('authorization') || '').replace(/^Bearer /, '');
    if (want.length < 16 || got.length !== want.length || !timingSafeEqual(Buffer.from(got), Buffer.from(want))) return json(401, { error: 'Unauthorized.' });
    if (!pushReady()) return json(503, { error: 'Push keys missing.' });
    const [ids = []] = await pipeline([['SMEMBERS', 'push:devs']]);
    const all = ids?.length ? await pipeline(ids.map((id) => ['HMGET', `push:dev:${id}`, 'tz', 'last', 'streak', 'reminded', 'off'])) : [];
    let sent = 0;
    let checked = 0;
    for (const [i, id] of (ids || []).entries()) {
      checked++;
      const [tz, last, streak, reminded, off] = all[i] || [];
      if (!tz || off === 'streak') continue;
      const today = localDay(tz);
      const hour = localHour(tz);
      if (hour < 16 || hour >= 22 || reminded === today || last === today) continue;
      // Alive streak: last played yesterday.
      const n = last === dayBefore(today) ? Number(streak) || 1 : 0;
      if (n < 1) continue;
      const body = n >= 2 ? `Your ${n}-day streak ends at midnight. Today's puzzles take a few minutes.` : "Play one game today to start a streak. Today's puzzles are ready.";
      const ok = await sendTo(id, { title: n >= 2 ? `🔥 Keep your ${n}-day streak` : 'Trotle', body, url: '/?src=push&c=streak', tag: 'streak' });
      if (ok) {
        sent++;
        await pipeline([['HSET', `push:dev:${id}`, 'reminded', today]]);
      }
    }
    await pipeline([['INCRBY', `d:${dayKey()}:pushsent`, sent], ['EXPIRE', `d:${dayKey()}:pushsent`, TTL]]);
    return json(200, { ok: true, checked, sent });
  },
};

const READS = new Set(['key', 'remind']);

async function handle(request, method) {
  if (!redisReady()) return json(503, { error: 'Reminders are not available right now.' });
  const a = new URL(request.url).searchParams.get('a') || '';
  const fn = Object.hasOwn(actions, a) ? actions[a] : null;
  if (!fn) return json(404, { error: 'Unknown action.' });
  try {
    if (method === 'GET') {
      if (!READS.has(a)) return json(405, { error: 'Use POST.' }, { allow: 'POST' });
      return await fn(request, {});
    }
    if (READS.has(a)) return json(405, { error: 'Use GET.' }, { allow: 'GET' });
    if (!sameOrigin(request)) return json(403, { error: 'Please use the site directly.' });
    return await fn(request, (await readJson(request)) ?? {});
  } catch {
    return json(500, { error: 'Something went wrong. Please try again.' });
  }
}

export const GET = (request) => handle(request, 'GET');
export const POST = (request) => handle(request, 'POST');
