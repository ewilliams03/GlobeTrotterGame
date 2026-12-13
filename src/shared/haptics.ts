// Feedback for taps and answers: a sound everywhere (unless turned off), plus a vibration on
// devices that support the Vibration API (Android; iPhone browsers don't allow it).
// Vibration never fires for reduced-motion users.
import { sound } from './sound';

const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');

function buzz(pattern: number | number[]): void {
  if (reduce.matches || typeof navigator.vibrate !== 'function') return;
  // Browsers only allow vibration after a real user gesture; skip until then.
  const activation = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
  if (activation && !activation.hasBeenActive) return;
  try {
    navigator.vibrate(pattern);
  } catch {
    /* unsupported */
  }
}

export const haptic = {
  tap: () => {
    sound.tap();
    buzz(6);
  },
  select: () => {
    sound.select();
    buzz(4);
  },
  /** Something picked up by pressing and holding it (a row to drag). */
  lift: () => {
    sound.select();
    buzz(12);
  },
  success: () => {
    sound.right();
    buzz([10, 40, 18]);
  },
  error: () => {
    sound.wrong();
    buzz([70, 50, 70]);
  },
};
