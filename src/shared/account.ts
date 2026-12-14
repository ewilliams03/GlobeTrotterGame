// Optional accounts: sign in with a one-time email code (or Face ID / Touch ID / Windows Hello
// through a passkey) so scores are kept across devices. No passwords exist anywhere.
// The session lives in an HttpOnly cookie this code can never read; the only thing kept in
// this browser is a yes/no hint so the header can say "Account" before the server answers.
import { load, save, remove } from './storage';
import { recordFromAccount, forgetAccountResults, type GameId } from './grades';
import { signupTags } from './visitor';
import { savedLook, saveLook, isLook } from './avatar';

/** This device's time zone, so streak emails arrive in the player's evening. */
const localTz = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return undefined;
  }
};

/**
 * Opened from the Home Screen on iPhone or iPad, where the installed web app keeps its own sign-in,
 * separate from Safari. (Apps installed from Chrome or Edge share the browser's sign-in.)
 */
export const isHomeScreenApp = () => {
  try {
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    return ios && (window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);
  } catch {
    return false;
  }
};

const HINT = 'acct';
export const signedInHint = () => load<boolean>(HINT, false) === true;
function setHint(on: boolean) {
  const was = signedInHint();
  if (on) save(HINT, true);
  else remove(HINT);
  try {
    sessionStorage.setItem('gg:me', on ? '1' : '0');
  } catch {
    /* storage blocked */
  }
  // Pages that drew themselves before the server answered (home, friends) redraw on this.
  if (was !== on) window.dispatchEvent(new CustomEvent('gg:account', { detail: on }));
  // Keep the header link and phone tab in step without a reload.
  document.querySelectorAll<HTMLElement>('.nav-account, .tabbar a[href="/account"]').forEach((n) => (n.dataset.signed = on ? 'yes' : 'no'));
}

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function api<T>(action: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/account?a=${action}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
      cache: 'no-store',
    });
  } catch {
    throw new ApiError("Couldn't reach the server. Check your connection and try again.", 0);
  }
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    /* empty or non-JSON reply */
  }
  if (!res.ok) {
    const msg = (data as { error?: string } | null)?.error;
    if (res.status === 401) setHint(false);
    throw new ApiError(msg || 'Something went wrong. Please try again.', res.status);
  }
  return data as T;
}

/* ---------- Who's signed in ---------- */
export interface Me {
  signedIn: boolean;
  email?: string;
  passkeys?: number;
  created?: number | null;
  /** Opted in to new-game and streak emails. */
  news?: boolean;
  /** Your traveller's look, as saved on the account. */
  avatar?: string | null;
  /** Your profile, as your friends see it. */
  profile?: Profile;
}
export interface Profile {
  username: string | null;
  display: string | null;
  /** Favourite fun fact (about the favourite country), up to 140 characters. */
  fact: string | null;
  /** Favourite country, a lowercase ISO code from src/data/countries.ts. */
  fav: string | null;
  /** Countries trotted (visited), lowercase ISO codes. */
  countries: string[];
}
let meCache: Promise<Me> | null = null;
export function me(fresh = false): Promise<Me> {
  if (!meCache || fresh) {
    meCache = api<Me>('me')
      .then((m) => {
        setHint(!!m.signedIn);
        return m;
      })
      .catch((e) => {
        // A server or network error is not "signed out": keep the hint, let the caller decide,
        // and ask again next time.
        meCache = null;
        throw e;
      });
  }
  return meCache;
}

/**
 * Signed in? Trusts this browser's hint when it says yes (a stale yes corrects itself on the next
 * account call), and asks the server when it says no: the hint is lost whenever iPhone clears site
 * data or a new home-screen app starts, while the sign-in cookie lives on. One question per visit.
 */
export async function isSignedIn(): Promise<boolean> {
  if (signedInHint()) return true;
  try {
    if (sessionStorage.getItem('gg:me') === '0') return false;
  } catch {
    /* storage blocked: ask */
  }
  try {
    return (await me()).signedIn;
  } catch {
    // Accounts unreachable: don't ask again on every page of this visit.
    try {
      sessionStorage.setItem('gg:me', '0');
    } catch {
      /* storage blocked */
    }
    return false;
  }
}

