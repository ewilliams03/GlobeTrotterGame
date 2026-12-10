// Friends panel: today's scores and streaks of the people you've added, with a Nudge button for
// friends who haven't played yet. Also the "Add Sam as a friend?" card for invite links.
import './account.css';
import './growth.css';
import { friends, setUsername, inviteCode, inviteUrl, invitePreview, addFriend, removeFriend, nudge, ApiError, type Friend, type FriendsInfo } from './account';
import { GAMES, type GameId } from './grades';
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
/** A friend's streak as it stands for the viewer today (0 once a day has been missed). */
/** A friend's streak: the flame and the number (read aloud as "6-day streak"). */
export function streakBadge(days: number): HTMLElement {
  const badge = el('span', 'fr-streak');
  badge.append(streakFlame(days, 26), String(days), el('span', 'visually-hidden', '-day streak'));
  return badge;
}

export const liveStreak = (f: Friend, today = dayKey()) => (f.sday && f.sday >= yesterday(today) ? f.streak : 0);
const gameName = (id: string) => GAMES.find((g) => g.id === id)?.name ?? id;

/** Username form. Calls onDone with the saved name. */
export function usernameForm(onDone: (name: string) => void, current: string | null = null): HTMLElement {
  const form = el('form', 'si-step fr-name');
  form.noValidate = true;
  const id = `fr-name-${Math.random().toString(36).slice(2, 7)}`;
  const label = el('label', 'si-label', current ? 'Your username' : 'Pick a username your friends will see');
  label.htmlFor = id;
  const input = el('input', 'si-input');
  Object.assign(input, { id, name: 'username', value: current ?? '', maxLength: 20, minLength: 3, spellcheck: false, placeholder: 'e.g. map_nerd' });
  input.setAttribute('autocomplete', 'nickname');
  input.setAttribute('autocapitalize', 'off');
  input.pattern = '[A-Za-z0-9_]{3,20}';
  const save = el('button', 'btn btn-primary', current ? 'Save' : 'Save name');
  save.type = 'submit';
  const row = el('div', 'si-row');
  row.append(input, save);
  const note = el('p', 'si-note', 'Letters, numbers and underscores. Only your friends see it.');
  const msg = el('p', 'si-status');
  msg.setAttribute('role', 'status');
  form.append(label, row, note, msg);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = input.value.trim();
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

/** Share or copy your invite link. */
function inviteButton(code: string, msg: HTMLElement, label = 'Invite a friend'): HTMLButtonElement {
  const b = button(label, 'btn btn-primary');
  b.addEventListener('click', async () => {
    haptic.tap();
    const url = inviteUrl(code);
    const text = 'Add me on Trotle so we can see each other’s daily geography scores and streaks.';
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) {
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
  });
  return b;
}

function friendRow(f: Friend, day: string, manage: boolean, refresh: () => void): HTMLElement {
  const li = el('li', 'fr-row');
  const streak = liveStreak(f, day);
  const played = Object.keys(f.today) as GameId[];
  const who = el('div', 'fr-who');
  who.append(el('span', 'fr-name-text', f.name));
  if (streak >= 1) who.append(streakBadge(streak));
  let what: HTMLElement = el('p', 'fr-today');
  if (played.length) {
    const avg = Math.round(played.reduce((s, g) => s + (f.today[g] ?? 0), 0) / played.length);
    // Tap to see each game's score (works on phones, unlike a hover tooltip).
    what = el('details', 'fr-today');
    const sum = el('summary', '', `${played.length} ${played.length === 1 ? 'game' : 'games'} today · ${avg}% average`);
    const list = el('ul', 'fr-games');
    for (const g of played) list.append(el('li', '', `${gameName(g)}: ${f.today[g]}%`));
    what.append(sum, list);
  } else {
    what.textContent = streak >= 1 ? "Hasn't played yet. Streak at risk." : "Hasn't played yet today.";
    what.dataset.idle = '';
  }
  const actions = el('div', 'fr-actions');
  const status = el('span', 'fr-status');
  status.setAttribute('role', 'status');
  if (!played.length) {
    if (f.nudged) actions.append(Object.assign(button('Nudged', 'btn btn-ghost fr-nudge'), { disabled: true }));
    else if (f.nudgeable) {
      const b = button('Nudge', 'btn btn-ghost fr-nudge');
      b.setAttribute('aria-label', `Nudge ${f.name} to play today`);
      b.addEventListener('click', async () => {
        haptic.tap();
        b.disabled = true;
        try {
          const r = await nudge(f.id, day);
          b.textContent = 'Nudged';
          status.textContent = r.delivered ? 'Sent.' : "Couldn't reach their device. Try again tomorrow.";
        } catch (err) {
          if (err instanceof ApiError && err.status === 409) b.textContent = 'Nudged';
          else {
            b.disabled = false;
            status.textContent = errText(err);
          }
        }
      });
      actions.append(b);
    } else actions.append(el('span', 'fr-note', 'Reminders off'));
  }
  if (manage) {
    const rm = button('Remove', 'si-link fr-remove');
    rm.setAttribute('aria-label', `Remove ${f.name} from your friends`);
    rm.addEventListener('click', async () => {
      if (!confirm(`Remove ${f.name} from your friends? You'll both stop seeing each other's scores.`)) return;
      rm.disabled = true;
      try {
        await removeFriend(f.id);
        refresh();
      } catch (err) {
        rm.disabled = false;
        status.textContent = errText(err);
      }
    });
    actions.append(rm);
  }
  li.append(traveller(f.avatar ?? lookFor(f.name), 40), who, what, actions, status);
  return li;
}

/** Played today first (most games, then best average), then live streaks, then everyone else. */
function order(list: Friend[], day: string) {
  const score = (f: Friend) => {
    const v = Object.values(f.today) as number[];
    return v.length ? 1e6 + v.length * 1e3 + v.reduce((a, b) => a + b, 0) / v.length : liveStreak(f, day);
  };
  return [...list].sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name));
}

