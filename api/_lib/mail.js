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
  const rows = await pipeline(list.flatMap((uid) => [['HMGET', `acct:user:${uid}`, 'tz', 'streak', 'sday', 'news', 'enc'], ['SCARD', `acct:push:${uid}`]]));
  const due = [];
  list.forEach((uid, i) => {
    const [tz, streak, sday, news, enc] = rows[i * 2] || [];
    const devices = Number(rows[i * 2 + 1]) || 0;
    if (news !== '1' || !enc || devices > 0) return;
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
  let sent = 0;
  for (let i = 0; i < due.length; i += 10) {
    const ok = await Promise.all(
      due.slice(i, i + 10).map(async ({ uid, enc, streak, today }) => {
        const [claim] = await pipeline([['SET', `mail:streak:${uid}:${today}`, '1', 'NX', 'EX', 172_800]]);
        if (claim !== 'OK') return false;
        const email = decryptEmail(enc);
        return email ? sendStreakEmail(email, uid, streak) : false;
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
  });
}

/** Keep the Resend news list in step with the player's choice. Best effort: never blocks the player. */
export async function syncNews(email, on) {
  if (!resendKey() || !email) return;
  try {
    if (on) {
      const r = await resend('POST', '/contacts', { email, unsubscribed: false, segments: [{ id: NEWS_SEGMENT }] });
      if (!r.ok) await resend('PATCH', `/contacts/${encodeURIComponent(email)}`, { unsubscribed: false });
    } else {
      await resend('PATCH', `/contacts/${encodeURIComponent(email)}`, { unsubscribed: true });
    }
  } catch {
    /* the nightly list check can catch up; the player's choice is saved either way */
  }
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
    subject: `🔥 Your ${streak}-day Trotle streak ends at midnight`,
    text,
    headers: { 'List-Unsubscribe': `<${unsub}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
  }).catch(() => null);
  return Boolean(r?.ok);
}