/**
 * Today's games played on other devices or browsers (saved to the account) count here too, so the
 * home page shows them as played and their game pages say so. Returns how many were added.
 */
export async function pullToday(today: string): Promise<number> {
  if (!(await isSignedIn())) return 0;
  const scores = await history().catch(() => [] as Score[]);
  let added = 0;
  for (const s of scores) if (s.day === today && recordFromAccount(s.game, s.pct, today)) added++;
  return added;
}

/* ---------- Email code ---------- */
export const startEmail = (email: string) => api<{ ok: boolean; message: string }>('start', { email });

export async function verifyEmail(email: string, code: string, opts: { news?: boolean } = {}) {
  // Where this player first came from (if known), so sign-ups can be counted per source.
  const r = await api<{ ok: boolean; passkeys: number; newAccount: boolean }>('verify', { email, code, tz: localTz(), ...signupTags(), ...(opts.news ? { news: true } : {}) });
  await afterSignIn();
  return r;
}

async function afterSignIn() {
  setHint(true);
  meCache = null;
  historyCache = null;
  await uploadLocalScores();
  // Link this device's reminders to the account, so friends' nudges reach it too.
  void import('./reminders').then((m) => m.relinkReminders()).catch(() => {});
}

export async function signOut() {
  try {
    await api('logout', {});
  } finally {
    setHint(false);
    remove('acct-days'); // the account's streak days (see streak.ts) stay with the account
    forgetAccountResults(); // and so do scores copied from it, so the next person here starts clean
    forgetLook(); // so the next person to sign in here doesn't take this traveller
    meCache = null;
    historyCache = null;
    // Re-register this device's reminders without an account, so the account's nudges stop reaching it.
    await import('./reminders').then((m) => m.relinkReminders()).catch(() => {});
  }
}

export async function deleteAccount() {
  await api('delete', { confirm: 'DELETE' });
  setHint(false);
  remove('acct-days');
  forgetAccountResults();
  forgetLook();
  meCache = null;
  historyCache = null;
}

export async function downloadData() {
  const data = await api<unknown>('export', {});
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'trotle-data.json';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ---------- Scores ---------- */
export interface Score {
  day: string;
  game: GameId;
  pct: number;
}
export async function saveScores(scores: Score[]) {
  const r = await api<{ ok: boolean; saved: number }>('save', { scores, tz: localTz() });
  historyCache = null;
  return r;
}
export const setEmailPrefs = (news: boolean) => api<{ ok: boolean; news: boolean }>('prefs', { news });

/** Every day's grades this browser remembers, sent up once after signing in. */
export async function uploadLocalScores() {
  const scores: Score[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i) ?? '';
      const m = /^gg:summary:(\d{4}-\d{2}-\d{2})$/.exec(key);
      if (!m) continue;
      const s = load<Record<string, { pct?: unknown }>>(`summary:${m[1]}`, {});
      if (!s || typeof s !== 'object') continue;
      for (const [game, r] of Object.entries(s) as [string, { pct?: unknown; from?: unknown }][]) {
        // Copied from an account (maybe someone else's): never upload it into this one.
        if (r?.from === 'account') continue;
        if (r && typeof r.pct === 'number' && Number.isFinite(r.pct)) scores.push({ day: m[1], game: game as GameId, pct: Math.round(r.pct) });
      }
    }
  } catch {
    return;
  }
  for (let i = 0; i < scores.length; i += 400) {
    try {
      await saveScores(scores.slice(i, i + 400));
    } catch {
      return;
    }
  }
  historyCache = null;
}

let historyCache: Promise<Score[]> | null = null;
export function history(): Promise<Score[]> {
  // A failed load rejects (and isn't cached), so the account page never shows "No saved scores" by mistake.
  if (!historyCache)
    historyCache = api<{ scores: Score[] }>('history')
      .then((r) => r.scores ?? [])
      .catch((e) => {
        historyCache = null;
        throw e;
      });
  return historyCache;
}

/** Average and best for one game from days before `today` (null until there's at least one). */
export function pastFor(scores: Score[], game: GameId, today: string) {
  const past = scores.filter((s) => s.game === game && s.day < today);
  if (!past.length) return null;
  return { avg: Math.round(past.reduce((n, s) => n + s.pct, 0) / past.length), best: Math.max(...past.map((s) => s.pct)), days: past.length };
}

