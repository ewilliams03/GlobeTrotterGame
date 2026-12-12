// Accounts: sign in with an emailed one-time code or a passkey, save scores, export or delete.
// Every action is POST /api/account?a=<action> (or GET for the read-only ones) from this site only.
// See api/_lib/auth.js for how emails, codes and sessions are protected.
import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} from '@simplewebauthn/server';
import { pipeline, redisReady, dayKey, TTL } from './_lib/redis.js';
import {
  authReady, normaliseEmail, emailId, encryptEmail, decryptEmail, newCode, codeHash, sameHex, newId, newToken,
  tokenHash, readCookie, sessionCookie, clearCookie, createSession, currentUser, endSession, ipKey, allow,
  sameOrigin, json, readJson, rp, passkeyHostOk, hits, COOKIE, CHAL_COOKIE, unsubToken,
} from './_lib/auth.js';
import { consentRegion, tagOf, validVid } from './_lib/region.js';
import { friendActions, bumpStreak, exportFriends, deleteFriendsCommands, profileOf } from './_lib/friends.js';
import { syncNews, forgetContact } from './_lib/mail.js';

const GAMES = new Set(['globe-links', 'fact-or-fib', 'rank-the-world', 'mystery-passport', 'outline-sketch', 'flag-forge', 'flag-dash', 'country-craft', 'countrygories']);
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const CODE_TTL = 600;
const MAX_TRIES = 5;
// Across all codes for one address in a day: caps guessing even by someone who keeps requesting codes.
const MAX_FAILS_PER_DAY = 15;
const FIRST_DAY = '2026-11-01'; // launch: no score can be older
const GENERIC = { ok: true, message: 'If that email is right, a code is on its way.' };

/* ---------- email delivery (Resend) ---------- */
async function sendCode(email, code) {
  const key = process.env.RESEND_API_KEY || process.env.resendapykey;
  if (!key) throw new Error('email not configured');
  const text = [
    `Your Trotle code is ${code}`,
    '',
    'Type it on the site to sign in. It works once and expires in 10 minutes.',
    "If you didn't ask for this, you can ignore this email; nothing happens without the code.",
    '',
    'playtrotle.com',
  ].join('\n');
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: process.env.AUTH_FROM || 'Trotle <codes@playtrotle.com>',
      to: [email],
      subject: `${code} is your Trotle code`,
      text,
    }),
  });
  if (!res.ok) throw new Error(`email ${res.status}`);
}

