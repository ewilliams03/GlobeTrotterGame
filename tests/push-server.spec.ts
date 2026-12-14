// The server side of reminders and nudges, run in Node (no browser) against an in-memory Redis and
// a stand-in push service, so nothing real is touched:
//   - VAPID keys the push library refuses are reported per send, never a crash that takes a nudge
//     or the whole daily reminder run down with it;
//   - keys pasted with spaces, quotes or "=" padding still work, and broken keys are named exactly;
//   - turning reminders on can send a test notification, and says when the phone refuses it;
//   - the daily run records what it did, and a cron call with a bad secret says why it was refused;
//   - a nudge that doesn't arrive says why.
import { test, expect } from '@playwright/test';

/** Upstash's REST pipeline, in memory: just the commands the push and friends code use. */
function fakeRedis() {
  const kv = new Map<string, string>();
  const hashes = new Map<string, Map<string, string>>();
  const sets = new Map<string, Set<string>>();
  const hash = (k: string) => hashes.get(k) ?? (hashes.set(k, new Map()), hashes.get(k)!);
  const set = (k: string) => sets.get(k) ?? (sets.set(k, new Set()), sets.get(k)!);
  const exists = (k: string) => kv.has(k) || hashes.has(k) || sets.has(k);
  const run = (c: (string | number)[]): unknown => {
    const [cmd, key, ...a] = c.map(String);
    switch (cmd.toUpperCase()) {
      case 'GET': return kv.get(key) ?? null;
      case 'SET': {
        if (a.includes('NX') && kv.has(key)) return null;
        kv.set(key, a[0]);
        return 'OK';
      }
      case 'DEL': return [key, ...a].filter((k) => kv.delete(k) || hashes.delete(k) || sets.delete(k)).length;
      case 'EXISTS': return exists(key) ? 1 : 0;
      case 'INCR': case 'INCRBY': {
        const n = (Number(kv.get(key)) || 0) + (cmd.toUpperCase() === 'INCR' ? 1 : Number(a[0]));
        kv.set(key, String(n));
        return n;
      }
      case 'EXPIRE': return exists(key) ? 1 : 0;
      case 'TTL': return exists(key) ? 60 : -2;
      case 'HGET': return hashes.get(key)?.get(a[0]) ?? null;
      case 'HMGET': return a.map((f) => hashes.get(key)?.get(f) ?? null);
      case 'HSET': {
        for (let i = 0; i + 1 < a.length; i += 2) hash(key).set(a[i], a[i + 1]);
        return a.length / 2;
      }
      case 'HDEL': return a.filter((f) => hashes.get(key)?.delete(f)).length;
      case 'HINCRBY': {
        const n = (Number(hash(key).get(a[0])) || 0) + Number(a[1]);
        hash(key).set(a[0], String(n));
        return n;
      }
      case 'HGETALL': return [...(hashes.get(key) ?? new Map())].flat();
      case 'SADD': return a.filter((m) => !set(key).has(m) && set(key).add(m)).length;
      case 'SREM': return a.filter((m) => sets.get(key)?.delete(m)).length;
      case 'SMEMBERS': return [...(sets.get(key) ?? [])];
      case 'SCARD': return sets.get(key)?.size ?? 0;
      case 'SISMEMBER': return sets.get(key)?.has(a[0]) ? 1 : 0;
      default: throw new Error(`fake redis: ${cmd} not handled`);
    }
  };
  return { kv, hash, set, run };
}

const REDIS_URL = 'https://fake-redis.test';
let db = fakeRedis();
const realFetch = globalThis.fetch;
/** Push sends that went out: the device's endpoint and the notification. */
let pushes: { endpoint: string; payload: { title: string; body: string } }[] = [];
/** Endpoints the stand-in push service refuses, with its reply code. */
let refuse = new Map<string, number>();

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let webpush: any;
let keys: { publicKey: string; privateKey: string };

test.describe.configure({ mode: 'serial' });
test.skip(({ isMobile }) => isMobile, 'server code: once (laptop) is enough');