/* ---------- "Better than X% of today's players" ---------- */
// Until enough people have played, real scores are blended with a typical spread for each game
// (worth 50 players), so the very first player of the day isn't told they beat 0% or 100%.
const BASE: Record<GameId, number> = {
  'globe-links': 70,
  'fact-or-fib': 62,
  'rank-the-world': 65,
  'mystery-passport': 68,
  'outline-sketch': 60,
  'flag-forge': 65,
  'flag-dash': 60,
  'country-craft': 80,
  'countrygories': 60,
};
const SD = 18;
const WEIGHT = 50;

// Standard normal CDF (Abramowitz-Stegun 7.1.26, plenty accurate for a percentage).
function phi(z: number) {
  const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496735) * t + 0.254829592) * t * Math.exp(-(z * z) / 2);
  return z >= 0 ? (1 + y) / 2 : (1 - y) / 2;
}

interface Daily {
  hist?: Record<string, number[]>;
  accounts?: boolean;
}
let dailyCache: Promise<Daily> | null = null;
function daily(): Promise<Daily> {
  if (!dailyCache) {
    dailyCache = fetch('/api/account?a=daily', { credentials: 'omit' })
      // Always read the body: an unread error reply stays open in the browser.
      .then((r) => r.json().catch(() => ({})).then((d) => (r.ok ? d : {})))
      .catch(() => ({}));
  }
  return dailyCache;
}
const dailySpread = () => daily().then((d) => d.hist ?? {});
/** Whether sign-in is set up on the server (email sending and keys in place). */
export const accountsEnabled = () => daily().then((d) => d.accounts === true);

/** Share of today's players (1–99) who scored lower, counting ties as half. */
export async function betterThan(game: GameId, pct: number): Promise<number> {
  const hist = (await dailySpread())[game];
  const real = Array.isArray(hist) && hist.length === 21 ? hist.map((n) => (Number.isFinite(n) && n > 0 ? n : 0)) : Array(21).fill(0);
  const bucket = Math.min(20, Math.floor(pct / 5));
  const below = real.slice(0, bucket).reduce((a, b) => a + b, 0) + real[bucket] / 2;
  const total = real.reduce((a, b) => a + b, 0);
  const base = phi((pct - BASE[game]) / SD);
  const share = (WEIGHT * base + below) / (WEIGHT + total);
  return Math.max(1, Math.min(99, Math.round(share * 100)));
}

/* ---------- Face ID / Touch ID / Windows Hello (passkeys) ---------- */
export async function passkeysAvailable(): Promise<boolean> {
  try {
    return !!window.PublicKeyCredential && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
  } catch {
    return false;
  }
}

/** What this device calls its built-in sign-in, for button labels. */
export function biometricName(): string {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'Face ID';
  if (/Macintosh/.test(ua)) return 'Touch ID';
  if (/Windows/.test(ua)) return 'Windows Hello';
  if (/Android/.test(ua)) return 'fingerprint';
  return 'Face ID';
}

const webauthn = () => import('@simplewebauthn/browser');

export async function addPasskey() {
  const { startRegistration } = await webauthn();
  const optionsJSON = await api<Parameters<typeof startRegistration>[0]['optionsJSON']>('passkeyRegisterOptions', {});
  const response = await startRegistration({ optionsJSON });
  const r = await api<{ ok: boolean; passkeys: number }>('passkeyRegister', { response });
  meCache = null;
  return r;
}

export async function removePasskeys() {
  await api('passkeyRemoveAll', {});
  meCache = null;
}

/** Sign in with a passkey. `autofill` waits quietly for the browser's suggestion in the email field. */
export async function passkeySignIn(autofill = false, opts: { news?: () => boolean } = {}) {
  const { startAuthentication, browserSupportsWebAuthnAutofill } = await webauthn();
  if (autofill && !(await browserSupportsWebAuthnAutofill())) return false;
  const optionsJSON = await api<Parameters<typeof startAuthentication>[0]['optionsJSON']>('passkeyLoginOptions', {});
  const response = await startAuthentication({ optionsJSON, useBrowserAutofill: autofill });
  await api('passkeyLogin', { response, ...(opts.news?.() ? { news: true } : {}) });
  await afterSignIn();
  return true;
}

