// The site moved from dailyworldquiz.com to playtrotle.com. Browsers keep saved progress
// (streaks, today's games, past grades) separately per address, so a visit to the old address
// hands that progress to the new one in the URL fragment. The fragment never reaches any
// server: it goes from this browser to this browser. Search engines get a plain 308 instead
// (see vercel.json). Must be the first module evaluated on every page.
const NEW_ORIGIN = 'https://playtrotle.com';
const OLD_HOST = /(^|\.)dailyworldquiz\.com$/;
const TAG = '#gg-move=';
const PREFIX = 'gg:';
const IMPORTED = 'gg:moved-in';
// Not carried: the signed-in hint (sign-in cookies don't move, so the new address starts signed out).
const SKIP = new Set(['gg:acct']);

function encode(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decode(data: string): string {
  const bin = atob(data.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

function leaveOldHost(): boolean {
  if (!OLD_HOST.test(location.hostname)) return false;
  const saved: Record<string, string> = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i) ?? '';
      if (key.startsWith(PREFIX) && !SKIP.has(key)) saved[key] = localStorage.getItem(key) ?? '';
    }
  } catch {
    /* storage blocked: move without progress */
  }
  const hash = Object.keys(saved).length ? TAG + encode(JSON.stringify(saved)) : location.hash;
  location.replace(NEW_ORIGIN + location.pathname + location.search + hash);
  return true;
}

function arriveOnNewHost(): void {
  if (!location.hash.startsWith(TAG)) return;
  try {
    // Only the first hand-off counts, and it never overwrites anything already saved here.
    if (!localStorage.getItem(IMPORTED)) {
      const saved = JSON.parse(decode(location.hash.slice(TAG.length))) as Record<string, unknown>;
      for (const [key, value] of Object.entries(saved)) {
        if (key.startsWith(PREFIX) && !SKIP.has(key) && typeof value === 'string' && localStorage.getItem(key) === null) {
          localStorage.setItem(key, value);
        }
      }
      localStorage.setItem(IMPORTED, '1');
    }
  } catch {
    /* malformed or storage blocked: start fresh */
  }
  history.replaceState(history.state, '', location.pathname + location.search);
}

/** True while this page is about to be replaced by the same page on the new address. */
export const MOVING = leaveOldHost();
if (!MOVING) arriveOnNewHost();