/* ---------- helpers ---------- */
const validTz = (tz) => {
  if (typeof tz !== 'string' || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};
/** Turn news and streak emails on or off, with the time of the choice (proof of consent). */
async function setNews(uid, email, on) {
  await pipeline(
    on
      ? [['HSET', `acct:user:${uid}`, 'news', '1', 'newsAt', Date.now(), 'newsV', '2'], ['SADD', 'acct:news', uid]]
      : [['HDEL', `acct:user:${uid}`, 'news'], ['HSET', `acct:user:${uid}`, 'newsOffAt', Date.now()], ['SREM', 'acct:news', uid]],
  );
  await syncNews(email ?? (await userEmail(uid)), on, uid);
}
async function userEmail(uid) {
  const [enc] = await pipeline([['HGET', `acct:user:${uid}`, 'enc']]);
  return enc ? decryptEmail(enc) : null;
}
async function passkeyCount(uid) {
  const [n] = await pipeline([['HLEN', `acct:pk:${uid}`]]);
  return Number(n) || 0;
}
async function signedIn(uid, extra = {}) {
  const token = await createSession(uid);
  await pipeline([['INCR', `d:${dayKey()}:signins`], ['EXPIRE', `d:${dayKey()}:signins`, TTL]]);
  return json(200, { ok: true, signedIn: true, passkeys: await passkeyCount(uid), ...extra }, { 'set-cookie': sessionCookie(token) });
}
function cleanScores(list) {
  if (!Array.isArray(list)) return [];
  const today = dayKey();
  return list
    .slice(0, 400)
    .filter((s) => s && GAMES.has(s.game) && DAY.test(String(s.day)) && String(s.day) >= FIRST_DAY && String(s.day) <= dayKeyPlusOne(today))
    .map((s) => ({ day: String(s.day), game: s.game, pct: Math.round(Math.max(0, Math.min(100, Number(s.pct)))) }))
    .filter((s) => Number.isFinite(s.pct));
}
// Players ahead of New York (e.g. in Asia) can be a calendar day ahead.
function dayKeyPlusOne(day) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/* ---------- actions ---------- */
const actions = {
  /** Email a one-time code. Same answer whether or not the address has an account. */
  async start(request, body) {
    const email = normaliseEmail(body.email);
    if (!email) return json(400, { error: 'That email address looks off.' });
    const eid = emailId(email);
    const okIp = await allow('start-ip', ipKey(request), 20, 3600);
    const okMail = (await allow('start-mail', eid, 5, 3600)) && (await allow('start-mail-day', eid, 12, 86_400));
    if (!okIp || !okMail) return json(429, { error: 'Too many codes requested. Please wait a while and try again.' });
    const code = newCode();
    await pipeline([['DEL', `acct:code:${eid}`], ['HSET', `acct:code:${eid}`, 'h', codeHash(eid, code), 'tries', 0], ['EXPIRE', `acct:code:${eid}`, CODE_TTL]]);
    try {
      await sendCode(email, code);
    } catch {
      return json(502, { error: "Couldn't send the email right now. Please try again in a bit." });
    }
    return json(200, GENERIC);
  },

  /** Check the code; create the account on first sign-in. */
  async verify(request, body) {
    const email = normaliseEmail(body.email);
    const code = String(body.code ?? '').replace(/\D/g, '');
    if (!email || code.length !== 6) return json(400, { error: 'Enter the 6-digit code from the email.' });
    if (!(await allow('verify-ip', ipKey(request), 60, 3600))) return json(429, { error: 'Too many tries. Please wait a while.' });
    const eid = emailId(email);
    if ((await hits('verify-fail', eid)) >= MAX_FAILS_PER_DAY) return json(429, { error: 'Too many wrong codes today. Please try again tomorrow.' });
    const key = `acct:code:${eid}`;
    const [h, tries] = await pipeline([['HGET', key, 'h'], ['HINCRBY', key, 'tries', 1]]);
    if (!h) {
      await pipeline([['DEL', key]]);
      return json(400, { error: 'That code has expired. Ask for a new one.' });
    }
    if (Number(tries) > MAX_TRIES) {
      await pipeline([['DEL', key]]);
      return json(400, { error: 'Too many wrong tries. Ask for a new code.' });
    }
    if (!sameHex(h, codeHash(eid, code))) {
      await allow('verify-fail', eid, MAX_FAILS_PER_DAY, 86_400);
      return json(400, { error: "That code doesn't match. Check the email and try again." });
    }
    await pipeline([['DEL', key]]);

    let [uid] = await pipeline([['GET', `acct:email:${eid}`]]);
    let isNew = false;
    if (!uid) {
      uid = newId();
      // SET NX guards against two simultaneous first sign-ins creating two accounts.
      const [set] = await pipeline([['SET', `acct:email:${eid}`, uid, 'NX']]);
      if (set === 'OK') {
        isNew = true;
        // Where the player first came from (sent by the page, outside the EU/UK only), for sign-ups per source.
        const tag = consentRegion(request) ? null : tagOf(body);
        const origin = tag ? ['src', tag, ...(validVid(body.vid) ? ['vid', body.vid] : [])] : [];
        await pipeline([
          ['HSET', `acct:user:${uid}`, 'enc', encryptEmail(email), 'eid', eid, 'created', Date.now(), 'seen', Date.now(), ...origin],
          ...(tag ? [['HINCRBY', `d:${dayKey()}:srcsu`, tag, 1], ['EXPIRE', `d:${dayKey()}:srcsu`, TTL]] : []),
          ['SADD', 'acct:users', uid],
          ['INCR', `d:${dayKey()}:signups`],
          ['EXPIRE', `d:${dayKey()}:signups`, TTL],
        ]);
      } else {
        [uid] = await pipeline([['GET', `acct:email:${eid}`]]);
      }
    }
    // Ticked "Email me about new games…" on the sign-in form (unticked by default).
    if (body.news === true) await setNews(uid, email, true);
    if (validTz(body.tz)) await pipeline([['HSET', `acct:user:${uid}`, 'tz', body.tz]]);
    return signedIn(uid, { newAccount: isNew });
  },

  async me(request) {
    const user = await currentUser(request);
    if (!user) return json(200, { signedIn: false });
    const [[row], profile] = await Promise.all([pipeline([['HMGET', `acct:user:${user.uid}`, 'created', 'news']]), profileOf(user.uid)]);
    const [created, news] = Array.isArray(row) ? row : [];
    // Your own profile (username, display name, fun fact, favourite, countries). Streak stays out:
    // the page works it out from scores, as before.
    const { avatar, streak: _streak, sday: _sday, ...mine } = profile;
    // Re-issue the cookie so a device that keeps coming back stays signed in.
    return json(
      200,
      { signedIn: true, email: await userEmail(user.uid), passkeys: await passkeyCount(user.uid), created: Number(created) || null, news: news === '1', avatar, profile: mine },
      { 'set-cookie': sessionCookie(user.token) },
    );
  },

  async logout(request) {
    const user = await currentUser(request);
    if (user) await endSession(user);
    return json(200, { ok: true }, { 'set-cookie': clearCookie(COOKIE) });
  },

  /** Save results (today's game, or a batch of this device's past days right after signing in). */
  async save(request, body) {
    const user = await currentUser(request);
    if (!user) return json(401, { error: 'Not signed in.' });
    if (!(await allow('save', user.uid, 300, 3600))) return json(429, { error: 'Slow down a little.' });
    const scores = cleanScores(body.scores);
    if (!scores.length) return json(400, { error: 'Nothing to save.' });
    const fields = scores.flatMap((s) => [`${s.day}|${s.game}`, s.pct]);
    await pipeline([['HSET', `acct:scores:${user.uid}`, ...fields], ['PFADD', `d:${dayKey()}:hll:acct`, user.uid], ['EXPIRE', `d:${dayKey()}:hll:acct`, TTL]]);
    await bumpStreak(user.uid, scores.map((s) => s.day));
    if (validTz(body.tz)) await pipeline([['HSET', `acct:user:${user.uid}`, 'tz', body.tz]]);
    return json(200, { ok: true, saved: scores.length });
  },

  /** This account's score history. */
  async history(request) {
    const user = await currentUser(request);
    if (!user) return json(401, { error: 'Not signed in.' });
    const [flat] = await pipeline([['HGETALL', `acct:scores:${user.uid}`]]);
    const scores = [];
    for (let i = 0; Array.isArray(flat) && i < flat.length; i += 2) {
      const [day, game] = String(flat[i]).split('|');
      scores.push({ day, game, pct: Number(flat[i + 1]) });
    }
    return json(200, { scores });
  },

  /** Everything stored about this account, as a download. */
  async export(request) {
    const user = await currentUser(request);
    if (!user) return json(401, { error: 'Not signed in.' });
    const [info, flat, pks] = await pipeline([['HGETALL', `acct:user:${user.uid}`], ['HGETALL', `acct:scores:${user.uid}`], ['HGETALL', `acct:pk:${user.uid}`]]);
    const obj = (a) => Object.fromEntries(Array.from({ length: (a?.length ?? 0) / 2 }, (_, i) => [a[2 * i], a[2 * i + 1]]));
    const u = obj(info);
    const passkeys = Object.values(obj(pks)).map((v) => {
      try {
        const p = JSON.parse(v);
        return { added: new Date(p.created).toISOString(), device: p.device || 'Passkey' };
      } catch {
        return null;
      }
    }).filter(Boolean);
    const [src, campaign] = String(u.src || '').split('|');
    const data = { email: await userEmail(user.uid), created: u.created ? new Date(Number(u.created)).toISOString() : null, firstCameFrom: u.src ? { source: src, campaign: campaign || null } : null, visitorId: u.vid ?? null, emails: { newsAndStreakEmails: u.news === '1', optedInAt: u.newsAt ? new Date(Number(u.newsAt)).toISOString() : null, optedOutAt: u.newsOffAt ? new Date(Number(u.newsOffAt)).toISOString() : null, timeZone: u.tz ?? null }, ...(await exportFriends(user.uid)), scores: obj(flat), passkeys };
    return json(200, data, { 'content-disposition': 'attachment; filename="trotle-data.json"' });
  },

  /** Delete the account and everything tied to it. */
  async delete(request, body) {
    const user = await currentUser(request);
    if (!user) return json(401, { error: 'Not signed in.' });
    if (body.confirm !== 'DELETE') return json(400, { error: 'Confirmation missing.' });
    const [eid, sess, pks, devs] = await pipeline([['HGET', `acct:user:${user.uid}`, 'eid'], ['SMEMBERS', `acct:usess:${user.uid}`], ['HKEYS', `acct:pk:${user.uid}`], ['SMEMBERS', `acct:push:${user.uid}`]]);
    const friendCmds = await deleteFriendsCommands(user.uid);
    await forgetContact(await userEmail(user.uid));
    await pipeline([
      ...friendCmds,
      ...(eid ? [['DEL', `acct:email:${eid}`]] : []),
      ...(Array.isArray(sess) ? sess.map((h) => ['DEL', `acct:sess:${h}`]) : []),
      ...(Array.isArray(pks) ? pks.map((id) => ['DEL', `acct:pkidx:${id}`]) : []),
      // Reminder devices stay (they belong to the browser), but no longer point at the account.
      ...(Array.isArray(devs) ? devs.map((id) => ['HDEL', `push:dev:${id}`, 'uid']) : []),
      ['DEL', `acct:user:${user.uid}`, `acct:scores:${user.uid}`, `acct:pk:${user.uid}`, `acct:usess:${user.uid}`, `acct:regchal:${user.uid}`, `acct:push:${user.uid}`],
      ['SREM', 'acct:users', user.uid],
      ['SREM', 'acct:news', user.uid],
      ['SREM', 'acct:newssync', user.uid],
    ]);
    return json(200, { ok: true }, { 'set-cookie': clearCookie(COOKIE) });
  },

  /* ----- passkeys (Face ID / Touch ID / Windows Hello / phone) ----- */
  async passkeyRegisterOptions(request) {
    const user = await currentUser(request);
    if (!user) return json(401, { error: 'Not signed in.' });
    const { rpID, rpName } = rp(request);
    const email = await userEmail(user.uid);
    const [ids] = await pipeline([['HKEYS', `acct:pk:${user.uid}`]]);
    const options = await generateRegistrationOptions({
      rpName,
      rpID,
      userName: email || 'Trotle player',
      userDisplayName: email || 'Trotle player',
      userID: new TextEncoder().encode(user.uid),
      attestationType: 'none',
      excludeCredentials: (ids || []).map((id) => ({ id })),
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    });
    await pipeline([['SET', `acct:regchal:${user.uid}`, options.challenge, 'EX', 300]]);
    return json(200, options);
  },

  async passkeyRegister(request, body) {
    const user = await currentUser(request);
    if (!user) return json(401, { error: 'Not signed in.' });
    const [challenge] = await pipeline([['GET', `acct:regchal:${user.uid}`], ['DEL', `acct:regchal:${user.uid}`]]);
    if (!challenge) return json(400, { error: 'That took too long. Please try again.' });
    const { rpID, origin } = rp(request);
    let v;
    try {
      v = await verifyRegistrationResponse({ response: body.response, expectedChallenge: challenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true });
    } catch {
      return json(400, { error: "Couldn't set up Face ID. Please try again." });
    }
    if (!v.verified || !v.registrationInfo) return json(400, { error: "Couldn't set up Face ID. Please try again." });
    const { credential, credentialDeviceType } = v.registrationInfo;
    const record = { publicKey: Buffer.from(credential.publicKey).toString('base64url'), counter: credential.counter, transports: credential.transports || [], created: Date.now(), device: credentialDeviceType === 'multiDevice' ? 'Synced passkey' : 'This device' };
    const [taken] = await pipeline([['SET', `acct:pkidx:${credential.id}`, user.uid, 'NX']]);
    if (taken !== 'OK') return json(400, { error: 'That passkey is already in use.' });
    await pipeline([['HSET', `acct:pk:${user.uid}`, credential.id, JSON.stringify(record)]]);
    return json(200, { ok: true, passkeys: await passkeyCount(user.uid) });
  },

  async passkeyLoginOptions(request) {
    if (!(await allow('pk-opt', ipKey(request), 60, 3600))) return json(429, { error: 'Too many tries. Please wait a while.' });
    const { rpID } = rp(request);
    const options = await generateAuthenticationOptions({ rpID, userVerification: 'required' });
    const id = newToken();
    await pipeline([['SET', `acct:chal:${tokenHash(id)}`, options.challenge, 'EX', 300]]);
    return json(200, options, { 'set-cookie': `${CHAL_COOKIE}=${id}; Path=/; Max-Age=300; HttpOnly; Secure; SameSite=Strict` });
  },

  async passkeyLogin(request, body) {
    const cid = readCookie(request, CHAL_COOKIE);
    if (!cid) return json(400, { error: 'That took too long. Please try again.' });
    const ck = `acct:chal:${tokenHash(cid)}`;
    const [challenge] = await pipeline([['GET', ck], ['DEL', ck]]);
    const credId = String(body.response?.id ?? '');
    if (!challenge || !credId || credId.length > 1400) return json(400, { error: 'That took too long. Please try again.' });
    const [uid] = await pipeline([['GET', `acct:pkidx:${credId}`]]);
    const [raw] = uid ? await pipeline([['HGET', `acct:pk:${uid}`, credId]]) : [null];
    if (!uid || !raw) return json(400, { error: "That passkey isn't linked to an account here. Sign in with your email instead." });
    let rec;
    try {
      rec = JSON.parse(raw);
    } catch {
      return json(400, { error: "That passkey can't be used. Sign in with your email instead." });
    }
    const { rpID, origin } = rp(request);
    let v;
    try {
      v = await verifyAuthenticationResponse({
        response: body.response,
        expectedChallenge: challenge,
        expectedOrigin: origin,
        expectedRPID: rpID,
        requireUserVerification: true,
        credential: { id: credId, publicKey: new Uint8Array(Buffer.from(rec.publicKey, 'base64url')), counter: rec.counter, transports: rec.transports },
      });
    } catch {
      return json(400, { error: "Couldn't confirm it's you. Please try again." });
    }
    if (!v.verified) return json(400, { error: "Couldn't confirm it's you. Please try again." });
    rec.counter = v.authenticationInfo.newCounter;
    await pipeline([['HSET', `acct:pk:${uid}`, credId, JSON.stringify(rec)]]);
    if (body.news === true) await setNews(uid, null, true);
    return signedIn(uid);
  },

  async passkeyRemoveAll(request) {
    const user = await currentUser(request);
    if (!user) return json(401, { error: 'Not signed in.' });
    const [ids] = await pipeline([['HKEYS', `acct:pk:${user.uid}`]]);
    await pipeline([...(ids || []).map((id) => ['DEL', `acct:pkidx:${id}`]), ['DEL', `acct:pk:${user.uid}`]]);
    return json(200, { ok: true, passkeys: 0 });
  },

  /* ----- emails ----- */
  /** { news: true|false } from the account page toggle. */
  async prefs(request, body) {
    const user = await currentUser(request);
    if (!user) return json(401, { error: 'Not signed in.' });
    if (typeof body.news !== 'boolean') return json(400, { error: 'Bad request.' });
    if (!(await allow('prefs', user.uid, 30, 3600))) return json(429, { error: 'Slow down a little.' });
    await setNews(user.uid, null, body.news);
    return json(200, { ok: true, news: body.news });
  },

  /**
   * One-click unsubscribe from an email link (GET from the link, POST from the mail app's own
   * Unsubscribe button). No sign-in needed: the link carries a signature for that account only.
   */
  async unsub(request) {
    const q = new URL(request.url).searchParams;
    const uid = q.get('u') || '';
    const t = q.get('t') || '';
    const valid = /^[A-Za-z0-9_-]{8,64}$/.test(uid) && t.length === 32 && sameHex(Buffer.from(t).toString('hex'), Buffer.from(unsubToken(uid)).toString('hex'));
    // Opening the link (GET) only shows a "Stop emails" button: mail scanners open every link in
    // an email, and must not unsubscribe people. The button and mail apps' own one-click POST here.
    if (request.method !== 'POST') {
      const to = valid ? `/settings?emails=confirm&u=${encodeURIComponent(uid)}&t=${encodeURIComponent(t)}` : '/settings?emails=bad';
      return new Response(null, { status: 303, headers: { location: to, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } });
    }
    if (!valid) return json(400, { error: 'That unsubscribe link didn’t work.' });
    const [exists] = await pipeline([['EXISTS', `acct:user:${uid}`]]);
    if (Number(exists)) await setNews(uid, null, false);
    return json(200, { ok: true });
  },

  /* ----- friends (api/_lib/friends.js) ----- */
  ...Object.fromEntries(
    Object.entries(friendActions).map(([name, fn]) => [name, async (request, body) => fn(await currentUser(request), body, ipKey(request), request)]),
  ),

  /** Today's anonymous score spread per game (public): powers "better than X% of today's players". */
  async daily() {
    const day = dayKey();
    const games = [...GAMES];
    const res = await pipeline(games.map((g) => ['HGETALL', `d:${day}:hist:${g}`]));
    const hist = {};
    games.forEach((g, i) => {
      const a = res[i] || [];
      const h = Array(21).fill(0);
      for (let j = 0; j < a.length; j += 2) {
        const b = Number(a[j]);
        if (b >= 0 && b <= 20) h[b] = Number(a[j + 1]) || 0;
      }
      hist[g] = h;
    });
    // `accounts` tells the page whether sign-in is fully set up, so it never offers a broken one.
    const accounts = authReady() && Boolean(process.env.RESEND_API_KEY || process.env.resendapykey);
    return json(200, { day, hist, accounts }, { 'cache-control': 'public, max-age=30, s-maxage=60' });
  },
};

const READS = new Set(['me', 'history', 'daily', 'friends', 'requests', 'unsub']);

async function handle(request, method) {
  if (!redisReady()) return json(503, { error: 'Accounts are not available right now.' });
  const a = new URL(request.url).searchParams.get('a') || '';
  const fn = Object.hasOwn(actions, a) ? actions[a] : null;
  if (!fn) return json(404, { error: 'Unknown action.' });
  if (a !== 'daily' && !authReady()) return json(503, { error: 'Accounts are not available right now.' });
  if (a.startsWith('passkey') && !passkeyHostOk(request)) return json(403, { error: 'Please use the site directly.' });
  try {
    if (method === 'GET') {
      if (!READS.has(a)) return json(405, { error: 'Use POST.' }, { allow: 'POST' });
      return await fn(request, {});
    }
    // Mail apps' one-click Unsubscribe posts from elsewhere; it's protected by its signed link.
    if (a === 'unsub') return await fn(request, {});
    // Every other change must come from this site's own pages (blocks cross-site form posts).
    if (!sameOrigin(request)) return json(403, { error: 'Please use the site directly.' });
    const body = (await readJson(request)) ?? {};
    return await fn(request, body);
  } catch {
    return json(500, { error: 'Something went wrong. Please try again.' });
  }
}

export const GET = (request) => handle(request, 'GET');
export const POST = (request) => handle(request, 'POST');
