// Account security helpers. Files under api/_lib are not exposed as endpoints.
//
// What is stored, and how:
// - No passwords exist. People sign in with a one-time code sent to their email, or with a passkey
//   (Face ID / Touch ID / Windows Hello), whose private key never leaves their device.
// - Email addresses are encrypted at rest (AES-256-GCM) and looked up by a keyed hash (HMAC-SHA-256),
//   so the database alone reveals neither who signed up nor whether an address has an account.
// - One-time codes are stored only as keyed hashes, expire after 10 minutes and allow 5 tries.
// - Sessions are 256-bit random tokens in an HttpOnly, Secure, SameSite=Lax, host-only cookie; the
//   database keeps only a SHA-256 of each token.
// All keys derive from AUTH_SECRET (Vercel env var, Sensitive), which never reaches the browser.
import { createHmac, createHash, createCipheriv, createDecipheriv, randomBytes, randomInt, timingSafeEqual, hkdfSync } from 'node:crypto';
import { pipeline } from './redis.js';
import { netOf } from './region.js';

// 400 days is the longest any browser keeps a cookie; every visit starts the count again.
export const SESSION_DAYS = 400;
const SESSION_TTL = SESSION_DAYS * 86_400;
export const COOKIE = '__Host-gg_s';
export const CHAL_COOKIE = '__Host-gg_c';

/* ---------- keys ---------- */
let keys = null;
// The secret is saved in Vercel as `EmailKey` (Sensitive vars can't be renamed); AUTH_SECRET also works.
const authSecret = () => process.env.AUTH_SECRET || process.env.EmailKey || '';
export function authReady() {
  return authSecret().length >= 32;
}
function k() {
  if (keys) return keys;
  const secret = authSecret();
  if (secret.length < 32) throw new Error('AUTH_SECRET missing or too short');
  const derive = (label) => Buffer.from(hkdfSync('sha256', Buffer.from(secret), Buffer.from('globetrotter-games'), Buffer.from(label), 32));
  keys = { lookup: derive('email-lookup'), enc: derive('email-encrypt'), code: derive('login-code'), ip: derive('ip-limit'), unsub: derive('email-unsub') };
  return keys;
}

