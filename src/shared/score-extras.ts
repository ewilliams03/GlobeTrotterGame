// Extras on a finished game: how the score compares with today's players, a few numbers from the
// player's own history when signed in, and a one-line offer to save scores when not.
import './account.css';
import { topShare, playedElsewhere, type GameId } from './grades';
import { betterThan, accountsEnabled, signedInHint, saveScores, history, passkeysAvailable, biometricName, addPasskey, isCancel, me, ApiError, type Score } from './account';
import { load, save } from './storage';
import { icon } from './icons';
import { streakNow } from './streak';

const SNOOZE = 'save-snooze';
const SNOOZE_DAYS = 14;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text) n.textContent = text;
  return n;
};

/** Where the extras go: in the result's action column, under Home and Share. */
const slot = (box: HTMLElement) => box.closest('.result')?.querySelector<HTMLElement>('.result-actions') ?? box.parentElement!;

export async function enhance(box: HTMLElement, game: GameId, pct: number, day: string) {
  // Already played today on another device: that score stands. A replay here (one finished behind
  // the "already played" card, say) is never shown as today's result or saved over it.
  if (playedElsewhere(game, day)) return;
  // 1. Everyone: today's standing.
  const rank = box.querySelector<HTMLElement>('.grade-rank');
  if (rank) void betterThan(game, pct).then((n) => rank.replaceChildren('Top ', Object.assign(el('strong'), { textContent: `${topShare(n)}%` }), ' of players today'));

  // 2. Signed in: save today's score and show a few numbers from past days.
  // The hint can be missing while the sign-in cookie is still good, so ask the server when unsure.
  if (signedInHint() || (await me().catch(() => ({ signedIn: false }))).signedIn) {
    try {
      await saveScores([{ day, game, pct }]);
      slot(box).append(await historyTiles(game, pct, day));
      return;
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 401)) {
        slot(box).append(el('p', 'result-history-note', "Couldn't save this one to your account. It's still kept on this device."));
        return;
      }
      /* signed out somewhere else: fall through to the offer */
    }
  }

  // 3. Not signed in: a one-line, dismissible offer.
  const snoozed = load<number>(SNOOZE, 0);
  if (snoozed && Date.now() - snoozed < SNOOZE_DAYS * 86_400_000) return;
  if (!(await accountsEnabled())) return;
  slot(box).append(offer(game, pct, day));
}

/** Your average and best in this game (today included), and your Trotle streak. */
async function historyTiles(game: GameId, pct: number, day: string): Promise<HTMLElement> {
  const scores: Score[] = await history().catch(() => []);
  const byDay = new Map<string, number>();
  for (const s of scores) if (s.game === game) byDay.set(s.day, s.pct);
  byDay.set(day, byDay.get(day) ?? pct);
  const all = [...byDay.values()];
  const avg = Math.round(all.reduce((a, b) => a + b, 0) / all.length);
  const best = Math.max(...all);
  const streak = Math.max(1, streakNow().current);
  const dl = el('dl', 'result-history');
  dl.setAttribute('aria-label', 'Your history');
  for (const [label, value] of [
    ['Your average', `${avg}%`],
    [pct >= best && all.length > 1 ? 'New best' : 'Your best', `${best}%`],
    ['Day streak', String(streak)],
  ]) {
    const d = el('div');
    d.append(el('dt', '', label), el('dd', '', value));
    dl.append(d);
  }
  return dl;
}

function offer(game: GameId, pct: number, day: string): HTMLElement {
  const wrap = el('div', 'save-offer');
  const head = el('div', 'save-offer-head');
  const open = el('button', 'save-offer-open');
  open.type = 'button';
  open.setAttribute('aria-expanded', 'false');
  open.append(el('span', 'save-offer-title', 'Save your scores'), el('span', 'save-offer-sub', 'Free. See your average, best and streak.'));
  const close = el('button', 'save-offer-close');
  close.type = 'button';
  close.setAttribute('aria-label', 'Not now');
  close.append(icon('close', 16));
  head.append(open, close);
  const body = el('div', 'save-offer-body');
  body.hidden = true;
  wrap.append(head, body);

  close.addEventListener('click', () => {
    save(SNOOZE, Date.now());
    wrap.remove();
  });

  open.addEventListener('click', async () => {
    if (!body.hidden) return;
    open.setAttribute('aria-expanded', 'true');
    close.hidden = true;
    const { signInForm } = await import('./signin');
    body.append(
      signInForm({
        compact: true,
        onDone: async () => {
          wrap.replaceChildren(await done(game, pct, day));
          wrap.querySelector<HTMLElement>('.save-done-title')?.focus();
        },
      }),
    );
    body.hidden = false;
    body.querySelector<HTMLInputElement>('input')?.focus();
  });
  return wrap;
}

async function done(game: GameId, pct: number, day: string): Promise<HTMLElement> {
  const out = el('div', 'save-done');
  const title = el('p', 'save-done-title', 'Saved. Your scores now follow you to any device.');
  title.tabIndex = -1;
  out.append(title, await historyTiles(game, pct, day));
  // Offer Face ID / Touch ID / Windows Hello for next time, if this device has it and none is set up.
  const [can, who] = await Promise.all([passkeysAvailable(), me(true).catch(() => ({ signedIn: false, passkeys: 0 }))]);
  if (can && who.signedIn && !who.passkeys) {
    const name = biometricName();
    const btn = el('button', 'btn btn-ghost save-face', `Use ${name} next time`);
    btn.type = 'button';
    const msg = el('p', 'si-status');
    msg.setAttribute('role', 'status');
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      try {
        await addPasskey();
        btn.remove();
        msg.dataset.kind = 'ok';
        msg.textContent = `All set. Next time, tap "Sign in with ${name}".`;
      } catch (err) {
        btn.disabled = false;
        if (!isCancel(err)) {
          msg.dataset.kind = 'error';
          msg.textContent = err instanceof Error ? err.message : 'Something went wrong.';
        }
      }
    });
    out.append(btn, msg);
  }
  return out;
}
