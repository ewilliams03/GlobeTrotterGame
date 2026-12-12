// Extras under the grade on a finished game: how the score compares with today's players,
// the player's own history when signed in, and a quiet offer to save scores when not.
import './account.css';
import { playedElsewhere, type GameId } from './grades';
import { betterThan, accountsEnabled, signedInHint, saveScores, history, pastFor, passkeysAvailable, biometricName, addPasskey, isCancel, me, ApiError } from './account';
import { load, save } from './storage';
import { icon } from './icons';
import { streakNow, streakLabel } from './streak';
import { traveller, myLook } from './avatar';
import { streakFlame } from './flame';
import { reminderControl, reminderState } from './reminders';

const SNOOZE = 'save-snooze';
const SNOOZE_DAYS = 14;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text) n.textContent = text;
  return n;
};

export async function enhance(box: HTMLElement, game: GameId, pct: number, day: string) {
  const info = box.querySelector('.grade-info');
  if (!info) return;

  // 1. Everyone: today's standing.
  const rank = el('p', 'grade-rank');
  rank.textContent = ' ';
  info.append(rank);
  void betterThan(game, pct).then((n) => {
    rank.replaceChildren('Better than ', Object.assign(el('strong'), { textContent: `${n}%` }), " of today's players");
  });

  // Everyone: the daily streak, and an offer of a reminder so it doesn't break.
  const s = streakNow();
  // Your Trotle streak (any game counts); the Game streak tile below is this game's own.
  const streakLine = el('p', 'grade-streak');
  streakLine.append(
    traveller(myLook(), 32),
    streakFlame(Math.max(1, s.current), 34),
    el('span', 'grade-streak-text', s.current >= 2 ? `${streakLabel(s)} on Trotle. Come back tomorrow to make it ${s.current + 1}.` : 'Day 1 of your Trotle streak. Come back tomorrow to make it 2.'),
  );
  info.append(streakLine);
  const remind = reminderState() === 'off' || reminderState() === 'install-first' ? reminderControl(s.current >= 2 ? `Don't lose your ${s.current}-day streak: get a reminder in the evening if you haven't played.` : 'Get a reminder in the evening so you keep your streak going.') : null;
  if (remind) box.after(remind);

  // 2. Signed in: save today's score and compare with past days.
  const mine = el('p', 'grade-mine');
  info.append(mine);
  // A replay of a game already played on another device: the first score is the one saved.
  if (playedElsewhere(game, day)) {
    await showMine(mine, game, pct, day, 'Your first score today is the one saved to your account.');
    return;
  }
  // The hint can be missing while the sign-in cookie is still good, so ask the server when unsure.
  if (signedInHint() || (await me().catch(() => ({ signedIn: false }))).signedIn) {
    try {
      await saveScores([{ day, game, pct }]);
      await showMine(mine, game, pct, day);
      return;
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 401)) {
        mine.textContent = "Couldn't save this one to your account. It's still kept on this device.";
        return;
      }
      /* signed out somewhere else: fall through to the offer */
    }
  }
  mine.remove();

  // 3. Not signed in: a small, dismissible offer below the grade.
  const snoozed = load<number>(SNOOZE, 0);
  if (snoozed && Date.now() - snoozed < SNOOZE_DAYS * 86_400_000) return;
  if (!(await accountsEnabled())) return;
  box.after(offer(game, pct, day));
}

async function showMine(p: HTMLElement, game: GameId, pct: number, day: string, firstText = "Saved to your account. From tomorrow you'll see how each day compares.") {
  const past = pastFor(await history().catch(() => []), game, day);
  if (!past) {
    p.textContent = firstText;
    return;
  }
  const diff = pct - past.avg;
  const trend = diff > 0 ? `${diff} points above` : diff < 0 ? `${-diff} points below` : 'right on';
  p.replaceChildren(
    `${trend} your average of ${past.avg}%`,
    el('span', 'grade-mine-sep', ' · '),
    pct > past.best ? 'a new personal best!' : `best ${past.best}%`,
  );
}

function offer(game: GameId, pct: number, day: string): HTMLElement {
  const wrap = el('div', 'save-offer');
  const head = el('div', 'save-offer-head');
  const open = el('button', 'save-offer-open');
  open.type = 'button';
  open.setAttribute('aria-expanded', 'false');
  open.append(el('span', 'save-offer-title', 'Keep your scores?'), el('span', 'save-offer-sub', 'Save them with your email and see how you improve.'));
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
  const mine = el('p', 'save-done-sub');
  out.append(title, mine);
  await showMine(mine, game, pct, day, "From tomorrow you'll see how each day compares with your usual.").catch(() => mine.remove());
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