test.beforeAll(async () => {
  webpush = (await import('web-push')).default;
  keys = webpush.generateVAPIDKeys();
  process.env.KV_REST_API_URL = REDIS_URL;
  process.env.KV_REST_API_TOKEN = 'test-token';
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!url.startsWith(REDIS_URL)) throw new Error(`unexpected request in a server test: ${url}`);
    const cmds = JSON.parse(String(init?.body)) as (string | number)[][];
    return new Response(JSON.stringify(cmds.map((c) => ({ result: db.run(c) }))), { status: 200 });
  }) as typeof fetch;
  // The library's own send, replaced: the real one would post to Apple or Google.
  webpush.sendNotification = async (sub: { endpoint: string }, payload: string) => {
    // Building the request checks the keys exactly as a real send would.
    webpush.generateRequestDetails(sub, payload, {});
    const code = refuse.get(sub.endpoint);
    if (code) throw Object.assign(new Error('Received unexpected response code'), { statusCode: code, body: '{"reason":"BadJwtToken"}' });
    pushes.push({ endpoint: sub.endpoint, payload: JSON.parse(payload) });
    return { statusCode: 201 };
  };
});
test.afterAll(() => {
  globalThis.fetch = realFetch;
});
test.beforeEach(() => {
  db = fakeRedis();
  pushes = [];
  refuse = new Map();
});

/** A browser's push subscription, stored the way api/push.js stores it. */
function device(id: string, fields: Record<string, string> = {}) {
  const p256dh = Buffer.from(webpush.generateVAPIDKeys().publicKey, 'base64url').toString('base64url');
  const sub = { endpoint: `https://web.push.apple.com/Q${id}`, keys: { p256dh, auth: Buffer.alloc(16, 7).toString('base64url') } };
  db.hash(`push:dev:${id}`).set('sub', JSON.stringify(sub));
  for (const [k, v] of Object.entries(fields)) db.hash(`push:dev:${id}`).set(k, v);
  db.set('push:devs').add(id);
  return sub.endpoint;
}

/** Just enough of a Request for api/push.js. */
function request(method: 'GET' | 'POST', action: string, body?: unknown, headers: Record<string, string> = {}) {
  const h: Record<string, string> = { host: 'playtrotle.com', origin: 'https://playtrotle.com', 'content-type': 'application/json', ...headers };
  return {
    url: `https://playtrotle.com/api/push?a=${action}`,
    headers: { get: (n: string) => h[n.toLowerCase()] ?? null },
    text: async () => JSON.stringify(body ?? {}),
  } as unknown as Request;
}

const utcDay = () => new Date().toISOString().slice(0, 10);
const ME = { uid: 'me-uid-00001' };
function friendsWith(id: string) {
  db.hash(`acct:user:${ME.uid}`).set('uname', 'ethan');
  db.set(`acct:friends:${ME.uid}`).add(id);
  db.hash(`acct:user:${id}`).set('uname', id.split('-')[0]);
}

test('keys the push library refuses: each send reports it, and a nudge still answers', async () => {
  process.env.VAPID_PUBLIC_KEY = keys.publicKey;
  process.env.VAPID_PRIVATE_KEY = 'not-a-real-key';
  const { sendResult } = await import('../api/_lib/push.js');
  device('a'.repeat(32));
  expect(await sendResult('a'.repeat(32), { title: 'x' })).toMatchObject({ ok: false, keys: true });
  expect([...db.hash(`d:${dayKeyNY()}:pushfail`)]).toEqual([['keys', '1']]);
  // A friend with reminders on, nudged while the keys are broken: an answer, not a crash.
  friendsWith('pal-uid-00001');
  db.set('acct:push:pal-uid-00001').add('a'.repeat(32));
  const { friendActions } = await import('../api/_lib/friends.js');
  const res = await friendActions.nudge(ME, { id: 'pal-uid-00001', day: utcDay() });
  expect(res.status).toBe(200);
  // ...and it's our keys, not their phone: the button says Trotle couldn't send it.
  expect(await res.json()).toEqual({ ok: true, delivered: false, why: 'server' });
  expect(pushes).toHaveLength(0);
});

