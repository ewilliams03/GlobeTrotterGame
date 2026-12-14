// A small in-memory stand-in for /api/account, for the Profile, Settings and Friends tests.
// Nothing real is touched (no account, email or cookie), so these tests are safe with test:live.
import type { Page } from '@playwright/test';

export interface FakeFriend {
  id: string;
  name: string;
  display?: string | null;
  avatar?: string | null;
  streak: number;
  sday: string | null;
  today: Record<string, number>;
  nudgeable: boolean;
  nudged: boolean;
  /** What the server says when this friend is nudged (default: it reached their phone). */
  nudgeReply?: { delivered: boolean; why?: 'limit' | 'server' | 'phone' | 'none' };
  countries?: string[];
  fav?: string | null;
  fact?: string | null;
}
export interface Player {
  id: string;
  name: string;
  username: string;
  avatar: string | null;
}
export interface Fake {
  signedIn: boolean;
  email: string;
  news: boolean;
  passkeys: number;
  avatar: string | null;
  profile: { username: string | null; display: string | null; fact: string | null; fav: string | null; countries: string[] };
  friends: FakeFriend[];
  requests: Player[];
  /** Everyone search can find. */
  players: (Player & { state?: 'none' | 'sent' | 'received' | 'friend' })[];
  scores: { day: string; game: string; pct: number }[];
  calls: { action: string; method: string; body: Record<string, unknown> | null; url: string }[];
}

