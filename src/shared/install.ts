// "Add Trotle to your Home Screen" for phones that aren't using the app yet.
// Android (Chrome, Edge, Samsung): the browser's own install prompt, one tap.
// iPhone and iPad: Safari has no way for a page to add itself, so the button shows the three
// taps it takes, with the Share step first.
import { load, save } from './storage';
import { haptic } from './haptics';
import { icon } from './icons';
import { track } from './analytics';

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const SNOOZE = 'install-snooze';
const SNOOZE_DAYS = 30;

let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault(); // keep Chrome's mini bar away: the card below asks instead
  deferred = e as InstallPromptEvent;
  listeners.forEach((f) => f());
});
window.addEventListener('appinstalled', () => {
  deferred = null;
  save(SNOOZE, Date.now());
  document.querySelectorAll('.install').forEach((n) => n.remove());
});

const ios = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isInstalled = () => {
  try {
    return window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  } catch {
    return false;
  }
};
/** Safari itself, not Chrome or Firefox on iPhone (those can't add a web app). */
const iosSafari = () => ios() && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(navigator.userAgent);
const phone = () => window.matchMedia('(pointer: coarse)').matches;

/** 'ios': show the steps; 'prompt': the browser can install in one tap; null: nothing to offer. */
export function installKind(): 'ios' | 'prompt' | null {
  if (isInstalled() || !phone()) return null;
  if (iosSafari()) return 'ios';
  return deferred ? 'prompt' : null;
}

const snoozed = () => {
  const t = load<number>(SNOOZE, 0);
  return Boolean(t) && Date.now() - t < SNOOZE_DAYS * 86_400_000;
};

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text) n.textContent = text;
  return n;
};

/** The Share icon as Safari draws it: a square with an arrow out of the top. */
const shareGlyph = () => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('width', '18');
  s.setAttribute('height', '18');
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = '<path d="M12 14V3m0 0L8 7m4-4 4 4M7 10H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2h-1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>';
  return s;
};

/**
 * The card, or null when there's nothing to offer (already installed, a laptop, snoozed).
 * `onGone` runs when it's closed or done, so the caller can show something else in its place.
 */
export function installCard(onGone?: () => void): HTMLElement | null {
  const kind = installKind();
  if (!kind || snoozed()) return null;
  const box = el('aside', 'install');
  box.setAttribute('aria-label', 'Add Trotle to your Home Screen');
  const art = el('span', 'install-icon');
  const img = el('img');
  img.src = '/apple-touch-icon.png';
  img.alt = '';
  img.width = 48;
  img.height = 48;
  art.append(img);
  const text = el('div', 'install-text');
  text.append(el('p', 'install-title', 'Get the Trotle app'), el('p', 'install-sub', 'Add it to your Home Screen: it opens full screen, and you can get streak reminders.'));
  const btn = el('button', 'btn btn-primary install-btn', 'Add to Home Screen');
  btn.type = 'button';
  const close = el('button', 'install-close');
  close.type = 'button';
  close.setAttribute('aria-label', 'Not now');
  close.append(icon('close', 16));
  const gone = () => {
    box.remove();
    onGone?.();
  };
  close.addEventListener('click', () => {
    haptic.tap();
    save(SNOOZE, Date.now());
    track({ t: 'install', step: 'dismiss' });
    gone();
  });

  btn.addEventListener('click', async () => {
    haptic.tap();
    track({ t: 'install', step: kind });
    if (kind === 'prompt') {
      // Chrome offers its prompt once per page load: if it was already used, put the card away.
      const ev = deferred;
      deferred = null;
      if (!ev) return gone();
      await ev.prompt();
      const { outcome } = await ev.userChoice.catch(() => ({ outcome: 'dismissed' as const }));
      gone();
      if (outcome !== 'accepted') save(SNOOZE, Date.now());
      return;
    }
    // iPhone: three taps in Safari.
    box.querySelector('.install-steps')?.remove();
    const steps = el('ol', 'install-steps');
    const one = el('li');
    one.append('Tap ', Object.assign(el('strong'), { textContent: '•••' }), ' next to the address bar (or the ', shareGlyph(), ' button), then ', Object.assign(el('strong'), { textContent: 'Share' }), '.');
    const two = el('li');
    two.append('Scroll down and tap ', Object.assign(el('strong'), { textContent: 'Add to Home Screen' }), '.');
    const three = el('li');
    three.append('Tap ', Object.assign(el('strong'), { textContent: 'Add' }), '. Trotle is on your Home Screen.');
    steps.append(one, two, three);
    btn.hidden = true;
    box.classList.add('is-open');
    box.append(steps);
  });

  box.append(art, text, close, btn);
  return box;
}

/** Call back when a one-tap install becomes possible (Chrome tells pages a moment after load). */
export function onInstallable(f: () => void) {
  listeners.add(f);
  return () => listeners.delete(f);
}