test('keys pasted with spaces, quotes and "=" padding still send', async () => {
  process.env.VAPID_PUBLIC_KEY = ` "${keys.publicKey}="\n`;
  process.env.VAPID_PRIVATE_KEY = `'${keys.privateKey}'\n`;
  const { sendResult, vapidPublicKey } = await import('../api/_lib/push.js');
  expect(vapidPublicKey()).toBe(keys.publicKey);
  process.env.VAPID_PUBLIC_KEY = keys.publicKey.replace(/-/g, '+').replace(/_/g, '/');
  expect(vapidPublicKey()).toBe(keys.publicKey);
  const endpoint = device('b'.repeat(32));
  expect(await sendResult('b'.repeat(32), { title: 'Hello' })).toEqual({ ok: true, status: 201 });
  expect(pushes).toEqual([{ endpoint, payload: { title: 'Hello' } }]);
  const { GET } = await import('../api/push.js');
  expect(await (await GET(request('GET', 'key'))).json()).toEqual({ key: keys.publicKey });
});

test('a test notification goes to this device, and a refusal comes back with its code', async () => {
  const { POST } = await import('../api/push.js');
  const ok = device('c'.repeat(32));
  let res = await POST(request('POST', 'test', { id: 'c'.repeat(32) }));
  expect(await res.json()).toEqual({ sent: true, status: 201 });
  expect(pushes.map((p) => [p.endpoint, p.payload.title])).toEqual([[ok, 'Reminders are on']]);

  const bad = device('d'.repeat(32));
  refuse.set(bad, 403);
  res = await POST(request('POST', 'test', { id: 'd'.repeat(32) }));
  expect(await res.json()).toEqual({ sent: false, status: 403 });
  expect(db.hash(`d:${dayKeyNY()}:pushfail`).get('403')).toBe('1');

  // A device the server doesn't know, and too many tests in an hour.
  expect((await POST(request('POST', 'test', { id: 'e'.repeat(32) }))).status).toBe(404);
  for (let i = 0; i < 4; i++) await POST(request('POST', 'test', { id: 'c'.repeat(32) }));
  expect((await POST(request('POST', 'test', { id: 'c'.repeat(32) }))).status).toBe(429);
  // Only from the site itself.
  expect((await POST(request('POST', 'test', { id: 'c'.repeat(32) }, { origin: 'https://evil.example' }))).status).toBe(403);
});

test('a cron call with a bad secret is refused and says why; a good run records what it did', async () => {
  const { GET } = await import('../api/push.js');
  const cron = (secret: string) => request('GET', 'remind', undefined, { authorization: `Bearer ${secret}`, 'user-agent': 'vercel-cron/1.0' });
  process.env.CRON_SECRET = 'short';
  expect((await GET(cron('short'))).status).toBe(401);
  expect(JSON.parse(db.kv.get('push:cronrefused')!)).toMatchObject({ why: 'CRON_SECRET is under 16 characters' });
  // Someone else guessing, even calling themselves the cron: refused, and not recorded.
  db.kv.delete('push:cronrefused');
  process.env.CRON_SECRET = 's'.repeat(32);
  expect((await GET(request('GET', 'remind', undefined, { authorization: 'Bearer guess' }))).status).toBe(401);
  expect((await GET(cron('g'.repeat(32)))).status).toBe(401);
  expect(db.kv.has('push:cronrefused')).toBe(false);

  // Two devices whose evening it is, both on a streak: one phone takes the reminder, one refuses it.
  const tz = zoneAtHour(18);
  const yesterday = new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date(Date.now() - 86_400_000));
  const ok = device('f'.repeat(32), { tz, last: yesterday, streak: '4' });
  refuse.set(device('9'.repeat(32), { tz, last: yesterday, streak: '2' }), 403);
  const res = await GET(cron('s'.repeat(32)));
  expect(await res.json()).toMatchObject({ ok: true, checked: 2, due: 2, sent: 1, failed: 1 });
  expect(pushes.map((p) => [p.endpoint, p.payload.title])).toEqual([[ok, 'Keep your 4-day streak']]);
  expect(JSON.parse(db.kv.get('push:lastrun')!)).toMatchObject({ checked: 2, due: 2, sent: 1, failed: 1 });
});

test('a nudge that arrives says so; one with nobody to reach says why', async () => {
  const { friendActions } = await import('../api/_lib/friends.js');
  friendsWith('sam-uid-00001');
  device('1'.repeat(32));
  db.set('acct:push:sam-uid-00001').add('1'.repeat(32));
  let res = await friendActions.nudge(ME, { id: 'sam-uid-00001', day: utcDay() });
  expect(await res.json()).toEqual({ ok: true, delivered: true });
  expect(pushes[0].payload.title).toBe('👋 ethan nudged you');

  friendsWith('lee-uid-00001');
  res = await friendActions.nudge(ME, { id: 'lee-uid-00001', day: utcDay() });
  expect(await res.json()).toEqual({ ok: true, delivered: false, why: 'none' });
});