/* ---------- email ---------- */
const EMAIL = /^[^\s@<>()[\]\\,;:"]{1,64}@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]{2,}$/;
export function normaliseEmail(v) {
  const e = String(v ?? '').normalize('NFC').trim().toLowerCase();
  return e.length <= 254 && EMAIL.test(e) ? e : null;
}
export const emailId = (email) => createHmac('sha256', k().lookup).update(email).digest('hex');
/** Signature for one-click unsubscribe links (no sign-in needed, can't be forged for another account). */
export const unsubToken = (uid) => createHmac('sha256', k().unsub).update(`unsub|${uid}`).digest('base64url').slice(0, 32);
export function encryptEmail(email) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', k().enc, iv);
  const ct = Buffer.concat([c.update(email, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64');
}
export function decryptEmail(blob) {
  try {
    const b = Buffer.from(String(blob), 'base64');
    const d = createDecipheriv('aes-256-gcm', k().enc, b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
  } catch {
    return null;
  }
}

/* ---------- one-time codes ---------- */
export const newCode = () => String(randomInt(0, 1_000_000)).padStart(6, '0');
export const codeHash = (eid, code) => createHmac('sha256', k().code).update(`${eid}:${code}`).digest('hex');
export function sameHex(a, b) {
  const x = Buffer.from(String(a), 'hex');
  const y = Buffer.from(String(b), 'hex');
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
}

/* ---------- ids, tokens, cookies ---------- */
export const newId = () => randomBytes(16).toString('base64url');
export const newToken = () => randomBytes(32).toString('base64url');
export const tokenHash = (t) => createHash('sha256').update(String(t)).digest('hex');

export function readCookie(request, name) {
  const raw = request.headers.get('cookie') || '';
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}
export const sessionCookie = (token) => `${COOKIE}=${token}; Path=/; Max-Age=${SESSION_TTL}; HttpOnly; Secure; SameSite=Lax`;
export const clearCookie = (name) => `${name}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;

/* ---------- sessions ---------- */
export async function createSession(uid) {
  const token = newToken();
  const h = tokenHash(token);
  await pipeline([
    ['SET', `acct:sess:${h}`, uid, 'EX', SESSION_TTL],
    ['SADD', `acct:usess:${uid}`, h],
    ['EXPIRE', `acct:usess:${uid}`, SESSION_TTL],
  ]);
  return token;
}
/** The signed-in user id for this request, or null. Slides the session's expiry forward. */
export async function currentUser(request) {
  const token = readCookie(request, COOKIE);
  if (!token || token.length < 40 || token.length > 64 || !/^[\w-]+$/.test(token)) return null;
  const h = tokenHash(token);
  const [uid] = await pipeline([['GET', `acct:sess:${h}`]], { strict: true });
  if (!uid) return null;
  // Keep the user's list of sessions alive as long as any session is in use, so deleting the
  // account can always find and end every one of them.
  await pipeline([
    ['EXPIRE', `acct:sess:${h}`, SESSION_TTL],
    ['EXPIRE', `acct:usess:${uid}`, SESSION_TTL],
    ['HSET', `acct:user:${uid}`, 'seen', Date.now()],
  ]);
  return { uid, token, hash: h };
}
export async function endSession(user) {
  await pipeline([['DEL', `acct:sess:${user.hash}`], ['SREM', `acct:usess:${user.uid}`, user.hash]]);
}

/* ---------- rate limits (fixed windows in Redis) ---------- */
export const ipKey = (request) => {
  const ip = (request.headers.get('x-real-ip') || request.headers.get('x-forwarded-for') || '').split(',')[0].trim();
  return createHmac('sha256', k().ip).update(netOf(ip)).digest('hex').slice(0, 32); // never stores the IP itself
};
/** True when this bucket has room. Counts the attempt either way. */
export async function allow(bucket, id, max, windowSecs) {
  const key = `rl:${bucket}:${id}`;
  const [n, ttl] = await pipeline([['INCR', key], ['TTL', key]]);
  // Start the window on the first hit, and repair a key that somehow lost its expiry,
  // so a limit can never turn into a permanent lockout.
  if (Number(ttl) < 0) await pipeline([['EXPIRE', key, windowSecs]]);
  return Number(n) <= max;
}
/** How many hits a bucket has had in its current window (without counting one). */
export async function hits(bucket, id) {
  const [n] = await pipeline([['GET', `rl:${bucket}:${id}`]]);
  return Number(n) || 0;
}

/* ---------- request guards ---------- */
export function sameOrigin(request) {
  const host = request.headers.get('host');
  try {
    return Boolean(host) && new URL(request.headers.get('origin') ?? '').host === host;
  } catch {
    return false;
  }
}
export const json = (status, body, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers } });
export async function readJson(request, max = 20_000) {
  if (!(request.headers.get('content-type') ?? '').includes('application/json')) return null;
  const text = await request.text();
  if (text.length > max) return null;
  try {
    const v = JSON.parse(text);
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}

/* ---------- passkeys ---------- */
// Passkeys are only offered on the site's own addresses (and local development / Vercel previews).
const PASSKEY_HOST = /^(?:(?:www\.)?playtrotle\.com|(?:www\.)?dailyworldquiz\.com|[a-z0-9-]+\.vercel\.app|localhost)$/;
export function passkeyHostOk(request) {
  const hostname = (request.headers.get('host') || '').toLowerCase().split(':')[0];
  return PASSKEY_HOST.test(hostname);
}
export function rp(request) {
  const host = (request.headers.get('host') || '').toLowerCase();
  const hostname = host.split(':')[0];
  if (!PASSKEY_HOST.test(hostname)) throw new Error('unexpected host');
  const local = hostname === 'localhost';
  return { rpID: hostname.replace(/^www\./, ''), origin: `${local ? 'http' : 'https'}://${host}`, rpName: 'Trotle' };
}
