// Friends: usernames, profiles, invite links, search, friend requests, each friend's streak and
// today's scores, and nudges. Friendship is mutual: made through an invite link, or a request the
// other person accepts. Search shows only a name, username and traveller; everything else on a
// profile (countries, favourite, fun fact, streak, today's scores) is shown only to friends.
//
// Redis:
//   acct:user:<uid>      uname, avatar (traveller look), inv (invite code), streak, sday (last day that counted for the streak),
//                        dname (display name), fact (favourite fun fact), fav (favourite country), ctry (countries trotted, comma-joined)
//   acct:uname:<lower>   uid (keeps usernames unique)
//   acct:unames          sorted set of every lowercase username (all score 0), for prefix search
//   acct:reqin:<uid>     set of uids who asked to be this account's friend
//   acct:reqout:<uid>    set of uids this account asked
//   acct:inv:<code>      uid
//   acct:friends:<uid>   set of uids
//   nudge:<from>:<to>:<day>  one nudge per friend per day (2-day expiry)
//   acct:blocked:<uid>   people this account removed (they can't re-add themselves with an old link)
import { randomBytes } from 'node:crypto';
import { pipeline } from './redis.js';
import { allow, json, decryptEmail } from './auth.js';
import { devicesOf, sendResult, pushReady } from './push.js';
import { mailReady, sendNudgeEmail, nudgeMailOk } from './mail.js';
import { COUNTRY_CODES } from './countries.js';

export const MAX_FRIENDS = 200;
/** Requests waiting on one account (beyond this, new ones are quietly dropped). */
const MAX_REQUESTS = 200;
const FACT_MAX = 140;
const DISPLAY_MAX = 30;
const GAMES = ['globe-links', 'fact-or-fib', 'rank-the-world', 'mystery-passport', 'outline-sketch', 'flag-forge', 'flag-dash', 'country-craft', 'countrygories'];
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const UNAME = /^[A-Za-z0-9_]{3,20}$/;
const CODE = /^[A-Za-z0-9_-]{10}$/;
// A traveller look, as in src/shared/avatar.ts: sixteen base-36 digits (skin, hair, hair colour,
// eyes, brows, mouth, beard, glasses, face mark, ears, hat, hat colour, top, top colour, gear,
// background), or an older look: eight digits (skin, hair, hair colour, face, extra, hat, jacket,
// background) or four (skin, hair, hat, jacket).
const LOOK = /^(?:[0-9][0-9a-e][0-9a-c][0-5][0-3][0-6][0-6][0-8][0-5][0-4][0-9a-h][0-9a-c][0-8][0-9ab][0-9][0-9]|[0-7][0-9ab][0-9][0-5][0-8][0-7][0-9][0-7]|[0-4][0-5][0-4][0-4])$/;
const UID = /^[A-Za-z0-9_-]{8,64}$/;

// Names nobody may take: staff-looking names and a short list of slurs and obscenities
// (checked as parts of the name, ignoring underscores and digits used as letters).
const RESERVED = new Set(['admin', 'administrator', 'trotle', 'support', 'official', 'moderator', 'mod', 'staff', 'help', 'system', 'root', 'null', 'undefined']);
// Blocked anywhere in the name (no innocent words contain these)...
const BLOCKED = ['fuck', 'shit', 'cunt', 'bitch', 'nigg', 'retard', 'whore', 'slut', 'nazi', 'hitler', 'tranny', 'pussy', 'penis', 'vagina', 'porn'];
// ...and blocked only as a whole name or a whole part between underscores ("Essex" and "cocktail" are fine).
const BLOCKED_WORDS = new Set(['sex', 'dick', 'cock', 'fag', 'spic', 'kike', 'chink', 'rape', 'rapist', 'kkk', 'cum', 'ass', 'tits', 'nude', 'nudes', 'sexy', 'anal']);
// Real places that contain a blocked string.
const PLACES = ['scunthorpe', 'penistone', 'peniscola', 'bitche', 'retardant'];
const unleet = (s) => s.toLowerCase().replace(/0/g, 'o').replace(/1/g, 'i').replace(/3/g, 'e').replace(/4/g, 'a').replace(/5/g, 's').replace(/7/g, 't');
export function nameProblem(name) {
  if (typeof name !== 'string' || !UNAME.test(name)) return 'Use 3 to 20 letters, numbers or underscores.';
  if (!/[A-Za-z]/.test(name)) return 'Use at least one letter.';
  const parts = unleet(name).split('_').filter(Boolean);
  const plain = parts.join('');
  // Staff-looking names: "trotle" anywhere, or a reserved word as the whole name or one part.
  const raw = name.toLowerCase().split('_').filter(Boolean).map((p) => p.replace(/\d+$/, ''));
  if (plain.includes('trotle') || [name.toLowerCase(), plain, ...parts, ...raw].some((p) => RESERVED.has(p))) return 'That name is taken. Try another.';
  const checked = PLACES.reduce((t, p) => t.split(p).join(''), plain);
  if (BLOCKED.some((w) => checked.includes(w)) || [plain, ...parts].some((p) => BLOCKED_WORDS.has(p))) return "That name isn't allowed. Try another.";
  return null;
}