/** The owner's calendar day, as api/_lib/redis.js counts it. */
function dayKeyNY() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
}
test('broken keys are named exactly (never shown), and no phone is handed a key that cannot send', async () => {
  const { vapidProblem, sendResult } = await import('../api/_lib/push.js');
  const { GET } = await import('../api/push.js');
  const other = webpush.generateVAPIDKeys();
  const cases: [string, string, RegExp][] = [
    // The public key pasted in both boxes, the private key in both, a label pasted along, one missing.
    [keys.publicKey, keys.publicKey, /VAPID_PRIVATE_KEY is 65 bytes long; a private key is 32\. It holds the public key\./],
    [keys.privateKey, keys.privateKey, /VAPID_PUBLIC_KEY is 32 bytes long; a public key is 65\. It looks like the private key\./],
    [`Public Key: ${keys.publicKey}`, keys.privateKey, /VAPID_PUBLIC_KEY has characters a key can't have/],
    [keys.publicKey, '', /VAPID_PRIVATE_KEY is not set/],
    // Right lengths, but from two different pairs: every push service would refuse them.
    [keys.publicKey, other.privateKey, /not a pair/],
  ];
  for (const [pub, priv, want] of cases) {
    process.env.VAPID_PUBLIC_KEY = pub;
    process.env.VAPID_PRIVATE_KEY = priv;
    const problem = vapidProblem();
    expect(problem).toMatch(want);
    expect(problem).not.toContain(keys.privateKey);
    expect(problem).not.toContain(other.privateKey);
    expect((await GET(request('GET', 'key'))).status).toBe(503);
  }
  // A send while the keys are broken says so, and counts it for the dashboard.
  device('f'.repeat(32));
  expect(await sendResult('f'.repeat(32), { title: 'x' })).toMatchObject({ ok: false, keys: true });
  expect(pushes).toHaveLength(0);
  // A new pair pasted in: a warm function picks it up without a restart, and sends again.
  process.env.VAPID_PUBLIC_KEY = other.publicKey;
  process.env.VAPID_PRIVATE_KEY = other.privateKey;
  expect(vapidProblem()).toBeNull();
  const keyRes = await GET(request('GET', 'key'));
  expect(await keyRes.json()).toEqual({ key: other.publicKey });
  // Cached briefly, so phones learn a new key within minutes.
  expect(keyRes.headers.get('cache-control')).toBe('public, max-age=300');
  expect(await sendResult('f'.repeat(32), { title: 'Hello' })).toEqual({ ok: true, status: 201 });
  // A phone signing up again under the new key is not counted as a new "reminders on".
  const { POST } = await import('../api/push.js');
  const hadSecret = process.env.AUTH_SECRET;
  process.env.AUTH_SECRET ??= 'test-only-secret-for-rate-limit-keys-0123456789';
  const sub = (n: string) => ({ endpoint: `https://web.push.apple.com/${n}`, keys: { p256dh: other.publicKey, auth: Buffer.alloc(16, 3).toString('base64url') } });
  expect((await POST(request('POST', 'subscribe', { sub: sub('renewed'), tz: 'Europe/London', renew: true }))).status).toBe(200);
  expect(db.kv.get(`d:${dayKeyNY()}:pushon`)).toBeUndefined();
  expect((await POST(request('POST', 'subscribe', { sub: sub('brand-new'), tz: 'Europe/London' }))).status).toBe(200);
  expect(db.kv.get(`d:${dayKeyNY()}:pushon`)).toBe('1');
  if (hadSecret === undefined) delete process.env.AUTH_SECRET;
  process.env.VAPID_PUBLIC_KEY = keys.publicKey;
  process.env.VAPID_PRIVATE_KEY = keys.privateKey;
});

/** A fixed-offset zone where it is now the given hour (Etc/GMT signs are reversed). */
function zoneAtHour(hour: number) {
  const off = ((((hour - new Date().getUTCHours()) % 24) + 24 + 11) % 24) - 11;
  return off === 0 ? 'Etc/GMT' : `Etc/GMT${off > 0 ? '-' : '+'}${Math.abs(off)}`;
}
