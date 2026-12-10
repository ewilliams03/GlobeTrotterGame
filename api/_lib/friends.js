// Friends: usernames, invite links, each friend's streak and today's scores, and nudges.
// Friendship is mutual and made only through an invite link. Usernames are shown only to friends.
//
// Redis:
//   acct:user:<uid>      uname, inv (invite code), streak, sday (last day that counted for the streak)
//   acct:uname:<lower>   uid (keeps usernames unique)
//   acct:inv:<code>      uid
//   acct:friends:<uid>   set of uids
//   nudge:<from>:<to>:<day>  one nudge per friend per day (2-day expiry)
import { randomBytes } from 'node:crypto';
import { pipeline } from './redis.js';
import { allow, json } from './auth.js';
import { devicesOf, sendTo, pushReady } from './push.js';

export const MAX_FRIENDS = 200;
const GAMES = ['globe-links', 'fact-or-fib', 'rank-the-world', 'mystery-passport', 'outline-sketch', 'flag-forge', 'flag-dash', 'country-craft', 'countrygories'];
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const UNAME = /^[A-Za-z0-9_]{3,20}$/;
const CODE = /^[A-Za-z0-9_-]{10}$/;
const UID = /^[A-Za-z0-9_-]{8,64}$/;

// Names nobody may take: staff-looking names and a short list of slurs and obscenities
// (checked as parts of the name, ignoring underscores and digits used as letters).
const RESERVED = new Set(['admin', 'administrator', 'trotle', 'support', 'official', 'moderator', 'mod', 'staff', 'help', 'system', 'root', 'null', 'undefined']);
// Blocked anywhere in the name (no innocent words contain these)...
const BLOCKED = ['fuck', 'shit', 'cunt', 'bitch', 'nigg', 'retard', 'whore', 'slut', 'nazi', 'hitler', 'tranny', 'pussy', 'penis', 'vagina', 'porn'];
// ...and blocked only as a whole name or a whole part between underscores ("Essex" and "cocktail" are fine).
const BLOCKED_WORDS = new Set(['sex', 'dick', 'cock', 'fag', 'spic', 'kike', 'chink', 'rape', 'rapist', 'kkk', 'cum', 'ass', 'tits', 'nude', 'nudes', 'sexy', 'anal']);
const unleet = (s) => s.toLowerCase().replace(/0/g, 'o').replace(/1/g, 'i').replace(/3/g, 'e').replace(/4/g, 'a').replace(/5/g, 's').replace(/7/g, 't');
export function nameProblem(name) {
  if (typeof name !== 'string' || !UNAME.test(name)) return 'Use 3 to 20 letters, numbers or underscores.';
  const parts = unleet(name).split('_').filter(Boolean);
  const plain = parts.join('');
  if (RESERVED.has(name.toLowerCase()) || RESERVED.has(plain)) return 'That name is taken. Try another.';
  if (BLOCKED.some((w) => plain.includes(w)) || [plain, ...parts].some((p) => BLOCKED_WORDS.has(p))) return "That name isn't allowed. Try another.";
  return null;
}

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

