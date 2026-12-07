// A countdown drawn as a draining bar plus the seconds left. Time is measured from a saved start
// time, so reloading the page or switching apps doesn't pause or reset it.
export function runClock(opts: {
  root: HTMLElement; // .clock
  fill: HTMLElement; // .clock-fill
  text: HTMLElement; // .clock-text
  startedAt: number;
  seconds: number;
  onDone: () => void;
}) {
  const { root, fill, text, startedAt, seconds, onDone } = opts;
  let raf = 0;
  let lastShown = -1;
  let stopped = false;
  let backup = 0;
  const tick = () => {
    if (stopped) return;
    const left = Math.max(0, seconds - (Date.now() - startedAt) / 1000);
    fill.style.transform = `scaleX(${left / seconds})`;
    const whole = Math.ceil(left);
    if (whole !== lastShown) {
      lastShown = whole;
      text.textContent = String(whole);
      root.classList.toggle('is-low', left <= 5);
      // Screen readers hear the time at a few moments only, not every second.
      if ([30, 10, 5].includes(whole) && whole < seconds) root.setAttribute('aria-label', `${whole} seconds left`);
    }
    if (left <= 0) {
      stopped = true;
      clearInterval(backup);
      onDone();
      return;
    }
    raf = requestAnimationFrame(tick);
  };
  // Animation frames can be paused or throttled (background tabs, low-power mode), so a plain
  // timer also ticks, and the page catches up the moment it's visible again.
  const nudge = () => {
    if (!stopped) {
      cancelAnimationFrame(raf);
      tick();
    }
  };
  backup = window.setInterval(nudge, 400);
  tick();
  const onVisible = () => {
    if (!document.hidden) nudge();
  };
  document.addEventListener('visibilitychange', onVisible);
  return () => {
    stopped = true;
    cancelAnimationFrame(raf);
    clearInterval(backup);
    document.removeEventListener('visibilitychange', onVisible);
  };
}

/** Shows a full clock that hasn't started. */
export function idleClock(fill: HTMLElement, text: HTMLElement, seconds: number) {
  fill.style.transform = 'scaleX(1)';
  text.textContent = String(seconds);
}