export const localDay = (offset = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export async function fakeAccount(page: Page, init: Partial<Fake> = {}): Promise<Fake> {
  const fake: Fake = {
    signedIn: true,
    email: 'player@example.com',
    news: false,
    passkeys: 0,
    avatar: null,
    profile: { username: 'map_nerd', display: null, fact: null, fav: null, countries: [] },
    friends: [],
    requests: [],
    players: [],
    scores: [],
    calls: [],
    ...init,
  };
  const reply = (status: number, body: unknown) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });
  // Evening reminders are off on this fake server, as on a local build, so the live site's own
  // reminder setup never adds the sign-up reminder question to a test that isn't about it.
  await page.route('**/api/push?a=key', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"Reminders are not available yet."}' }));
  await page.route('**/api/account**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const action = url.searchParams.get('a') ?? '';
    let body: Record<string, unknown> | null = null;
    try {
      body = req.postDataJSON();
    } catch {
      body = null;
    }
    fake.calls.push({ action, method: req.method(), body, url: req.url() });
    const out = () => route.fulfill(reply(401, { error: 'Not signed in.' }));
    if (!fake.signedIn && !['daily', 'me', 'start', 'verify', 'invitePreview', 'unsub'].includes(action)) return out();
    switch (action) {
      case 'daily':
        return route.fulfill(reply(200, { day: localDay(), hist: {}, accounts: true }));
      case 'me':
        return route.fulfill(
          reply(200, fake.signedIn ? { signedIn: true, email: fake.email, passkeys: fake.passkeys, created: Date.now(), news: fake.news, avatar: fake.avatar, profile: fake.profile } : { signedIn: false }),
        );
      case 'start':
        return route.fulfill(reply(200, { ok: true, message: 'If that email is right, a code is on its way.' }));
      case 'verify':
        if (body?.code !== '123456') return route.fulfill(reply(400, { error: "That code doesn't match. Check the email and try again." }));
        fake.signedIn = true;
        if (body?.news === true) fake.news = true;
        return route.fulfill(reply(200, { ok: true, passkeys: 0, newAccount: true }));
      case 'history':
        return route.fulfill(reply(200, { scores: fake.scores }));
      case 'save':
        return route.fulfill(reply(200, { ok: true, saved: 0 }));
      case 'prefs':
        fake.news = body?.news === true;
        return route.fulfill(reply(200, { ok: true, news: fake.news }));
      case 'logout':
        fake.signedIn = false;
        return route.fulfill(reply(200, { ok: true }));
      case 'delete':
        if (body?.confirm !== 'DELETE') return route.fulfill(reply(400, { error: 'Confirmation missing.' }));
        fake.signedIn = false;
        return route.fulfill(reply(200, { ok: true }));
      case 'export':
        return route.fulfill(reply(200, { email: fake.email, profile: fake.profile }));
      case 'avatar':
        fake.avatar = String(body?.avatar);
        return route.fulfill(reply(200, { ok: true }));
      case 'profile': {
        const name = String(body?.name ?? '');
        if (!/^[A-Za-z0-9_]{3,20}$/.test(name)) return route.fulfill(reply(400, { error: 'Use 3 to 20 letters, numbers or underscores.' }));
        if (name === 'taken_name') return route.fulfill(reply(409, { error: 'That name is taken. Try another.' }));
        fake.profile.username = name;
        return route.fulfill(reply(200, { ok: true, name }));
      }
      case 'setProfile': {
        const b = body ?? {};
        if (typeof b.fact === 'string' && /shit/i.test(b.fact)) return route.fulfill(reply(400, { error: "That has a word that isn't allowed. Try something else.", field: 'fact' }));
        if ('display' in b) fake.profile.display = (b.display as string) || null;
        if ('fact' in b) fake.profile.fact = (b.fact as string) || null;
        if ('fav' in b) fake.profile.fav = (b.fav as string) || null;
        if ('countries' in b) fake.profile.countries = [...(b.countries as string[])].sort();
        return route.fulfill(reply(200, { ok: true, profile: { ...fake.profile, avatar: fake.avatar, streak: 0, sday: null } }));
      }
      case 'friends':
        return route.fulfill(
          reply(200, {
            name: fake.profile.username,
            code: fake.profile.username ? 'MyInvite22' : null,
            friends: fake.friends.map(({ countries: _c, fav: _f, fact: _x, ...f }) => f),
            requests: fake.requests,
          }),
        );
      case 'invite':
        return route.fulfill(reply(200, { code: 'MyInvite22' }));
      case 'invitePreview':
        return route.fulfill(body?.code === 'SamInvite1' ? reply(200, { name: 'Sam', self: false }) : reply(404, { error: 'That invite link has expired or is wrong.' }));
      case 'addFriend':
        if (!fake.profile.username) return route.fulfill(reply(409, { error: 'Choose a username first.', needName: true }));
        fake.friends.push({ id: 'sam-uid-0001', name: 'Sam', streak: 4, sday: localDay(-1), today: {}, nudgeable: true, nudged: false });
        return route.fulfill(reply(200, { ok: true, name: 'Sam' }));
      case 'removeFriend':
        fake.friends = fake.friends.filter((f) => f.id !== body?.id);
        return route.fulfill(reply(200, { ok: true }));
      case 'nudge': {
        const f = fake.friends.find((x) => x.id === body?.id);
        if (f) f.nudged = true;
        return route.fulfill(reply(200, { ok: true, ...(f?.nudgeReply ?? { delivered: true }) }));
      }
      case 'search': {
        const q = String(body?.q ?? '').toLowerCase();
        if (q.length < 3) return route.fulfill(reply(400, { error: 'Type at least 3 letters of a username.' }));
        const results = fake.players
          .filter((p) => p.username.toLowerCase().startsWith(q))
          .slice(0, 10)
          .map(({ state, ...p }) => ({ ...p, state: p.username === fake.profile.username ? 'you' : (state ?? 'none') }));
        return route.fulfill(reply(200, { results }));
      }
      case 'requestFriend': {
        const p = fake.players.find((x) => x.username.toLowerCase() === String(body?.username).toLowerCase());
        if (!p) return route.fulfill(reply(404, { error: "Couldn't find that player." }));
        p.state = 'sent';
        return route.fulfill(reply(200, { ok: true, state: 'sent' }));
      }
      case 'cancelRequest': {
        const p = fake.players.find((x) => x.id === body?.id);
        if (p) p.state = 'none';
        return route.fulfill(reply(200, { ok: true }));
      }
      case 'acceptFriend': {
        const p = fake.requests.find((x) => x.id === body?.id);
        if (!p) return route.fulfill(reply(404, { error: 'That request has gone.' }));
        fake.requests = fake.requests.filter((x) => x !== p);
        fake.friends.push({ id: p.id, name: p.username, display: p.name === p.username ? null : p.name, avatar: p.avatar, streak: 0, sday: null, today: {}, nudgeable: false, nudged: false });
        return route.fulfill(reply(200, { ok: true, name: p.name }));
      }
      case 'declineFriend':
        fake.requests = fake.requests.filter((x) => x.id !== body?.id);
        return route.fulfill(reply(200, { ok: true }));
      case 'friendProfile': {
        const f = fake.friends.find((x) => x.id === body?.id);
        if (!f) return route.fulfill(reply(403, { error: 'You can only see your friends’ profiles.' }));
        return route.fulfill(
          reply(200, { id: f.id, username: f.name, display: f.display ?? null, avatar: f.avatar ?? null, fact: f.fact ?? null, fav: f.fav ?? null, countries: f.countries ?? [], streak: f.streak, sday: f.sday }),
        );
      }
      default:
        return route.fulfill(reply(400, { error: 'Not available in tests.' }));
    }
  });
  if (fake.signedIn) await page.addInitScript(() => localStorage.setItem('gg:acct', 'true'));
  return fake;
}
export const callsTo = (fake: Fake, action: string) => fake.calls.filter((c) => c.action === action);
