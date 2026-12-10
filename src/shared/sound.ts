// Small sound effects, synthesised on the spot (no audio files). On unless the player turns them
// off with the speaker button in the header.
const KEY = 'gg:sound';

function saved(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
}

let muted = !saved();
let ctx: AudioContext | null = null;

export const soundOn = () => !muted;

export function setSound(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    /* storage blocked: the choice lasts for this page only */
  }
  muted = !on;
  unlock();
}

// Browsers only let audio start from a real tap or key press, so the context is made then.
function unlock() {
  if (muted) return;
  try {
    ctx ??= new AudioContext();
    // Also wakes it after iOS interrupts audio (a call, switching apps).
    if (ctx.state !== 'running') void ctx.resume();
  } catch {
    /* no Web Audio: stay silent */
  }
}
// iOS counts the end of a tap as the gesture, not the start, so listen for both.
for (const type of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) window.addEventListener(type, unlock, { capture: true, passive: true });

/** One note: pitch in Hz, optionally sliding to another, starting `at` seconds from now. */
function note(freq: number, at: number, length: number, volume: number, wave: OscillatorType = 'sine', slideTo?: number) {
  if (muted || !ctx) return;
  const t = ctx.currentTime + at;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = wave;
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + length);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(volume, t + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + length + 0.02);
}

export const sound = {
  tap: () => note(520, 0, 0.05, 0.04, 'triangle'),
  select: () => note(660, 0, 0.045, 0.035, 'triangle'),
  // A bright two-note ding.
  right: () => {
    note(880, 0, 0.16, 0.12);
    note(1318.5, 0.08, 0.32, 0.12);
  },
  // A short, low double thud.
  wrong: () => {
    note(220, 0, 0.12, 0.09, 'square', 180);
    note(165, 0.13, 0.18, 0.09, 'square', 120);
  },
  // A little climb when a game is finished, after the last answer's ding has had its moment.
  finish: () => [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => note(f, 0.45 + i * 0.11, i === 3 ? 0.5 : 0.18, 0.1, 'triangle')),
};