/** Account actions for friends. Each gets the signed-in user (or null) and the request body. */
export const friendActions = {
  /** Choose or change your username. */
  async profile(user, body) {
    if (!user) return json(401, { error: 'Not signed in.' });
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const problem = nameProblem(name);
    if (problem) return json(400, { error: problem });
    if (!(await allow('uname', user.uid, 10, 86_400))) return json(429, { error: "You've changed your name a lot today. Try again tomorrow." });
    const [[old]] = await pipeline([['HMGET', `acct:user:${user.uid}`, 'uname']]);
    if (old && old.toLowerCase() === name.toLowerCase()) {
      await pipeline([['HSET', `acct:user:${user.uid}`, 'uname', name]]);
      return json(200, { ok: true, name });
    }
    const [set] = await pipeline([['SET', `acct:uname:${name.toLowerCase()}`, user.uid, 'NX']]);
    if (set !== 'OK') return json(409, { error: 'That name is taken. Try another.' });
    await pipeline([['HSET', `acct:user:${user.uid}`, 'uname', name], ...(old ? [['DEL', `acct:uname:${old.toLowerCase()}`]] : [])]);
    return json(200, { ok: true, name });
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
    const [[name]] = await pipeline([['HMGET', `acct:user:${uid}`, 'uname']]);
    if (!name) return json(404, { error: 'That invite link has expired or is wrong.' });
    return json(200, { name, self: user?.uid === uid });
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
    const [[theirName], mine, theirs, already] = await pipeline([
      ['HMGET', `acct:user:${owner}`, 'uname'],
      ['SCARD', `acct:friends:${user.uid}`],
      ['SCARD', `acct:friends:${owner}`],
      ['SISMEMBER', `acct:friends:${user.uid}`, owner],
    ]);
    if (!theirName) return json(404, { error: 'That invite link has expired or is wrong.' });
    if (Number(already)) return json(200, { ok: true, name: theirName, already: true });
    if (Number(mine) >= MAX_FRIENDS) return json(409, { error: `You have ${MAX_FRIENDS} friends, the most allowed. Remove one first.` });
    if (Number(theirs) >= MAX_FRIENDS) return json(409, { error: `${theirName} already has ${MAX_FRIENDS} friends, the most allowed.` });
    await pipeline([['SADD', `acct:friends:${user.uid}`, owner], ['SADD', `acct:friends:${owner}`, user.uid]]);
    return json(200, { ok: true, name: theirName });
  },

  async removeFriend(user, body) {
    if (!user) return json(401, { error: 'Not signed in.' });
    if (!UID.test(String(body.id))) return json(400, { error: 'Bad request.' });
    await pipeline([['SREM', `acct:friends:${user.uid}`, body.id], ['SREM', `acct:friends:${body.id}`, user.uid]]);
    return json(200, { ok: true });
  },

  /** You and your friends: name, streak, today's scores (for the viewer's local day). */
  async friends(user, _body, _ip, request) {
    if (!user) return json(401, { error: 'Not signed in.' });
    const q = new URL(request.url).searchParams.get('day') || '';
    const day = DAY.test(q) ? q : new Date().toISOString().slice(0, 10);
    const [[uname, inv], ids] = await pipeline([['HMGET', `acct:user:${user.uid}`, 'uname', 'inv'], ['SMEMBERS', `acct:friends:${user.uid}`]]);
    const list = Array.isArray(ids) ? ids.slice(0, MAX_FRIENDS) : [];
    const fields = GAMES.map((g) => `${day}|${g}`);
    const res = list.length
      ? await pipeline(
          list.flatMap((id) => [
            ['HMGET', `acct:user:${id}`, 'uname', 'streak', 'sday'],
            ['HMGET', `acct:scores:${id}`, ...fields],
            ['SCARD', `acct:push:${id}`],
            ['EXISTS', `nudge:${user.uid}:${id}:${day}`],
          ]),
        )
      : [];
    const friends = [];
    list.forEach((id, i) => {
      const [[name, streak, sday] = [], scores = [], devices, nudged] = res.slice(i * 4, i * 4 + 4);
      if (!name) return; // account deleted
      const today = {};
      GAMES.forEach((g, j) => {
        if (scores?.[j] != null) today[g] = Number(scores[j]);
      });
      friends.push({ id, name, streak: Number(streak) || 0, sday: sday || null, today, nudgeable: Number(devices) > 0 && pushReady(), nudged: Number(nudged) > 0 });
    });
    return json(200, { name: uname || null, code: inv || null, friends });
  },

  /** Remind a friend to play today. Once per friend per day; delivered to their reminder devices. */
  async nudge(user, body) {
    if (!user) return json(401, { error: 'Not signed in.' });
    if (!UID.test(String(body.id)) || !DAY.test(String(body.day))) return json(400, { error: 'Bad request.' });
    const [[myName], isFriend] = await pipeline([['HMGET', `acct:user:${user.uid}`, 'uname'], ['SISMEMBER', `acct:friends:${user.uid}`, body.id]]);
    if (!myName || !Number(isFriend)) return json(403, { error: 'You can only nudge your friends.' });
    if (!(await allow('nudge', user.uid, 60, 86_400))) return json(429, { error: "That's a lot of nudges for one day." });
    const [first] = await pipeline([['SET', `nudge:${user.uid}:${body.id}:${body.day}`, '1', 'NX', 'EX', 172_800]]);
    if (first !== 'OK') return json(409, { error: 'Already nudged today.' });
    // A friend can be nudged by many people: at most 5 notifications a day reach them.
    const [[streak, sday], got] = await pipeline([['HMGET', `acct:user:${body.id}`, 'streak', 'sday'], ['INCR', `nudged:${body.id}:${body.day}`], ['EXPIRE', `nudged:${body.id}:${body.day}`, 172_800]]).then((r) => [r[0], r[1]]);
    let sent = 0;
    if (Number(got) <= 5 && pushReady()) {
      const alive = sday && dayAfter(sday) >= body.day && Number(streak) >= 2;
      const payload = {
        title: `👋 ${myName} nudged you`,
        body: alive ? `Play today to keep your ${streak}-day streak.` : "Today's puzzles are ready. Your move.",
        url: '/?src=push&c=nudge',
        tag: `nudge-${user.uid}`,
      };
      for (const id of await devicesOf(body.id)) if (await sendTo(id, payload)) sent++;
    }
    return json(200, { ok: true, delivered: sent > 0 });
  },
};

/** Everything about friends for the data download. */
export async function exportFriends(uid) {
  const [[uname, inv], ids] = await pipeline([['HMGET', `acct:user:${uid}`, 'uname', 'inv'], ['SMEMBERS', `acct:friends:${uid}`]]);
  const list = Array.isArray(ids) ? ids : [];
  const names = list.length ? await pipeline(list.map((id) => ['HGET', `acct:user:${id}`, 'uname'])) : [];
  return { username: uname || null, inviteCode: inv || null, friends: names.filter(Boolean) };
}

/** Commands that remove friends data when an account is deleted. */
export async function deleteFriendsCommands(uid) {
  const [[uname, inv], ids] = await pipeline([['HMGET', `acct:user:${uid}`, 'uname', 'inv'], ['SMEMBERS', `acct:friends:${uid}`]]);
  return [
    ...(uname ? [['DEL', `acct:uname:${String(uname).toLowerCase()}`]] : []),
    ...(inv ? [['DEL', `acct:inv:${inv}`]] : []),
    ...(Array.isArray(ids) ? ids.map((id) => ['SREM', `acct:friends:${id}`, uid]) : []),
    ['DEL', `acct:friends:${uid}`],
  ];
}
