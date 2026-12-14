// Web push: sending notifications to devices that turned on reminders. Files under api/_lib are
// not exposed as endpoints. Keys are the owner's VAPID pair in Vercel env vars.
import webpush from 'web-push';
import { createECDH } from 'node:crypto';
import { pipeline, dayKey, TTL } from './redis.js';

// A key pasted into Vercel with a stray space, newline, quotes or "=" padding would make every
// send fail (web-push only takes bare URL-safe base64), so both keys are tidied before use.
// Base64 never contains spaces or quotes, so dropping them anywhere is safe; standard base64's
// + and / become the URL-safe - and _ the library wants.
const tidyKey = (v) => String(v ?? '').replace(/["'\s]/g, '').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
export const vapidPublicKey = () => tidyKey(process.env.VAPID_PUBLIC_KEY);
const vapidPrivateKey = () => tidyKey(process.env.VAPID_PRIVATE_KEY);
export const pushReady = () => Boolean(vapidPublicKey() && vapidPrivateKey());

/**
 * What is wrong with the owner's VAPID keys, in words for the dashboard, or null when they are a
 * working pair. Never includes the keys themselves. A pair that doesn't belong together would be
 * refused by every push service, so that is checked too, not just the lengths.
 */
export function vapidProblem() {
  const pub = vapidPublicKey();
  const priv = vapidPrivateKey();
  if (!pub || !priv) return `${pub ? 'VAPID_PRIVATE_KEY' : 'VAPID_PUBLIC_KEY'} is not set in Vercel.`;
  const bad = [pub, priv].findIndex((k) => !/^[A-Za-z0-9_-]+$/.test(k));
  if (bad >= 0) return `${bad ? 'VAPID_PRIVATE_KEY' : 'VAPID_PUBLIC_KEY'} has characters a key can't have (extra words or labels pasted with it?).`;
  const pb = Buffer.from(pub, 'base64url');
  const pr = Buffer.from(priv, 'base64url');
  if (pb.length !== 65) return `VAPID_PUBLIC_KEY is ${pb.length} bytes long; a public key is 65.${pb.length === 32 ? ' It looks like the private key.' : ''}`;
  if (pr.length !== 32) return `VAPID_PRIVATE_KEY is ${pr.length} bytes long; a private key is 32.${pr.equals(pb) ? ' It holds the public key.' : pr.length === 65 ? ' It looks like a public key.' : ''}`;
  try {
    const ecdh = createECDH('prime256v1');
    ecdh.setPrivateKey(pr);
    if (!ecdh.getPublicKey().equals(pb)) return 'The two VAPID keys are not a pair: the private key belongs to a different public key.';
  } catch {
    return 'VAPID_PRIVATE_KEY is not a valid key.';
  }
  return null;
}

// The library is set up again whenever the keys change (a new pair in Vercel reaches a warm function).
let configuredFor = '';
function setup() {
  const pub = vapidPublicKey();
  const priv = vapidPrivateKey();
  if (configuredFor === `${pub}.${priv}`) return;
  const problem = vapidProblem();
  if (problem) throw new Error(problem);
  webpush.setVapidDetails('https://playtrotle.com', pub, priv);
  configuredFor = `${pub}.${priv}`;
}

// Only the browsers' own push services: the server never posts anywhere else.
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^web\.push\.apple\.com$/, /^[a-z0-9-]+\.notify\.windows\.com$/, /^android\.googleapis\.com$/];
export function cleanSubscription(sub) {
  try {
    const u = new URL(String(sub?.endpoint ?? ''));
    if (u.protocol !== 'https:' || !PUSH_HOSTS.some((h) => h.test(u.hostname)) || u.href.length > 1000) return null;
    const p256dh = String(sub?.keys?.p256dh ?? '');
    const auth = String(sub?.keys?.auth ?? '');
    if (!/^[A-Za-z0-9_-]{40,200}$/.test(p256dh) || !/^[A-Za-z0-9_-]{10,60}$/.test(auth)) return null;
    return { endpoint: u.href, keys: { p256dh, auth } };
  } catch {
    return null;
  }
}

/**
 * Send one notification: { ok, status }. status is the push service's reply code when it says no
 * (0 when there was no reply at all). A device the service says has gone (404 or 410) is removed.
 * Failures are logged and counted per day by code, so a broken key or an unreachable service
 * shows on the dashboard instead of failing silently.
 */
export async function sendResult(id, payload) {
  const [raw] = await pipeline([['HGET', `push:dev:${id}`, 'sub']]);
  if (!raw) return { ok: false, status: 0, gone: true };
  let host = 'unknown';
  let stage = 'keys';
  try {
    // Inside the try: a key the library refuses is a failure to report, not a crash that takes
    // the whole reminder run or nudge down with it.
    setup();
    stage = 'send';
    const sub = JSON.parse(raw);
    host = new URL(sub.endpoint).hostname;
    // A push service that never answers must not hold a reminder run or a tap waiting.
    await webpush.sendNotification(sub, JSON.stringify(payload), { TTL: 6 * 3600, urgency: 'normal', timeout: 10_000 });
    return { ok: true, status: 201 };
  } catch (e) {
    const status = Number(e?.statusCode) || 0;
    const why = String(e?.body || e?.message || '').replace(/\s+/g, ' ').slice(0, 200);
    // The service's reply only, never the device's push address (that address is a secret).
    console.error(stage === 'keys' ? `push failed: the VAPID keys were refused: ${why}` : `push failed: ${status || 'no reply'} from ${host}: ${why}`);
    const field = stage === 'keys' ? 'keys' : String(status);
    await pipeline([['HINCRBY', `d:${dayKey()}:pushfail`, field, 1], ['EXPIRE', `d:${dayKey()}:pushfail`, TTL]]).catch(() => {});
    const gone = status === 404 || status === 410;
    if (gone) await forget(id);
    return { ok: false, status, gone, keys: stage === 'keys' };
  }
}

/** Send one notification. Returns false if it didn't go (a gone device is removed). */
export const sendTo = async (id, payload) => (await sendResult(id, payload)).ok;

/** Every device linked to an account. */
/** The account's live reminder devices. Ids whose device record expired (60 days) are dropped. */
export async function devicesOf(uid) {
  const [ids] = await pipeline([['SMEMBERS', `acct:push:${uid}`]]);
  const list = Array.isArray(ids) ? ids : [];
  if (!list.length) return [];
  const alive = await pipeline(list.map((id) => ['EXISTS', `push:dev:${id}`]));
  const dead = list.filter((_, i) => !Number(alive[i]));
  if (dead.length) await pipeline([['SREM', `acct:push:${uid}`, ...dead]]);
  return list.filter((_, i) => Number(alive[i]));
}

export async function forget(id) {
  const [uid] = await pipeline([['HGET', `push:dev:${id}`, 'uid']]);
  await pipeline([['DEL', `push:dev:${id}`], ['SREM', 'push:devs', id], ...(uid ? [['SREM', `acct:push:${uid}`, id]] : [])]);
}