/**
 * The friends panel. `manage` (account page) adds Remove buttons, renaming and a new-link button.
 * Renders into `root`, replacing its contents.
 */
export async function renderFriends(root: HTMLElement, opts: { manage?: boolean } = {}) {
  const day = dayKey();
  const refresh = () => void renderFriends(root, opts);
  let info: FriendsInfo;
  try {
    info = await friends(day);
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return root.replaceChildren();
    root.replaceChildren(el('p', 'account-text', "Couldn't load your friends just now."));
    return;
  }
  const msg = el('p', 'si-status');
  msg.setAttribute('role', 'status');
  if (!info.name) {
    root.replaceChildren(
      el('p', 'account-text', 'See your friends’ scores and streaks every day, and nudge them when they haven’t played.'),
      usernameForm(refresh),
    );
    return;
  }
  const code = info.code ?? (await inviteCode().then((r) => r.code).catch(() => null));
  const parts: HTMLElement[] = [];
  if (!info.friends.length) {
    parts.push(el('p', 'account-text', 'No friends yet. Send your invite link: once they accept, you’ll see each other’s daily scores and streaks here.'));
  } else {
    const list = el('ol', 'fr-list');
    list.setAttribute('role', 'list');
    order(info.friends, day).forEach((f) => list.append(friendRow(f, day, !!opts.manage, refresh)));
    parts.push(list);
  }
  const actions = el('div', 'account-actions');
  if (code) actions.append(inviteButton(code, msg));
  if (opts.manage && code) {
    const rot = button('New invite link', 'btn btn-ghost');
    rot.addEventListener('click', async () => {
      if (!confirm('Make a new invite link? Your old link will stop working. Friends you already have stay.')) return;
      rot.disabled = true;
      try {
        await inviteCode(true);
        refresh();
      } catch (err) {
        rot.disabled = false;
        msg.dataset.kind = 'error';
        msg.textContent = errText(err);
      }
    });
    actions.append(rot);
  }
  parts.push(actions, msg);
  if (opts.manage) {
    const you = el('p', 'account-text fr-you');
    you.append('Friends see you as ', Object.assign(el('strong'), { textContent: info.name }), '. ');
    const change = button('Change', 'si-link fr-change');
    change.addEventListener('click', () => you.replaceWith(usernameForm(refresh, info.name)));
    you.append(change);
    parts.unshift(you);
  }
  root.replaceChildren(...parts);
}

/**
 * The card for an invite link (/account?add=<code>), for a signed-in player.
 * Asks for a username first if needed. Calls onDone when finished either way.
 */
export async function inviteCard(code: string, onDone: () => void): Promise<HTMLElement> {
  const card = el('section', 'account-section fr-invite');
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
  const text = el('p', 'account-text', `You’ll see each other’s scores and streaks each day, and can nudge each other to play.`);
  const msg = el('p', 'si-status');
  msg.setAttribute('role', 'status');
  const add = button('Add friend', 'btn btn-primary');
  const no = button('Not now', 'btn btn-ghost');
  const actions = el('div', 'account-actions');
  actions.append(add, no);
  no.addEventListener('click', onDone);
  const doAdd = async () => {
    add.disabled = true;
    try {
      const r = await addFriend(code);
      haptic.success();
      card.replaceChildren(el('h2', '', r.already ? `You and ${r.name} are already friends` : `You and ${r.name} are now friends`), el('p', 'account-text', 'You’ll find them in your friends list.'));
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
