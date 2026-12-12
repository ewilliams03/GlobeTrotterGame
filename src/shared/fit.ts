// Phones: the on-screen keyboard is part of the game's layout. While a guess box has focus and the
// keyboard is up, <html> gets .kb-open and --vvh (the height still visible above the keyboard) and
// --vvt (how far iOS has panned the view). The game CSS then pins the top bar and the board to that
// visible strip and switches to a compact layout, so the clues, the box and its button all stay on
// screen above the keyboard and nothing hides behind it.
//
// iOS doesn't shrink the page for the keyboard; it only shrinks window.visualViewport, and it may
// pan the view to reveal the focused box. The compact layout is applied the moment the box gets
// focus (with the keyboard height from last time, or a careful guess), before iOS decides whether
// to pan, so the box is already high enough that it doesn't need to.

const root = document.documentElement;
const PHONE = window.matchMedia('(max-width: 640px)');
const TOUCH = window.matchMedia('(pointer: coarse)');
const SAVED = 'gg:kb-visible';

const isGuessBox = (el: Element | null): el is HTMLInputElement =>
  el instanceof HTMLInputElement && !el.disabled && !el.readOnly && (el.type === 'text' || el.type === 'search') && !!el.closest('.board');

let open = false;
let settle = 0;

function remembered(): number {
  try {
    return Number(localStorage.getItem(SAVED)) || 0;
  } catch {
    return 0;
  }
}
function remember(h: number) {
  try {
    localStorage.setItem(SAVED, String(Math.round(h)));
  } catch {
    /* storage blocked */
  }
}

function set(h: number, top: number) {
  root.style.setProperty('--vvh', `${Math.round(h)}px`);
  root.style.setProperty('--vvt', `${Math.max(0, Math.round(top))}px`);
}

function close() {
  if (!open) return;
  open = false;
  window.clearTimeout(settle);
  root.classList.remove('kb-open');
  root.style.removeProperty('--vvh');
  root.style.removeProperty('--vvt');
}

/** Reads the visual viewport: is a keyboard covering part of the screen while a guess box has focus? */
function measure() {
  const vv = window.visualViewport;
  if (!vv || !PHONE.matches || !isGuessBox(document.activeElement)) return close();
  if (Math.abs(vv.scale - 1) > 0.01) return; // pinch-zoomed: leave the layout alone
  const covered = window.innerHeight - vv.height;
  if (covered > 120) {
    open = true;
    window.clearTimeout(settle);
    root.classList.add('kb-open');
    set(vv.height, vv.offsetTop);
    remember(vv.height);
    // iOS sometimes scrolls the page itself to reveal the box; the pinned layout makes that pointless.
    if (window.scrollY > 0) window.scrollTo(0, 0);
  } else if (open) {
    // The keyboard went away (Done pressed, hardware keyboard) but the box still has focus.
    close();
  }
}

export function keyboardFit() {
  const vv = window.visualViewport;
  if (!vv) return;
  vv.addEventListener('resize', measure);
  vv.addEventListener('scroll', measure);
  window.addEventListener('orientationchange', close);

  document.addEventListener('focusin', (e) => {
    if (!isGuessBox(e.target as Element)) return;
    measure();
    if (open || !PHONE.matches || !TOUCH.matches || navigator.webdriver) return;
    // The keyboard is on its way: compact now, before iOS works out whether the box is covered.
    const guess = remembered() || Math.round(window.innerHeight * 0.5);
    open = true;
    root.classList.add('kb-open');
    set(Math.min(guess, window.innerHeight), 0);
    // No keyboard after all (a hardware keyboard, or the box lost focus at once): undo it.
    settle = window.setTimeout(() => {
      if (window.innerHeight - (window.visualViewport?.height ?? window.innerHeight) <= 120) close();
    }, 900);
  });
  document.addEventListener('focusout', () => {
    // Focus moving from one guess box to another (or a tap on Guess that refocuses) keeps it open.
    window.setTimeout(() => {
      if (!isGuessBox(document.activeElement)) close();
    }, 250);
  });
  // Guess and Skip beside the box: pressing them keeps the focus (and the keyboard) in the box,
  // so the layout doesn't jump between keyboard and no keyboard on every guess.
  document.addEventListener('pointerdown', (e) => {
    if (open && (e.target as Element | null)?.closest?.('.guess .btn')) e.preventDefault();
  });
}