/**
 * Plain text from a player (display name, fun fact): control and invisible formatting characters
 * removed, runs of spaces folded to one, trimmed, and cut to `max` characters.
 */
export function cleanText(v, max) {
  if (typeof v !== 'string') return '';
  const plain = v
    .normalize('NFC')
    .replace(/(?![\u200D\u{E0020}-\u{E007F}])[\p{Cc}\p{Cf}\u2028\u2029]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return [...plain].slice(0, max).join('').trim();
}

/** The username blocklist, applied word by word to free text. */
export function textProblem(text) {
  const words = unleet(text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')).split(/[^a-z0-9]+/).filter(Boolean);
  for (const [i, w] of words.entries()) {
    if (w === 'cum' && words[i + 1] === 'laude') continue; // "magna cum laude"
    const checked = PLACES.reduce((t, p) => t.split(p).join(''), w);
    if (BLOCKED.some((b) => checked.includes(b)) || BLOCKED_WORDS.has(w)) return "That has a word that isn't allowed. Try something else.";
  }
  return null;
}

/** A display name: optional, up to 30 characters, nothing that looks like staff. */
function displayProblem(name) {
  if (!name) return null;
  const squashed = unleet(name).replace(/[^a-z]/g, '');
  if (squashed.includes('trotle') || RESERVED.has(squashed)) return 'That name is taken. Try another.';
  return textProblem(name);
}

/** A stored comma list of country codes, back as an array (unknown codes dropped). */
const countriesOf = (v) => (typeof v === 'string' && v ? v.split(',').filter((c) => COUNTRY_CODES.has(c)) : []);

/**
 * The username search index was added after usernames: fill it once from the keys that keep
 * usernames unique. Later names are added and removed as they change (rename, delete).
 */
async function ensureIndex() {
  const [built] = await pipeline([['GET', 'acct:unames:built']]);
  if (built) return;
  const [lock] = await pipeline([['SET', 'acct:unames:lock', '1', 'NX', 'EX', 30]]);
  if (lock !== 'OK') return;
  let cursor = '0';
  const names = [];
  for (let i = 0; i < 500; i++) {
    const [r] = await pipeline([['SCAN', cursor, 'MATCH', 'acct:uname:*', 'COUNT', 1000]]);
    if (!Array.isArray(r)) return;
    cursor = String(r[0]);
    for (const k of Array.isArray(r[1]) ? r[1] : []) names.push(String(k).slice('acct:uname:'.length));
    if (cursor === '0') break;
  }
  for (let i = 0; i < names.length; i += 500) await pipeline([['ZADD', 'acct:unames', ...names.slice(i, i + 500).flatMap((n) => [0, n])]]);
  if (cursor === '0') await pipeline([['SET', 'acct:unames:built', '1']]);
}

/** Name, username and traveller for a list of accounts: all anyone may see before being friends. */
async function cards(ids) {
  if (!ids.length) return [];
  const rows = await pipeline(ids.map((id) => ['HMGET', `acct:user:${id}`, 'uname', 'dname', 'avatar']));
  return ids
    .map((id, i) => {
      const [uname, dname, avatar] = Array.isArray(rows[i]) ? rows[i] : [];
      return uname ? { id, name: dname || uname, username: uname, avatar: avatar || null } : null;
    })
    .filter(Boolean);
}

/** Everything on a profile (shown to the player and their friends only). */
export async function profileOf(uid) {
  const [[uname, dname, avatar, fact, fav, ctry, streak, sday] = []] = await pipeline([['HMGET', `acct:user:${uid}`, 'uname', 'dname', 'avatar', 'fact', 'fav', 'ctry', 'streak', 'sday']]);
  return {
    username: uname || null,
    display: dname || null,
    avatar: avatar || null,
    fact: fact || null,
    fav: fav && COUNTRY_CODES.has(fav) ? fav : null,
    countries: countriesOf(ctry),
    streak: Number(streak) || 0,
    sday: sday || null,
  };
}

/** Make two accounts friends and clear any requests between them. */
const befriend = (a, b) => [
  ['SADD', `acct:friends:${a}`, b],
  ['SADD', `acct:friends:${b}`, a],
  ['SREM', `acct:reqin:${a}`, b],
  ['SREM', `acct:reqout:${a}`, b],
  ['SREM', `acct:reqin:${b}`, a],
  ['SREM', `acct:reqout:${b}`, a],
  // Choosing to be friends with someone you once removed lifts that block.
  ['SREM', `acct:blocked:${a}`, b],
  ['SREM', `acct:blocked:${b}`, a],
];

const shift = (d, n) => {
  const t = new Date(`${d}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};
/** A player's local "today" is always within a day of the UTC date; anything else is refused. */
const nearToday = (d) => {
  if (!DAY.test(String(d))) return false;
  const utc = new Date().toISOString().slice(0, 10);
  return d >= shift(utc, -1) && d <= shift(utc, 1);
};

const dayAfter = (d) => {
  const t = new Date(`${d}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + 1);
  return t.toISOString().slice(0, 10);
};

/**
 * Update an account's streak from newly saved days (the player's own local dates). Days before
 * the last counted day are ignored, so a late batch upload can't rewrite history.
 */
export async function bumpStreak(uid, days) {
  const [[streak, sday]] = await pipeline([['HMGET', `acct:user:${uid}`, 'streak', 'sday']]);
  let n = Number(streak) || 0;
  let last = sday || '';
  for (const d of [...new Set(days)].sort()) {
    if (last && d <= last) continue;
    n = last && d === dayAfter(last) ? n + 1 : 1;
    last = d;
  }
  if (last && last !== sday) await pipeline([['HSET', `acct:user:${uid}`, 'streak', n, 'sday', last]]);
}

const newCode = () => randomBytes(8).toString('base64url').slice(0, 10);

async function inviteCode(uid, rotate = false) {
  const [old] = await pipeline([['HGET', `acct:user:${uid}`, 'inv']]);
  if (old && !rotate) return old;
  const code = newCode();
  await pipeline([...(old ? [['DEL', `acct:inv:${old}`]] : []), ['SET', `acct:inv:${code}`, uid], ['HSET', `acct:user:${uid}`, 'inv', code]]);
  return code;
}

async function rename(user, name) {
  const [[old]] = await pipeline([['HMGET', `acct:user:${user.uid}`, 'uname']]);
  if (old && old.toLowerCase() === name.toLowerCase()) {
    await pipeline([['HSET', `acct:user:${user.uid}`, 'uname', name]]);
    return json(200, { ok: true, name });
  }
  const [set] = await pipeline([['SET', `acct:uname:${name.toLowerCase()}`, user.uid, 'NX']]);
  if (set !== 'OK') return json(409, { error: 'That name is taken. Try another.' });
  await pipeline([
    ['HSET', `acct:user:${user.uid}`, 'uname', name],
    ['ZADD', 'acct:unames', 0, name.toLowerCase()],
    ...(old ? [['DEL', `acct:uname:${old.toLowerCase()}`], ['ZREM', 'acct:unames', old.toLowerCase()]] : []),
  ]);
  // Two renames at once: only the name that ended up stored stays claimed.
  const [now] = await pipeline([['HGET', `acct:user:${user.uid}`, 'uname']]);
  if (now !== name) {
    await pipeline([['DEL', `acct:uname:${name.toLowerCase()}`], ['ZREM', 'acct:unames', name.toLowerCase()]]);
    return json(409, { error: 'Your name changed at the same time. Reload and try again.' });
  }
  return json(200, { ok: true, name });
}

/** Account actions for friends. Each gets the signed-in user (or null) and the request body. */
export const friendActions = {
  /** Save your traveller's look (see LOOK above). */
  async avatar(user, body) {
    if (!user) return json(401, { error: 'Not signed in.' });
    if (typeof body.avatar !== 'string' || !LOOK.test(body.avatar)) return json(400, { error: 'Bad request.' });
    if (!(await allow('avatar', user.uid, 300, 3600))) return json(429, { error: 'Slow down a little.' });
    await pipeline([['HSET', `acct:user:${user.uid}`, 'avatar', body.avatar]]);
    return json(200, { ok: true });
  },

  /** Choose or change your username. */
  async profile(user, body) {
    if (!user) return json(401, { error: 'Not signed in.' });
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const problem = nameProblem(name);
    if (problem) return json(400, { error: problem });
    if (!(await allow('uname', user.uid, 10, 86_400))) return json(429, { error: "You've changed your name a lot today. Try again tomorrow." });
    // One rename at a time per account, so two at once can't both claim a name.
    const [lock] = await pipeline([['SET', `acct:unamelock:${user.uid}`, '1', 'NX', 'EX', 10]]);
    if (lock !== 'OK') return json(409, { error: 'Your name is already being changed. Try again in a moment.' });
    try {
      return await rename(user, name);
    } finally {
      await pipeline([['DEL', `acct:unamelock:${user.uid}`]]);
    }
  },
  /** Your invite code (made on first use). { rotate: true } makes a new one; the old link stops working. */
  async invite(user, body) {
    if (!user) return json(401, { error: 'Not signed in.' });
    if (body.rotate && !(await allow('invrot', user.uid, 10, 86_400))) return json(429, { error: 'Try again tomorrow.' });
    return json(200, { code: await inviteCode(user.uid, body.rotate === true) });
  },

  /** Who an invite link is from (shown before adding). Anyone holding the link may ask. */
  async invitePreview(user, body, ip) {
    if (!CODE.test(String(body.code))) return json(404, { error: 'That invite link has expired or is wrong.' });
    if (!(await allow('invprev', ip, 60, 3600))) return json(429, { error: 'Slow down a little.' });
    const [uid] = await pipeline([['GET', `acct:inv:${body.code}`]]);
    if (!uid) return json(404, { error: 'That invite link has expired or is wrong.' });
    const [[name, avatar]] = await pipeline([['HMGET', `acct:user:${uid}`, 'uname', 'avatar']]);
    if (!name) return json(404, { error: 'That invite link has expired or is wrong.' });
    return json(200, { name, avatar: avatar || null, self: user?.uid === uid });
  },

  /** Accept an invite link: you and its owner become friends. */
  async addFriend(user, body) {
    if (!user) return json(401, { error: 'Not signed in.' });
    if (!CODE.test(String(body.code))) return json(404, { error: 'That invite link has expired or is wrong.' });
    if (!(await allow('addf', user.uid, 50, 86_400))) return json(429, { error: "You've added a lot of friends today. Try again tomorrow." });
    const [[myName], owner] = await pipeline([['HMGET', `acct:user:${user.uid}`, 'uname'], ['GET', `acct:inv:${body.code}`]]);
    if (!myName) return json(409, { error: 'Choose a username first.', needName: true });
    if (!owner) return json(404, { error: 'That invite link has expired or is wrong.' });
    if (owner === user.uid) return json(400, { error: "That's your own invite link." });
    const [[theirName], mine, theirs, already, blocked] = await pipeline([
      ['HMGET', `acct:user:${owner}`, 'uname'],
      ['SCARD', `acct:friends:${user.uid}`],
      ['SCARD', `acct:friends:${owner}`],
      ['SISMEMBER', `acct:friends:${user.uid}`, owner],
      ['SISMEMBER', `acct:blocked:${owner}`, user.uid],
    ]);
    // Someone who was removed can't come back through an old link (same reply as a dead link).
    if (Number(blocked)) return json(404, { error: 'That invite link has expired or is wrong.' });
    if (!theirName) return json(404, { error: 'That invite link has expired or is wrong.' });
    if (Number(already)) return json(200, { ok: true, name: theirName, already: true });
    if (Number(mine) >= MAX_FRIENDS) return json(409, { error: `You have ${MAX_FRIENDS} friends, the most allowed. Remove one first.` });
    if (Number(theirs) >= MAX_FRIENDS) return json(409, { error: `${theirName} already has ${MAX_FRIENDS} friends, the most allowed.` });
    // Choosing to add someone you once removed lifts that block. (They had already blocked you
    // or not: if they had, the link was refused above.) Any requests between you are answered too.
    await pipeline(befriend(user.uid, owner));
    return json(200, { ok: true, name: theirName });
  },

  async removeFriend(user, body) {
    if (!user) return json(401, { error: 'Not signed in.' });
    if (!UID.test(String(body.id))) return json(400, { error: 'Bad request.' });
    const [was] = await pipeline([['SISMEMBER', `acct:friends:${user.uid}`, body.id]]);
    await pipeline([
      ['SREM', `acct:friends:${user.uid}`, body.id],
      ['SREM', `acct:friends:${body.id}`, user.uid],
      // They still hold your invite link; stop it working for them.
      ...(Number(was) ? [['SADD', `acct:blocked:${user.uid}`, body.id]] : []),
    ]);
    return json(200, { ok: true });
  },

  /** You and your friends: name, streak, today's scores (for the viewer's local day). */
  async friends(user, _body, _ip, request) {
    if (!user) return json(401, { error: 'Not signed in.' });
    const q = new URL(request.url).searchParams.get('day') || '';
    // Only around today: friends see today's scores, not your history.
    const day = nearToday(q) ? q : new Date().toISOString().slice(0, 10);
    const [[uname, inv], ids, inc] = await pipeline([['HMGET', `acct:user:${user.uid}`, 'uname', 'inv'], ['SMEMBERS', `acct:friends:${user.uid}`], ['SMEMBERS', `acct:reqin:${user.uid}`]]);
    const list = Array.isArray(ids) ? ids.slice(0, MAX_FRIENDS) : [];
    const fields = GAMES.map((g) => `${day}|${g}`);
    const res = list.length
      ? await pipeline(
          list.flatMap((id) => [
            ['HMGET', `acct:user:${id}`, 'uname', 'streak', 'sday', 'avatar', 'dname', 'news', 'newsV'],
            ['HMGET', `acct:scores:${id}`, ...fields],
            ['SCARD', `acct:push:${id}`],
            ['EXISTS', `nudge:${user.uid}:${id}:${day}`],
          ]),
        )
      : [];
    const friends = [];
    list.forEach((id, i) => {
      const [[name, streak, sday, avatar, dname, news, newsV] = [], scores = [], devices, nudged] = res.slice(i * 4, i * 4 + 4);
      if (!name) return; // account deleted
      const today = {};
      GAMES.forEach((g, j) => {
        if (scores?.[j] != null) today[g] = Number(scores[j]);
      });
      friends.push({ id, name, display: dname || null, avatar: avatar || null, streak: Number(streak) || 0, sday: sday || null, today, nudgeable: (Number(devices) > 0 && pushReady()) || nudgeMailOk(news, newsV), nudged: Number(nudged) > 0 });
    });
    // Keep the search index in step for accounts named before it existed.
    if (uname) await pipeline([['ZADD', 'acct:unames', 'NX', 0, String(uname).toLowerCase()]]);
    const requests = await cards((Array.isArray(inc) ? inc : []).slice(0, MAX_REQUESTS));
    return json(200, { name: uname || null, code: inv || null, friends, requests });
  },

  /**
   * Your profile: { display, fact, fav, countries }, each optional. Display name and fun fact are
   * plain text (blocklist applied); countries are codes from the site's own list.
   */
  async setProfile(user, body) {
    if (!user) return json(401, { error: 'Not signed in.' });
    if (!(await allow('profile', user.uid, 120, 3600))) return json(429, { error: 'Slow down a little.' });
    const set = [];
    const del = [];
    if ('display' in body) {
      const display = cleanText(body.display, DISPLAY_MAX);
      const problem = displayProblem(display);
      if (problem) return json(400, { error: problem, field: 'display' });
      if (display) set.push('dname', display);
      else del.push('dname');
    }
    if ('fact' in body) {
      if (typeof body.fact === 'string' && [...cleanText(body.fact, 10_000)].length > FACT_MAX) return json(400, { error: `Keep it to ${FACT_MAX} characters.`, field: 'fact' });
      const fact = cleanText(body.fact, FACT_MAX);
      const problem = fact ? textProblem(fact) : null;
      if (problem) return json(400, { error: problem, field: 'fact' });
      if (fact) set.push('fact', fact);
      else del.push('fact');
    }
    if ('fav' in body) {
      const fav = body.fav === null || body.fav === '' ? '' : String(body.fav);
      if (fav && !COUNTRY_CODES.has(fav)) return json(400, { error: 'Bad request.' });
      if (fav) set.push('fav', fav);
      else del.push('fav');
    }
    if ('countries' in body) {
      if (!Array.isArray(body.countries) || body.countries.length > COUNTRY_CODES.size) return json(400, { error: 'Bad request.' });
      const list = [...new Set(body.countries.map(String))];
      if (list.some((c) => !COUNTRY_CODES.has(c))) return json(400, { error: 'Bad request.' });
      list.sort();
      if (list.length) set.push('ctry', list.join(','));
      else del.push('ctry');
    }
    if (!set.length && !del.length) return json(400, { error: 'Nothing to save.' });
    await pipeline([...(set.length ? [['HSET', `acct:user:${user.uid}`, ...set]] : []), ...(del.length ? [['HDEL', `acct:user:${user.uid}`, ...del]] : [])]);
    return json(200, { ok: true, profile: await profileOf(user.uid) });
  },

  /**
   * Find people by username: 3+ characters matching the start of a username (or all of it), at
   * most 10. Returns name, username and traveller only, plus how they relate to you.
   */
  async search(user, body, ip) {
    if (!user) return json(401, { error: 'Not signed in.' });
    const q = typeof body.q === 'string' ? body.q.trim().replace(/^@/, '').toLowerCase() : '';
    if (!/^[a-z0-9_]{3,20}$/.test(q)) return json(400, { error: 'Type at least 3 letters of a username.' });
    if (!(await allow('search', user.uid, 120, 3600)) || !(await allow('search-ip', ip, 300, 3600))) return json(429, { error: 'Too many searches. Try again in a while.' });
    await ensureIndex();
    const [names] = await pipeline([['ZRANGEBYLEX', 'acct:unames', `[${q}`, `[${q}ÿ`, 'LIMIT', 0, 10]]);
    const list = Array.isArray(names) ? names.map(String) : [];
    // Exact match first, then shortest, then alphabetical.
    list.sort((a, b) => Number(b === q) - Number(a === q) || a.length - b.length || a.localeCompare(b));
    const uids = list.length ? await pipeline(list.map((n) => ['GET', `acct:uname:${n}`])) : [];
    const ids = [...new Set(uids.filter((id) => typeof id === 'string' && UID.test(id)))];
    const found = await cards(ids);
    const rel = found.length
      ? await pipeline(found.flatMap((c) => [['SISMEMBER', `acct:friends:${user.uid}`, c.id], ['SISMEMBER', `acct:reqout:${user.uid}`, c.id], ['SISMEMBER', `acct:reqin:${user.uid}`, c.id]]))
      : [];
    const results = found.map((c, i) => ({
      ...c,
      state: c.id === user.uid ? 'you' : Number(rel[i * 3]) ? 'friend' : Number(rel[i * 3 + 1]) ? 'sent' : Number(rel[i * 3 + 2]) ? 'received' : 'none',
    }));
    return json(200, { results });
  },

  /** Ask someone (by username) to be friends. If they already asked you, you're friends at once. */
  async requestFriend(user, body) {
    if (!user) return json(401, { error: 'Not signed in.' });
    const uname = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
    if (!UNAME.test(uname)) return json(404, { error: "Couldn't find that player." });
    if (!(await allow('freq', user.uid, 40, 86_400))) return json(429, { error: "You've sent a lot of requests today. Try again tomorrow." });
    const [[myName], them] = await pipeline([['HMGET', `acct:user:${user.uid}`, 'uname'], ['GET', `acct:uname:${uname}`]]);
    if (!myName) return json(409, { error: 'Choose a username first.', needName: true });
    if (!them || !UID.test(String(them))) return json(404, { error: "Couldn't find that player." });
    if (them === user.uid) return json(400, { error: "That's you." });
    const [[theirName], already, askedMe, mine, theirs, waiting, blocked, outCount] = await pipeline([
      ['HMGET', `acct:user:${them}`, 'uname'],
      ['SISMEMBER', `acct:friends:${user.uid}`, them],
      ['SISMEMBER', `acct:reqin:${user.uid}`, them],
      ['SCARD', `acct:friends:${user.uid}`],
      ['SCARD', `acct:friends:${them}`],
      ['SCARD', `acct:reqin:${them}`],
      ['SISMEMBER', `acct:blocked:${them}`, user.uid],
      ['SCARD', `acct:reqout:${user.uid}`],
    ]);
    if (!theirName) return json(404, { error: "Couldn't find that player." });
    if (Number(already)) return json(200, { ok: true, state: 'friend' });
    if (Number(mine) >= MAX_FRIENDS) return json(409, { error: `You have ${MAX_FRIENDS} friends, the most allowed. Remove one first.` });
    if (Number(askedMe)) {
      if (Number(theirs) >= MAX_FRIENDS) return json(409, { error: `${theirName} already has ${MAX_FRIENDS} friends, the most allowed.` });
      await pipeline(befriend(user.uid, them));
      return json(200, { ok: true, state: 'friend' });
    }
    if (Number(outCount) >= MAX_REQUESTS) return json(409, { error: 'You have a lot of requests waiting. Cancel some first.' });
    // Someone who removed you, or whose list of requests is full, never sees it; to you it looks sent.
    const deliver = !Number(blocked) && Number(waiting) < MAX_REQUESTS;
    await pipeline([['SADD', `acct:reqout:${user.uid}`, them], ...(deliver ? [['SADD', `acct:reqin:${them}`, user.uid]] : [])]);
    return json(200, { ok: true, state: 'sent' });
  },

  /** Accept a friend request: you're now friends both ways. */
  async acceptFriend(user, body) {
    if (!user) return json(401, { error: 'Not signed in.' });
    if (!UID.test(String(body.id))) return json(400, { error: 'Bad request.' });
    const [[myName], asked, mine, theirs] = await pipeline([
      ['HMGET', `acct:user:${user.uid}`, 'uname'],
      ['SISMEMBER', `acct:reqin:${user.uid}`, body.id],
      ['SCARD', `acct:friends:${user.uid}`],
      ['SCARD', `acct:friends:${body.id}`],
    ]);
    if (!myName) return json(409, { error: 'Choose a username first.', needName: true });
    if (!Number(asked)) return json(404, { error: 'That request has gone.' });
    const [card] = await cards([body.id]);
    if (!card) {
      await pipeline([['SREM', `acct:reqin:${user.uid}`, body.id]]);
      return json(404, { error: 'That request has gone.' });
    }
    if (Number(mine) >= MAX_FRIENDS) return json(409, { error: `You have ${MAX_FRIENDS} friends, the most allowed. Remove one first.` });
    if (Number(theirs) >= MAX_FRIENDS) return json(409, { error: `${card.name} already has ${MAX_FRIENDS} friends, the most allowed.` });
    await pipeline(befriend(user.uid, body.id));
    return json(200, { ok: true, name: card.name });
  },

  /** Say no to a request. The other person isn't told. */
  async declineFriend(user, body) {
    if (!user) return json(401, { error: 'Not signed in.' });
    if (!UID.test(String(body.id))) return json(400, { error: 'Bad request.' });
    // Only your side: the sender still sees "Requested", so a decline is never announced.
    await pipeline([['SREM', `acct:reqin:${user.uid}`, body.id]]);
    return json(200, { ok: true });
  },

  /** Take back a request you sent. */
  async cancelRequest(user, body) {
    if (!user) return json(401, { error: 'Not signed in.' });
    if (!UID.test(String(body.id))) return json(400, { error: 'Bad request.' });
    await pipeline([['SREM', `acct:reqout:${user.uid}`, body.id], ['SREM', `acct:reqin:${body.id}`, user.uid]]);
    return json(200, { ok: true });
  },

  /** Requests waiting for you (with name, username and traveller) and the ones you sent. */
  async requests(user) {
    if (!user) return json(401, { error: 'Not signed in.' });
    const [inc, out] = await pipeline([['SMEMBERS', `acct:reqin:${user.uid}`], ['SMEMBERS', `acct:reqout:${user.uid}`]]);
    return json(200, {
      incoming: await cards((Array.isArray(inc) ? inc : []).slice(0, MAX_REQUESTS)),
      outgoing: await cards((Array.isArray(out) ? out : []).slice(0, MAX_REQUESTS)),
    });
  },

  /** A friend's profile: countries, favourite, fun fact, streak. Only for friends. */
  async friendProfile(user, body) {
    if (!user) return json(401, { error: 'Not signed in.' });
    if (!UID.test(String(body.id))) return json(400, { error: 'Bad request.' });
    const [isFriend] = await pipeline([['SISMEMBER', `acct:friends:${user.uid}`, body.id]]);
    if (!Number(isFriend)) return json(403, { error: 'You can only see your friends’ profiles.' });
    const p = await profileOf(body.id);
    if (!p.username) return json(404, { error: 'That account has gone.' });
    return json(200, { id: body.id, ...p });
  },


  /** Remind a friend to play today. Once per friend per day; delivered to their reminder devices. */
  async nudge(user, body) {
    if (!user) return json(401, { error: 'Not signed in.' });
    if (!UID.test(String(body.id)) || !nearToday(body.day)) return json(400, { error: 'Bad request.' });
    const [[myName], isFriend] = await pipeline([['HMGET', `acct:user:${user.uid}`, 'uname'], ['SISMEMBER', `acct:friends:${user.uid}`, body.id]]);
    if (!myName || !Number(isFriend)) return json(403, { error: 'You can only nudge your friends.' });
    if (!(await allow('nudge', user.uid, 60, 86_400))) return json(429, { error: "That's a lot of nudges for one day." });
    const [first] = await pipeline([['SET', `nudge:${user.uid}:${body.id}:${body.day}`, '1', 'NX', 'EX', 172_800]]);
    if (first !== 'OK') return json(409, { error: 'Already nudged today.' });
    // A friend can be nudged by many people: at most 5 notifications a day reach them.
    const [[streak, sday, news, enc, newsV], got] = await pipeline([['HMGET', `acct:user:${body.id}`, 'streak', 'sday', 'news', 'enc', 'newsV'], ['INCR', `nudged:${body.id}:${body.day}`], ['EXPIRE', `nudged:${body.id}:${body.day}`, 172_800]]).then((r) => [r[0], r[1]]);
    let sent = 0;
    let phones = 0;
    let keysRefused = false;
    if (Number(got) <= 5 && pushReady()) {
      const alive = sday && dayAfter(sday) >= body.day && Number(streak) >= 2;
      const payload = {
        title: `👋 ${myName} nudged you`,
        body: alive ? `Play today to keep your ${streak}-day streak.` : "Today's puzzles are ready. Your move.",
        url: '/?src=push&c=nudge',
        tag: `nudge-${user.uid}`,
      };
      const ids = await devicesOf(body.id);
      phones = ids.length;
      for (const id of ids) {
        const r = await sendResult(id, payload);
        if (r.ok) sent++;
        else if (r.keys) keysRefused = true;
      }
    }
    // No phone reached: friends who ticked emails about friend nudges get one nudge email a day
    // instead. The lock uses the server's date, so a browser can't ask for more by changing the day.
    const mailDay = new Date().toISOString().slice(0, 10);
    if (!sent && Number(got) <= 5 && enc && nudgeMailOk(news, newsV)) {
      const [claim] = await pipeline([['SET', `mail:nudge:${body.id}:${mailDay}`, '1', 'NX', 'EX', 172_800]]);
      if (claim === 'OK') {
        const email = decryptEmail(enc);
        const alive = Boolean(sday && dayAfter(sday) >= body.day && Number(streak) >= 2);
        if (email && (await sendNudgeEmail(email, body.id, myName, alive ? Number(streak) : 0))) sent++;
        else await pipeline([['DEL', `mail:nudge:${body.id}:${mailDay}`]]);
      }
    }
    // Why it didn't arrive, so the button can say so: too many nudges for them today, our own push
    // keys refused (not their fault), their phone turned it down, or nothing to send it to.
    const why = sent ? null : Number(got) > 5 ? 'limit' : keysRefused ? 'server' : phones ? 'phone' : 'none';
    return json(200, { ok: true, delivered: sent > 0, ...(why ? { why } : {}) });
  },
};

/** Everything about friends for the data download. */
export async function exportFriends(uid) {
  const [[uname, inv, streak, sday, avatar, dname, fact, fav, ctry], ids, devices, blocked, inc, out] = await pipeline([
    ['HMGET', `acct:user:${uid}`, 'uname', 'inv', 'streak', 'sday', 'avatar', 'dname', 'fact', 'fav', 'ctry'],
    ['SMEMBERS', `acct:friends:${uid}`],
    ['SCARD', `acct:push:${uid}`],
    ['SCARD', `acct:blocked:${uid}`],
    ['SMEMBERS', `acct:reqin:${uid}`],
    ['SMEMBERS', `acct:reqout:${uid}`],
  ]);
  const list = Array.isArray(ids) ? ids : [];
  const names = list.length ? await pipeline(list.map((id) => ['HGET', `acct:user:${id}`, 'uname'])) : [];
  const nameList = async (a) => (Array.isArray(a) && a.length ? (await pipeline(a.map((id) => ['HGET', `acct:user:${id}`, 'uname']))).filter(Boolean) : []);
  return {
    profile: { displayName: dname || null, favouriteFunFact: fact || null, favouriteCountry: fav || null, countriesTrotted: countriesOf(ctry) },
    friendRequests: { received: await nameList(inc), sent: await nameList(out) },
    streak: { days: Number(streak) || 0, lastDayCounted: sday || null },
    username: uname || null,
    travellerLook: avatar || null,
    inviteCode: inv || null,
    friends: names.filter(Boolean),
    removedFriendsCount: Number(blocked) || 0,
    reminderDevicesLinked: Number(devices) || 0,
  };
}

/** Commands that remove friends data when an account is deleted. */
export async function deleteFriendsCommands(uid) {
  const [[uname, inv], ids, inc, out] = await pipeline([
    ['HMGET', `acct:user:${uid}`, 'uname', 'inv'],
    ['SMEMBERS', `acct:friends:${uid}`],
    ['SMEMBERS', `acct:reqin:${uid}`],
    ['SMEMBERS', `acct:reqout:${uid}`],
  ]);
  return [
    ...(uname ? [['DEL', `acct:uname:${String(uname).toLowerCase()}`], ['ZREM', 'acct:unames', String(uname).toLowerCase()]] : []),
    // Requests to and from this account disappear from the other side too.
    ...(Array.isArray(inc) ? inc.map((id) => ['SREM', `acct:reqout:${id}`, uid]) : []),
    ...(Array.isArray(out) ? out.map((id) => ['SREM', `acct:reqin:${id}`, uid]) : []),
    ['DEL', `acct:reqin:${uid}`, `acct:reqout:${uid}`],
    ...(inv ? [['DEL', `acct:inv:${inv}`]] : []),
    ...(Array.isArray(ids) ? ids.map((id) => ['SREM', `acct:friends:${id}`, uid]) : []),
    ['DEL', `acct:friends:${uid}`],
    ['DEL', `acct:blocked:${uid}`],
  ];
}
