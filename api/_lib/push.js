// Web push: sending notifications to devices that turned on reminders. Files under api/_lib are
// not exposed as endpoints. Keys are the owner's VAPID pair in Vercel env vars.
import webpush from 'web-push';
import { pipeline } from './redis.js';

export const pushReady = () => Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
let configured = false;
function setup() {
  if (configured) return;
  webpush.setVapidDetails('https://playtrotle.com', process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
  configured = true;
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

/** Send one notification. Returns false if the device has gone (and removes it). */
export async function sendTo(id, payload) {
  setup();
  const [raw] = await pipeline([['HGET', `push:dev:${id}`, 'sub']]);
  if (!raw) return false;
  try {
    await webpush.sendNotification(JSON.parse(raw), JSON.stringify(payload), { TTL: 6 * 3600, urgency: 'normal' });
    return true;
  } catch (e) {
    if (e?.statusCode === 404 || e?.statusCode === 410) await forget(id);
    return false;
  }
}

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
