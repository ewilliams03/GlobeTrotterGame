// Opt-in emails: streak reminders and new-game news. Players choose them at sign-in or on the
// account page (unchecked by default), and every email has a one-click unsubscribe.
// US law (CAN-SPAM) needs a postal address in these emails, so nothing is sent until the owner
// sets MAIL_ADDRESS in Vercel. Sign-in codes are separate (api/account.js) and always sent.
import { unsubToken, decryptEmail } from './auth.js';
import { pipeline, dayKey, TTL } from './redis.js';

const localDay = (tz, d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const localHour = (tz, d = new Date()) => Number(new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', hourCycle: 'h23' }).format(d));
const dayBefore = (day) => {
  const t = new Date(`${day}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() - 1);
  return t.toISOString().slice(0, 10);
};

/**
 * Part of the evening reminder cron (api/push.js): email opted-in players whose streak is 2 days
 * or more, who haven't played today, and who have no device with push reminders (those get a
 * notification instead). At most one email a day each, in their own evening (4pm to 10pm).
 */
export async function streakEmails() {
  if (!mailReady()) return { sent: 0, skipped: 'MAIL_ADDRESS or email key not set' };
  const [ids] = await pipeline([['SMEMBERS', 'acct:news']]);
  const list = Array.isArray(ids) ? ids : [];
  if (!list.length) return { sent: 0 };
  const rows = await pipeline(list.flatMap((uid) => [['HMGET', `acct:user:${uid}`, 'tz', 'streak', 'sday', 'news', 'enc'], ['SMEMBERS', `acct:push:${uid}`]]));
  // Devices that will really get tonight's push reminder: record still alive and streak reminders on.
  const devIds = list.map((_, i) => (Array.isArray(rows[i * 2 + 1]) ? rows[i * 2 + 1] : []));
  const flat = devIds.flat();
  const offs = flat.length ? await pipeline(flat.map((id) => ['HMGET', `push:dev:${id}`, 'sub', 'off'])) : [];
  let k = 0;
  const livePush = devIds.map((ids) => ids.filter(() => {
    const [sub, off] = offs[k++] || [];
    return Boolean(sub) && off !== 'streak';
  }).length);
  const due = [];
  list.forEach((uid, i) => {
    const [tz, streak, sday, news, enc] = rows[i * 2] || [];
    if (news !== '1' || !enc || livePush[i] > 0) return;
    const zone = tz || 'America/New_York';
    let today;
    let hour;
    try {
      today = localDay(zone);
      hour = localHour(zone);
    } catch {
      return;
    }
    if (hour < 16 || hour >= 22 || sday !== dayBefore(today) || Number(streak) < 2) return;
    due.push({ uid, enc, streak: Number(streak), today });
  });
  // Resend allows about 10 requests a second for the whole account (sign-in codes too): send 4 at
  // a time, once a second. A failed send gives its claim back so a later run today can retry.
  let sent = 0;
  for (let i = 0; i < due.length; i += 4) {
    if (i) await new Promise((r) => setTimeout(r, 1000));
    const ok = await Promise.all(
      due.slice(i, i + 4).map(async ({ uid, enc, streak, today }) => {
        const key = `mail:streak:${uid}:${today}`;
        const [claim] = await pipeline([['SET', key, '1', 'NX', 'EX', 172_800]]);
        if (claim !== 'OK') return false;
        const email = decryptEmail(enc);
        const done = email ? await sendStreakEmail(email, uid, streak) : false;
        if (!done && email) await pipeline([['DEL', key]]);
        return done;
      }),
    );
    sent += ok.filter(Boolean).length;
  }
  if (sent) await pipeline([['INCRBY', `d:${dayKey()}:mailsent`, sent], ['EXPIRE', `d:${dayKey()}:mailsent`, TTL]]);
  return { sent, due: due.length };
}

const resendKey = () => process.env.RESEND_API_KEY || process.env.resendapykey || '';
const site = () => (process.env.SITE_URL || 'https://playtrotle.com').replace(/\/$/, '');
// The "Trotle news" segment in Resend; broadcasts about new games go to it, approved by the owner.
const NEWS_SEGMENT = process.env.RESEND_NEWS_SEGMENT || '8f740fb6-a2e7-49a2-87ae-18d9a753444a';

export const mailReady = () => Boolean(resendKey() && (process.env.MAIL_ADDRESS || '').trim().length >= 10);

export const unsubUrl = (uid) => `${site()}/api/account?a=unsub&u=${encodeURIComponent(uid)}&t=${unsubToken(uid)}`;

async function resend(method, path, body) {
  return fetch(`https://api.resend.com${path}`, {
    method,
    headers: { Authorization: `Bearer ${resendKey()}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    // Never let a slow Resend hold up sign-in or the account page.
    signal: AbortSignal.timeout(4000),
  });
}

/**
 * Keep the Resend news list in step with the player's choice. Never blocks the player: if Resend
 * fails, the account goes in `acct:newssync` and the reminder cron retries (retryNewsSync).
 */
export async function syncNews(email, on, uid) {
  if (!resendKey() || !email) return true;
  let ok = false;
  try {
    if (on) {
      const r = await resend('POST', '/contacts', { email, unsubscribed: false, segments: [{ id: NEWS_SEGMENT }] });
      ok = r.ok || (await resend('PATCH', `/contacts/${encodeURIComponent(email)}`, { unsubscribed: false })).ok;
    } else {
      const r = await resend('PATCH', `/contacts/${encodeURIComponent(email)}`, { unsubscribed: true });
      ok = r.ok || r.status === 404; // never on the list: nothing to unsubscribe
    }
  } catch {
    ok = false;
  }
  if (uid) await pipeline([ok ? ['SREM', 'acct:newssync', uid] : ['SADD', 'acct:newssync', uid]]).catch(() => {});
  return ok;
}

/** Part of the reminder cron: retry list updates that failed (opt-outs above all). */
export async function retryNewsSync() {
  if (!resendKey()) return 0;
  const [ids] = await pipeline([['SRANDMEMBER', 'acct:newssync', 20]]);
  const list = Array.isArray(ids) ? ids : [];
  let fixed = 0;
  for (const uid of list) {
    const [[news, enc]] = await pipeline([['HMGET', `acct:user:${uid}`, 'news', 'enc']]).then((r) => [r[0] || []]);
    const email = enc ? decryptEmail(enc) : null;
    if (!email) {
      await pipeline([['SREM', 'acct:newssync', uid]]);
      continue;
    }
    if (await syncNews(email, news === '1', uid)) fixed++;
  }
  return fixed;
}

/** Remove the contact entirely (account deleted). */
export async function forgetContact(email) {
  if (!resendKey() || !email) return;
  await resend('DELETE', `/contacts/${encodeURIComponent(email)}`).catch(() => {});
}

/** "Your 6-day streak ends at midnight" email, for opted-in players without reminders on a device. */
export async function sendStreakEmail(email, uid, streak) {
  if (!mailReady()) return false;
  const unsub = unsubUrl(uid);
  const text = [
    `You've played Trotle ${streak} days in a row. Play any game before midnight to keep it going.`,
    '',
    `Today's puzzles: ${site()}/?src=email&c=streak`,
    '',
    'You get this because you asked for streak emails. One a day at most, only when you haven\'t played yet.',
    `Stop these emails: ${unsub}`,
    '',
    `Trotle, ${process.env.MAIL_ADDRESS.trim()}`,
  ].join('\n');
  const r = await resend('POST', '/emails', {
    from: process.env.NEWS_FROM || 'Trotle <hello@playtrotle.com>',
    to: [email],
    subject: `Your ${streak}-day Trotle streak ends at midnight`,
    text,
    headers: { 'List-Unsubscribe': `<${unsub}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
  }).catch(() => null);
  return Boolean(r?.ok);
}

/**
 * Nudge emails need the opt-in worded to include them ("...and when a friend nudges me", newsV 2,
 * from 12 December 2026). Players who ticked the older wording get streak and news emails only.
 */
export const nudgeMailOk = (news, newsV) => news === '1' && newsV === '2' && mailReady();

/** A friend's nudge, for players with no phone reminders who chose these emails. At most one a day. */
export async function sendNudgeEmail(email, uid, fromName, streak) {
  if (!mailReady()) return false;
  const unsub = unsubUrl(uid);
  const text = [
    streak >= 2
      ? `${fromName} nudged you on Trotle. Play any game today to keep your ${streak}-day streak.`
      : `${fromName} nudged you on Trotle. Today's puzzles are ready.`,
    '',
    `Play now: ${site()}/?src=email&c=nudge`,
    '',
    'You get this because a friend nudged you and you asked for emails when a friend nudges you. One nudge email a day at most.',
    `Stop these emails: ${unsub}`,
    '',
    `Trotle, ${process.env.MAIL_ADDRESS.trim()}`,
  ].join('\n');
  const r = await resend('POST', '/emails', {
    from: process.env.NEWS_FROM || 'Trotle <hello@playtrotle.com>',
    to: [email],
    subject: `${fromName} nudged you to play Trotle today`,
    text,
    headers: { 'List-Unsubscribe': `<${unsub}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
  }).catch(() => null);
  if (r?.ok) await pipeline([['INCR', `d:${dayKey()}:nudgemail`], ['EXPIRE', `d:${dayKey()}:nudgemail`, TTL]]);
  return Boolean(r?.ok);
}
