// Reminders by push notification (home-screen app on iPhone, or the browser on computers and
// Android). Anyone can turn them on; no account needed. Each device is stored by a hash of its
// push address with its time zone, the last day it played and its streak, and (if signed in)
// the account it belongs to.
//   GET  ?a=key           the public key browsers need to subscribe
//   POST ?a=subscribe     { sub, tz, last, streak }  -> { id }
//   POST ?a=played        { id, last, streak }
//   POST ?a=unsubscribe   { id }
//   POST ?a=test          { id }  -> { sent, status }  one notification now, to show reminders work
//   GET  ?a=remind        Vercel Cron only (Authorization: Bearer CRON_SECRET)
import { createHash, timingSafeEqual } from 'node:crypto';
import { pipeline, redisReady, dayKey, TTL } from './_lib/redis.js';
import { currentUser, sameOrigin, json, readJson, allow, ipKey } from './_lib/auth.js';
import { pushReady, vapidPublicKey, vapidProblem, cleanSubscription, sendResult, forget } from './_lib/push.js';
import { streakEmails, retryNewsSync } from './_lib/mail.js';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[a-f0-9]{32}$/;
// A device that hasn't played or re-subscribed for 60 days is forgotten.
const DEVICE_TTL = 60 * 86_400;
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
    // A key that can't send is never handed out: phones would sign up to it for nothing.
    if (!pushReady() || vapidProblem()) return json(503, { error: 'Reminders are not available yet.' });
    // Short cache: after a key change, phones should see the new key within minutes.
    return json(200, { key: vapidPublicKey() }, { 'cache-control': 'public, max-age=300' });
  },

  async subscribe(request, body) {
    if (!pushReady() || vapidProblem()) return json(503, { error: 'Reminders are not available yet.' });
    if (!(await allow('push-sub', ipKey(request), 30, 3600))) return json(429, { error: 'Slow down a little.' });
    const sub = cleanSubscription(body.sub);
    if (!sub) return json(400, { error: "This browser's reminder address didn't look right." });
    const tz = validTz(body.tz) ? body.tz : 'America/New_York';
    const id = createHash('sha256').update(sub.endpoint).digest('hex').slice(0, 32);
    const user = await currentUser(request).catch(() => null);
    const fields = ['sub', JSON.stringify(sub), 'tz', tz, 'streak', streakOf(body.streak), 'created', Date.now()];
    if (DAY.test(String(body.last))) fields.push('last', body.last);
    // A device belongs to whoever is signed in on it now: unlink it from anyone signed in before
    // (shared iPad, sign-out), so their nudges and reminders stop reaching it.
    const [row] = await pipeline([['HMGET', `push:dev:${id}`, 'uid', 'created']]);
    const [prev, known] = Array.isArray(row) ? row : [];
    const cmds = [['HSET', `push:dev:${id}`, ...fields], ['SADD', 'push:devs', id]];
    // Count a device turning reminders on once, not every sign-in or sign-out that re-links it,
    // nor a phone signing up again after the server's keys changed.
    if (!known && body.renew !== true) cmds.push(['INCR', `d:${dayKey()}:pushon`], ['EXPIRE', `d:${dayKey()}:pushon`, TTL]);
    if (prev && prev !== user?.uid) cmds.push(['SREM', `acct:push:${prev}`, id]);
    if (user) cmds.push(['HSET', `push:dev:${id}`, 'uid', user.uid], ['SADD', `acct:push:${user.uid}`, id]);
    else if (prev) cmds.push(['HDEL', `push:dev:${id}`, 'uid']);
    cmds.push(['EXPIRE', `push:dev:${id}`, DEVICE_TTL]);
    await pipeline(cmds);
    return json(200, { ok: true, id });
  },

  async played(request, body) {
    if (!ID.test(String(body.id)) || !DAY.test(String(body.last))) return json(400, { error: 'Bad request.' });
    const [exists] = await pipeline([['EXISTS', `push:dev:${body.id}`]]);
    if (!exists) return json(404, { error: 'Reminders are off on this device.' });
    await pipeline([['HSET', `push:dev:${body.id}`, 'last', body.last, 'streak', streakOf(body.streak)], ['EXPIRE', `push:dev:${body.id}`, DEVICE_TTL]]);
    return json(200, { ok: true });
  },

  async unsubscribe(request, body) {
    if (!ID.test(String(body.id))) return json(400, { error: 'Bad request.' });
    await forget(body.id);
    return json(200, { ok: true });
  },

  /** A notification right now: sent when reminders are turned on, and from Settings on request. */
  async test(request, body) {
    if (!pushReady()) return json(503, { error: 'Reminders are not available yet.' });
    if (!ID.test(String(body.id))) return json(400, { error: 'Bad request.' });
    const [exists] = await pipeline([['EXISTS', `push:dev:${body.id}`]]);
    if (!Number(exists)) return json(404, { error: 'Reminders are off on this device.' });
    if (!(await allow('push-test', body.id, 5, 3600))) return json(429, { error: "That's enough tests for now. Try again in an hour." });
    const r = await sendResult(body.id, {
      title: 'Reminders are on',
      body: "This is how Trotle reminds you in the evening on days you haven't played.",
      url: '/',
      tag: 'trotle-test',
    });
    return json(200, { sent: r.ok, status: r.status, ...(r.keys ? { keys: true } : {}) });
  },

  /**
   * Daily streak reminder. Vercel Cron calls this four times a day (every 6 hours); each device
   * is reminded in the run that lands in its own late afternoon or evening (4pm to 10pm), at most
   * once a day, and only if it has a streak going and hasn't played yet today.
   */
  async remind(request) {
    const want = process.env.CRON_SECRET || '';
    const m = /^Bearer (.+)$/.exec(request.headers.get('authorization') || '');
    const got = Buffer.from(m ? m[1] : '');
    const exp = Buffer.from(want);
    if (exp.length < 16 || got.length !== exp.length || !timingSafeEqual(got, exp)) {
      // Our own setup problem (no CRON_SECRET, or one too short to accept) is noted for the
      // dashboard, so it doesn't fail in silence. A mismatch is what any outsider sends: not noted.
      if (exp.length < 16 && /vercel-cron/i.test(request.headers.get('user-agent') || '')) {
        const why = !want ? 'CRON_SECRET is not set' : 'CRON_SECRET is under 16 characters';
        console.error(`remind: cron call refused: ${why}`);
        await pipeline([['SET', 'push:cronrefused', JSON.stringify({ at: new Date().toISOString(), why }), 'EX', 7 * 86_400]]).catch(() => {});
      }
      return json(401, { error: 'Unauthorized.' });
    }
    // Push reminders need the VAPID keys; streak emails (below) need MAIL_ADDRESS. Either can run alone.
    const [ids = []] = pushReady() ? await pipeline([['SMEMBERS', 'push:devs']]) : [[]];
    const list = Array.isArray(ids) ? ids : [];
    const all = list.length ? await pipeline(list.map((id) => ['HMGET', `push:dev:${id}`, 'tz', 'last', 'streak', 'reminded', 'off', 'uid'])) : [];
    // Signed-in players may have played on another device: their account knows (see api/_lib/friends.js).
    const uids = [...new Set(all.map((r) => r?.[5]).filter(Boolean))];
    const acct = uids.length ? await pipeline(uids.map((u) => ['HGET', `acct:user:${u}`, 'sday'])) : [];
    const accountDay = new Map(uids.map((u, i) => [u, acct[i]]));
    const gone = [];
    const due = [];
    list.forEach((id, i) => {
      const [tz, last, streak, reminded, off, uid] = all[i] || [];
      if (!tz) return void gone.push(id); // expired device record
      if (off === 'streak') return;
      const today = localDay(tz);
      const hour = localHour(tz);
      const played = last === today || (uid && accountDay.get(uid) === today);
      if (hour < 16 || hour >= 22 || reminded === today || played) return;
      // Alive streak: last played yesterday (on this device or, signed in, anywhere).
      const yesterday = dayBefore(today);
      const n = last === yesterday ? Number(streak) || 1 : uid && accountDay.get(uid) === yesterday ? 1 : 0;
      if (n >= 1) due.push({ id, today, n });
    });
    if (gone.length) await pipeline([['SREM', 'push:devs', ...gone]]);
    let sent = 0;
    let failed = 0;
    // A few at a time, so a long list finishes well inside the function's time limit.
    for (let i = 0; i < due.length; i += 20) {
      const results = await Promise.all(
        due.slice(i, i + 20).map(async ({ id, today, n }) => {
          // Claim the send first: a cron run delivered twice must not remind anyone twice.
          const [claim] = await pipeline([['SET', `push:sent:${id}:${today}`, '1', 'NX', 'EX', 172_800]]);
          if (claim !== 'OK') return 'skip';
          const body = n >= 2 ? `Your ${n}-day streak ends at midnight. Today's puzzles take a few minutes.` : "Play today to make it a 2-day streak. Today's puzzles are ready.";
          const { ok } = await sendResult(id, { title: n >= 2 ? `Keep your ${n}-day streak` : 'Keep your streak going', body, url: '/?src=push&c=streak', tag: 'streak' });
          if (ok) await pipeline([['HSET', `push:dev:${id}`, 'reminded', today]]);
          return ok ? 'sent' : 'failed';
        }),
      );
      sent += results.filter((r) => r === 'sent').length;
      failed += results.filter((r) => r === 'failed').length;
    }
    // Counts only: proof on the dashboard that the daily run happened and what it did.
    const run = { at: new Date().toISOString(), checked: list.length, due: due.length, sent, failed };
    console.log(`remind: checked ${run.checked}, due ${run.due}, sent ${sent}, failed ${failed}`);
    await pipeline([
      ['INCRBY', `d:${dayKey()}:pushsent`, sent],
      ['EXPIRE', `d:${dayKey()}:pushsent`, TTL],
      ['SET', 'push:lastrun', JSON.stringify(run), 'EX', 7 * 86_400],
    ]);
    const emails = await streakEmails();
    const listFixes = await retryNewsSync().catch(() => 0);
    return json(200, { ok: true, checked: list.length, due: due.length, sent, failed, emails, listFixes });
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
