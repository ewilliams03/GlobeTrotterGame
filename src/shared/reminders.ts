// Streak reminders by notification. Anyone can turn them on (no account needed).
// iPhone and iPad only allow notifications from the home-screen app, so in a Safari tab the
// button explains how to add Trotle to the Home Screen first.
import { load, save, remove } from './storage';
import { dayKey } from './daily';
import { streakNow } from './streak';
import { haptic } from './haptics';
import { signedInHint } from './account';
import { icon } from './icons';
import './growth.css';

interface PushState {
  id: string;
  /** The server key this device signed up with. A new key in Vercel means signing up again. */
  key?: string;
}
const KEY = 'push';
export type ReminderState = 'on' | 'off' | 'install-first' | 'blocked' | 'unsupported';

const ios = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export function reminderState(): ReminderState {
  if (ios() && !standalone()) return 'install-first';
  if (!supported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  return load<PushState | null>(KEY, null) && Notification.permission === 'granted' ? 'on' : 'off';
}

async function post<T = { id?: string }>(action: string, body: unknown): Promise<T> {
  const res = await fetch(`/api/push?a=${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    credentials: 'same-origin',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || "Couldn't turn on reminders. Please try again.");
  return data as T;
}

const b64ToBytes = (b64: string) => {
  const s = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};

const lastPlayed = (): string | undefined => {
  const s = streakNow();
  return s.playedToday ? dayKey() : s.current ? dayKey(new Date(Date.now() - 86_400_000)) : undefined;
};

/** The server's push key, fetched once (null if reminders aren't set up on the server). */
let keyPromise: Promise<string | null> | null = null;
export function pushKey(): Promise<string | null> {
  keyPromise ??= fetch('/api/push?a=key', { credentials: 'same-origin' })
    // Always read the body: an unread error reply stays open in the browser.
    .then(async (r) => {
      const data = (await r.json().catch(() => ({}))) as { key?: string };
      return r.ok ? data.key || null : null;
    })
    .catch(() => {
      keyPromise = null;
      return null;
    });
  return keyPromise;
}

/** Whether a subscription was made with this server key (unknown counts as no). */
function madeWith(sub: PushSubscription, key: string): boolean {
  const had = sub.options?.applicationServerKey;
  if (!had) return false;
  const a = new Uint8Array(had);
  const b = b64ToBytes(key);
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

const subscribeBody = (sub: PushSubscription) => ({ sub: sub.toJSON(), tz: Intl.DateTimeFormat().resolvedOptions().timeZone, last: lastPlayed(), streak: streakNow().current });

/**
 * This device's reminder id, signed up again first if the server's keys changed since it signed
 * up (a subscription made with the old key can never receive anything). Best effort: if signing up
 * again fails, the old id comes back and a test says whether it still reaches.
 */
async function currentId(): Promise<string | null> {
  const st = load<PushState | null>(KEY, null);
  if (!st) return null;
  const key = await pushKey();
  if (!key || st.key === key || typeof Notification === 'undefined' || Notification.permission !== 'granted') return st.id;
  try {
    const reg = await navigator.serviceWorker.getRegistration('/');
    if (!reg) return st.id;
    let sub = await reg.pushManager.getSubscription();
    if (sub && !madeWith(sub, key)) {
      await sub.unsubscribe().catch(() => false);
      sub = null;
    }
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) });
    // Always tell the server, even when the subscription already has the new key: an earlier try
    // (or another tab) may have subscribed and never reached it. An unchanged address gets the same id.
    const { id } = await post('subscribe', { ...subscribeBody(sub), renew: true });
    if (!id) return st.id;
    if (id !== st.id) void post('unsubscribe', { id: st.id }).catch(() => {});
    save(KEY, { id, key } satisfies PushState);
    return id;
  } catch {
    return st.id;
  }
}

/** What the server's test notification did: sent, or the push service's refusal code. */
export interface TestResult {
  sent: boolean;
  status?: number;
  /** The server's own keys were refused (an owner fix, not the player's). */
  keys?: boolean;
}

/** Send this device a notification now, so the player can see reminders work. */
export async function sendTest(): Promise<TestResult> {
  const id = await currentId();
  if (!id) throw new Error('Reminders are off on this device.');
  return post<TestResult>('test', { id });
}

/** One line on how the test went. */
export function testNote(r: TestResult | null): string {
  if (!r) return 'Reminders are on.';
  if (r.sent) return 'Done. A test notification is on its way.';
  if (r.keys) return 'Reminders are on, but Trotle couldn’t send a test notification. Please try again later.';
  return `Reminders are on, but this device didn’t accept a test notification${r.status ? ` (error ${r.status})` : ''}. Try turning them off and on again.`;
}

/**
 * Ask for permission, subscribe and register this device, then send a test notification so the
 * player sees it work straight away. Must run from a tap. Resolves to the test's result (null if
 * the test couldn't be asked for; reminders are on either way).
 */
export async function turnOn(): Promise<TestResult | null> {
  // The permission prompt must come straight from the tap (iPhone refuses it after any wait).
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error(permission === 'denied' ? 'Notifications are blocked for this site. You can allow them in your settings.' : 'Reminders stay off.');
  const key = await pushKey();
  if (!key) throw new Error('Reminders are not available yet. Please try again later.');
  const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  await navigator.serviceWorker.ready;
  // A subscription left from an older server key can't receive anything: replace it.
  let sub = await reg.pushManager.getSubscription();
  if (sub && !madeWith(sub, key)) {
    await sub.unsubscribe().catch(() => false);
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) });
  const { id } = await post('subscribe', subscribeBody(sub));
  if (id) save(KEY, { id, key } satisfies PushState);
  return id ? sendTest().catch(() => null) : null;
}

export async function turnOff(): Promise<void> {
  const st = load<PushState | null>(KEY, null);
  remove(KEY);
  try {
    const reg = await navigator.serviceWorker.getRegistration('/');
    await (await reg?.pushManager.getSubscription())?.unsubscribe();
  } catch {
    /* already gone */
  }
  if (st) await post('unsubscribe', { id: st.id }).catch(() => {});
}

/** After a game is finished: tell the server this device played today, so no reminder is sent. */
export function reportPlayed() {
  if (!load<PushState | null>(KEY, null)) return;
  void currentId()
    .then((id) => (id ? post('played', { id, last: dayKey(), streak: streakNow().current }) : null))
    .catch((e: Error) => {
      if (/off on this device/.test(e.message)) remove(KEY);
    });
}

/** After signing in: re-register so this device's reminders (and friends' nudges) reach the account. */
export async function relinkReminders() {
  if (reminderState() !== 'on') return;
  try {
    // Signs up again under a new server key if needed; otherwise re-registers the same address.
    const before = load<PushState | null>(KEY, null)?.id;
    if ((await currentId()) !== before) return;
    const reg = await navigator.serviceWorker.getRegistration('/');
    const sub = await reg?.pushManager.getSubscription();
    if (sub) await post('subscribe', subscribeBody(sub));
  } catch {
    /* best effort */
  }
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text) n.textContent = text;
  return n;
};

/**
 * A small "Remind me" control. `pitch` is the line shown before reminders are on.
 * Renders nothing where notifications can't work at all. With `onClose`, it has an X to wave it off.
 */
export function reminderControl(pitch = "Get a reminder before your streak ends.", opts: { onClose?: () => void } = {}): HTMLElement | null {
  const state = reminderState();
  if (state === 'unsupported') return null;
  const box = el('div', 'remind');
  if (opts.onClose) {
    box.classList.add('has-close');
    const close = el('button', 'remind-close');
    close.type = 'button';
    close.setAttribute('aria-label', 'Not now');
    close.append(icon('close', 16));
    close.addEventListener('click', () => {
      haptic.tap();
      box.remove();
      opts.onClose?.();
    });
    box.append(close);
  }
  const text = el('p', 'remind-text');
  const status = el('p', 'remind-status');
  status.setAttribute('role', 'status');
  const btn = el('button', 'btn btn-ghost remind-btn');
  btn.type = 'button';

  const draw = (s: ReminderState) => {
    box.dataset.state = s;
    if (s === 'on') {
      text.textContent = "Reminders are on. We'll nudge you in the evening if you haven't played.";
      btn.textContent = 'Turn off';
    } else if (s === 'blocked') {
      text.textContent = 'Notifications are blocked for Trotle. Allow them in your browser or phone settings to get streak reminders.';
      btn.hidden = true;
    } else if (s === 'install-first') {
      text.textContent = pitch;
      btn.textContent = 'Turn on reminders';
    } else {
      text.textContent = pitch;
      btn.textContent = 'Turn on reminders';
    }
  };
  draw(state);
  // Hide the offer if the server isn't set up for reminders yet.
  if (state === 'off' || state === 'install-first') void pushKey().then((k) => k || box.remove());

  btn.addEventListener('click', async () => {
    haptic.tap();
    const s = reminderState();
    if (s === 'install-first') {
      box.querySelector('.remind-steps')?.remove();
      const steps = el('ol', 'remind-steps');
      steps.append(
        el('li', '', 'Tap the Share button in Safari.'),
        el('li', '', 'Choose "Add to Home Screen".'),
        el('li', '', 'Open Trotle from your Home Screen and tap "Turn on reminders" there.'),
      );
      text.textContent = 'On iPhone and iPad, reminders work from the Trotle app on your Home Screen:';
      btn.hidden = true;
      box.append(steps);
      if (!signedInHint()) box.append(el('p', 'remind-status', 'The Home Screen app keeps its own progress. Sign in first so your streak comes with you.'));
      return;
    }
    btn.disabled = true;
    status.textContent = '';
    try {
      const test = s === 'on' ? (await turnOff(), null) : await turnOn();
      draw(reminderState());
      if (reminderState() === 'on') status.textContent = testNote(test);
    } catch (e) {
      draw(reminderState());
      status.textContent = e instanceof Error ? e.message : "Couldn't change reminders.";
    } finally {
      btn.disabled = false;
    }
  });
  box.append(text, btn, status);
  return box;
}
