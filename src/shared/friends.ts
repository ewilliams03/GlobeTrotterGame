// Friends, the shared pieces: a friend's live streak, the streak badge, the username form, the
// invite link (share sheet or clipboard) and the "Add Sam as a friend?" card for invite links.
// The Friends tab itself is src/friends-page.
import './account.css';
import { setUsername, invitePreview, addFriend, inviteUrl, ApiError, type Friend } from './account';
import { dayKey } from './daily';
import { haptic } from './haptics';
import { traveller, lookFor } from './avatar';
import { streakFlame } from './flame';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text) n.textContent = text;
  return n;
};
const button = (text: string, cls = 'btn') => {
  const b = el('button', cls, text);
  b.type = 'button';
  return b;
};
const errText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong. Please try again.');

const yesterday = (day: string) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

/** A streak: the flame and the number (read aloud as "6-day streak"). */
export function streakBadge(days: number): HTMLElement {
  const badge = el('span', 'fr-streak');
  badge.append(streakFlame(days, 22), String(days), el('span', 'visually-hidden', '-day streak'));
  return badge;
}

/** A friend's streak as it stands for the viewer today (0 once a day has been missed). */
export const liveStreak = (f: Pick<Friend, 'streak' | 'sday'>, today = dayKey()) => (f.sday && f.sday >= yesterday(today) ? f.streak : 0);

/** Username form. Calls onDone with the saved name. */
export function usernameForm(onDone: (name: string) => void, current: string | null = null): HTMLElement {
  const form = el('form', 'si-step fr-name');
  form.noValidate = true;
  const id = `fr-name-${Math.random().toString(36).slice(2, 7)}`;
  const label = el('label', 'si-label', current ? 'Your username' : 'Pick a username your friends will see');
  label.htmlFor = id;
  const input = el('input', 'si-input');
  Object.assign(input, { id, name: 'username', value: current ?? '', maxLength: 20, minLength: 3, spellcheck: false, placeholder: 'e.g. map_nerd' });
  input.setAttribute('autocomplete', 'username');
  input.setAttribute('autocapitalize', 'off');
  input.pattern = '[A-Za-z0-9_]{3,20}';
  const save = el('button', 'btn btn-primary', current ? 'Save' : 'Save name');
  save.type = 'submit';
  const row = el('div', 'si-row');
  row.append(input, save);
  const note = el('p', 'si-note', 'Letters, numbers and underscores. Friends can find you by it.');
  const msg = el('p', 'si-status');
  msg.setAttribute('role', 'status');
  form.append(label, row, note, msg);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = input.value.trim().replace(/^@/, '');
    if (!/^[A-Za-z0-9_]{3,20}$/.test(name)) {
      msg.dataset.kind = 'error';
      msg.textContent = 'Use 3 to 20 letters, numbers or underscores.';
      return;
    }
    save.disabled = true;
    msg.textContent = '';
    try {
      const r = await setUsername(name);
      haptic.success();
      onDone(r.name);
    } catch (err) {
      msg.dataset.kind = 'error';
      msg.textContent = errText(err);
      save.disabled = false;
    }
  });
  return form;
}

/**
 * Send your invite link: the phone's share sheet (Messages, WhatsApp, contacts…) where there is
 * one, otherwise copied to the clipboard. iPhone Safari has no contacts API, so this is the way in.
 */
export async function shareInvite(code: string, msg: HTMLElement): Promise<void> {
  haptic.tap();
  const url = inviteUrl(code);
  const text = 'Add me on Trotle so we can see each other’s daily geography scores and streaks.';
  msg.textContent = '';
  try {
    if (typeof navigator.share === 'function') {
      await navigator.share({ title: 'Trotle', text, url });
      return;
    }
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') return;
  }
  try {
    await navigator.clipboard.writeText(`${text} ${url}`);
    msg.dataset.kind = 'ok';
    msg.textContent = 'Invite link copied. Send it to a friend.';
  } catch {
    msg.dataset.kind = '';
    msg.textContent = `Your invite link: ${url}`;
  }
}

/**
 * The card for an invite link (/friends?add=<code>), for a signed-in player.
 * Asks for a username first if needed. Calls onDone when finished either way.
 */
export async function inviteCard(code: string, onDone: () => void): Promise<HTMLElement> {
  const card = el('section', 'fr-invite');
  card.setAttribute('aria-live', 'polite');
  let name: string;
  let look: string;
  try {
    const p = await invitePreview(code);
    if (p.self) {
      card.append(el('h2', '', 'That’s your own invite link'), el('p', 'account-text', 'Send it to a friend. When they open it, you’ll be friends.'));
      return card;
    }
    name = p.name;
    look = p.avatar ?? lookFor(p.name);
  } catch (err) {
    card.append(el('h2', '', 'Invite link not found'), el('p', 'account-text', errText(err)));
    return card;
  }
  const h = el('h2', '', `Add ${name} as a friend?`);
  const text = el('p', 'account-text', 'You’ll see each other’s scores and streaks each day, and can nudge each other to play.');
  const msg = el('p', 'si-status');
  msg.setAttribute('role', 'status');
  const add = button('Add friend', 'btn btn-primary');
  const no = button('Not now');
  const actions = el('div', 'account-actions');
  actions.append(add, no);
  no.addEventListener('click', onDone);
  const doAdd = async () => {
    add.disabled = true;
    try {
      const r = await addFriend(code);
      haptic.success();
      card.replaceChildren(traveller(look, 72), el('h2', '', r.already ? `You and ${r.name} are already friends` : `You and ${r.name} are now friends`), el('p', 'account-text', 'You’ll find them in your list below.'));
      setTimeout(onDone, 1200);
    } catch (err) {
      add.disabled = false;
      if (err instanceof ApiError && err.status === 409 && /username/i.test(err.message)) {
        actions.replaceWith(usernameForm(() => void doAdd()));
        return;
      }
      msg.dataset.kind = 'error';
      msg.textContent = errText(err);
    }
  };
  add.addEventListener('click', () => {
    haptic.tap();
    void doAdd();
  });
  card.append(traveller(look, 72), h, text, actions, msg);
  return card;
}