/* ---------- Friends ---------- */
export interface Friend {
  id: string;
  /** Their username. */
  name: string;
  /** The name they chose to show, if any. */
  display?: string | null;
  avatar?: string | null;
  streak: number;
  /** The last day that counted toward their streak (their own local date). */
  sday: string | null;
  /** Today's score per game (0-100). */
  today: Partial<Record<GameId, number>>;
  nudgeable: boolean;
  nudged: boolean;
}
export interface FriendsInfo {
  name: string | null;
  code: string | null;
  friends: Friend[];
  /** People waiting for you to accept. */
  requests?: PlayerCard[];
}
/** What anyone may see of an account before being friends: name, username and traveller. */
export interface PlayerCard {
  id: string;
  name: string;
  username: string;
  avatar: string | null;
}
export interface SearchResult extends PlayerCard {
  state: 'none' | 'sent' | 'received' | 'friend' | 'you';
}
export interface FriendProfile extends Profile {
  id: string;
  avatar: string | null;
  streak: number;
  sday: string | null;
}
export const friends = (day: string) => api<FriendsInfo>(`friends&day=${encodeURIComponent(day)}`);
export const setUsername = (name: string) => api<{ ok: boolean; name: string }>('profile', { name });
export const inviteCode = (rotate = false) => api<{ code: string }>('invite', rotate ? { rotate: true } : {});
export const invitePreview = (code: string) => api<{ name: string; self: boolean; avatar?: string | null }>('invitePreview', { code });
export const addFriend = (code: string) => api<{ ok: boolean; name: string; already?: boolean }>('addFriend', { code });
export const removeFriend = (id: string) => api<{ ok: boolean }>('removeFriend', { id });
export const nudge = (id: string, day: string) => api<{ ok: boolean; delivered: boolean; why?: 'limit' | 'server' | 'phone' | 'none' }>('nudge', { id, day });
export const searchPlayers = (q: string) => api<{ results: SearchResult[] }>('search', { q }).then((r) => r.results ?? []);
export const requestFriend = (username: string) => api<{ ok: boolean; state: 'sent' | 'friend' }>('requestFriend', { username });
export const acceptFriend = (id: string) => api<{ ok: boolean; name: string }>('acceptFriend', { id });
export const declineFriend = (id: string) => api<{ ok: boolean }>('declineFriend', { id });
export const cancelRequest = (id: string) => api<{ ok: boolean }>('cancelRequest', { id });
export const friendRequests = () => api<{ incoming: PlayerCard[]; outgoing: PlayerCard[] }>('requests');
export const friendProfile = (id: string) => api<FriendProfile>('friendProfile', { id });
/** Change any of your profile's fields; returns the profile as saved. */
export async function setProfile(patch: Partial<Pick<Profile, 'display' | 'fact' | 'fav' | 'countries'>>) {
  const r = await api<{ ok: boolean; profile: Profile & { avatar?: string | null } }>('setProfile', patch);
  meCache = null;
  return r.profile;
}
/** A change that hasn't reached the account yet. Until it does, this device's look wins. */
const UNSAVED = 'avatar-unsaved';
export const markLookUnsaved = () => save(UNSAVED, true);
function forgetLook() {
  remove('avatar');
  remove(UNSAVED);
}
export async function saveAvatar(avatar: string) {
  await api<{ ok: boolean }>('avatar', { avatar });
  // A newer look picked while this one was uploading is still unsaved.
  if (savedLook() === avatar) remove(UNSAVED);
}
/** The account's traveller wins, unless this device has a newer one still to upload. */
export async function syncLook(who: Me): Promise<void> {
  if (!who.signedIn) return;
  if (isLook(who.avatar) && !load(UNSAVED, false)) return saveLook(who.avatar);
  const local = savedLook();
  if (local) await saveAvatar(local).catch(() => {});
}
export const inviteUrl = (code: string) => `${location.origin}/friends?add=${encodeURIComponent(code)}`;

/** A cancelled Face ID prompt isn't an error worth showing. */
export const isCancel = (e: unknown) => e instanceof Error && (e.name === 'NotAllowedError' || e.name === 'AbortError' || /cancel|abort|not allowed/i.test(e.message));
