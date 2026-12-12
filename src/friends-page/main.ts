// The Friends tab: today's leaderboard of you and your friends, search by username, friend
// requests, and invites by link (the phone's share sheet). Tap a friend for their profile.
// Signed-out visitors see an example of what they'd get, then the sign-in form. Invite links land
// here (/friends?add=<code>).
import '../shared/base';
import '../shared/account.css';
import '../account/account.css';
import { signInForm } from '../shared/signin';
import {
  me, accountsEnabled, invitePreview, syncLook, friends, inviteCode, searchPlayers, requestFriend, acceptFriend, declineFriend, cancelRequest, nudge,
  ApiError, type Me, type Friend, type FriendsInfo, type PlayerCard, type SearchResult,
} from '../shared/account';
import { inviteCard, usernameForm, shareInvite, liveStreak, streakBadge } from '../shared/friends';
import { traveller, lookFor, myLook, savedLook } from '../shared/avatar';
import { readToday } from '../shared/grades';
import { streakNow } from '../shared/streak';
import { dayKey } from '../shared/daily';
import { haptic } from '../shared/haptics';
import { shareNudge, nudgeShareNote } from '../shared/share';
import { refreshTabFace } from '../shared/nav';
import { el, button, errText, uiIcon, iconButton, row, group, appBar, statusLine } from '../account/ui';
import { openFriend } from './profile';

const root = document.getElementById('friends-page')!;

/* ---------- Invite links ---------- */
// Kept for this browser tab, so it survives signing in (which can take a trip to the inbox).
const ADD_KEY = 'gg:add';
let memory: string | null = null;
{
  const u = new URL(location.href);
  const add = u.searchParams.get('add');
  if (add && /^[A-Za-z0-9_-]{10}$/.test(add)) {
    memory = add;
    try {
      sessionStorage.setItem(ADD_KEY, add);
    } catch {
      /* storage blocked: the link still works this once */
    }
  }
  if (u.searchParams.has('add')) {
    u.searchParams.delete('add');
    window.history.replaceState(window.history.state, '', u.pathname + u.search + u.hash);
  }
}
function pendingAdd(): string | null {
  try {
    return sessionStorage.getItem(ADD_KEY) ?? memory;
  } catch {
    return memory;
  }
}
function clearPendingAdd() {
  memory = null;
  try {
    sessionStorage.removeItem(ADD_KEY);
  } catch {
    /* nothing kept */
  }
}

async function render(fresh = false) {
  let who: Me;
  try {
    who = await me(fresh);
  } catch {
    const retry = button('Try again', 'btn btn-primary');
    retry.addEventListener('click', () => {
      retry.disabled = true;
      void render(true);
    });
    const box = el('div', 'empty');
    box.append(el('h1', 'empty-title', "Couldn't reach your friends"), el('p', 'empty-text', 'Check your connection and try again. Games keep working in the meantime.'), retry);
    root.replaceChildren(appBar({ title: 'Friends' }), box);
    return;
  }
  if (who.signedIn) await signedIn(who);
  else await signedOut();
}

/* ---------- Signed out ---------- */
/** Three made-up friends, so a newcomer can see what this page is for. */
function example(): HTMLElement {
  const box = el('figure', 'fr-example');
  box.append(el('figcaption', '', 'Example'));
  const rows = (
    [
      ['Sam', 12, '5 games · 82% average'],
      ['Priya', 6, 'Hasn’t played yet. Streak at risk.'],
      ['Leo', 3, '2 games · 64% average'],
    ] as const
  ).map(([name, streak, line]) => {
    const r = row({ lead: traveller(lookFor(name), 44), title: name, sub: line, trail: streakBadge(streak) });
    r.classList.add('fr-li');
    return r;
  });
  box.append(group(rows));
  return box;
}

async function signedOut() {
  document.title = 'Friends · Trotle';
  const bar = appBar({ title: 'Friends' });
  if (!(await accountsEnabled())) {
    const box = el('div', 'signin-screen');
    box.append(el('h1', '', 'Friends are coming soon'), el('p', 'account-lede', 'Every game still works without an account.'));
    root.replaceChildren(bar, box);
    return;
  }
  const screen = el('section', 'signin-screen');
  const h1 = el('h1', '', 'Play with friends');
  const lede = el('p', 'account-lede', 'See your friends’ scores and streaks every day, and nudge them before they lose one. Sign in or make a free account with your email.');
  const form = signInForm({ autofill: true, onDone: () => void render(true) });
  const code = pendingAdd();
  screen.append(h1, lede);
  root.replaceChildren(bar, screen, ...(code ? [] : [example()]), formWrap(form));
  if (code) {
    invitePreview(code).then(
      (p) => {
        h1.textContent = `Add ${p.name} on Trotle`;
        lede.textContent = `Sign in or make a free account, and you and ${p.name} can see each other’s daily scores and streaks. The same two steps make your account.`;
        h1.before(traveller(p.avatar ?? lookFor(p.name), 96));
      },
      () => clearPendingAdd(),
    );
  }
}
const formWrap = (form: HTMLElement) => {
  const w = el('div', 'signin-screen');
  w.append(form);
  return w;
};

/* ---------- Signed in ---------- */
interface Ranked {
  id: string | null; // null: you
  name: string;
  username: string;
  look: string;
  streak: number;
  today: Record<string, number>;
  friend?: Friend;
}
const scoreOf = (r: Ranked) => {
  const v = Object.values(r.today);
  return v.length ? 1e6 + v.length * 1e3 + v.reduce((a, b) => a + b, 0) / v.length : r.streak;
};

async function signedIn(who: Me) {
  document.title = 'Friends · Trotle';
  void syncLook(who).then(() => savedLook() && refreshTabFace(myLook()));
  const day = dayKey();

  const inviteMsg = statusLine();
  let code: string | null = null;
  const share = async () => {
    code ??= await inviteCode().then((r) => r.code).catch(() => null);
    if (code) await shareInvite(code, inviteMsg);
  };
  const shareTop = iconButton('share', 'Invite friends');
  shareTop.addEventListener('click', () => void share());
  const bar = appBar({ title: 'Friends', heading: true, actions: [shareTop] });

  /* Search by username */
  const searchBox = el('form', 'search fr-search');
  searchBox.setAttribute('role', 'search');
  searchBox.noValidate = true;
  const input = el('input', 'search-input');
  Object.assign(input, { type: 'search', maxLength: 20, placeholder: 'Search by username', autocomplete: 'off', spellcheck: false, enterKeyHint: 'search' });
  input.setAttribute('aria-label', 'Search by username');
  input.setAttribute('autocapitalize', 'off');
  const clear = iconButton('close', 'Clear search', 'icon-btn search-clear');
  clear.hidden = true;
  searchBox.append(uiIcon('search'), input, clear);
  const results = el('div', 'fr-results');
  results.setAttribute('aria-live', 'polite');
  results.hidden = true;

  const panel = el('div', 'fr-panel');
  panel.id = 'friends';

  root.replaceChildren(bar, searchBox, results, panel);

  /* ----- The main panel: invite card, requests, today's leaderboard, invite button ----- */
  let info: FriendsInfo | null = null;
  const draw = async () => {
    try {
      info = await friends(day);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return void render(true);
      panel.replaceChildren(el('p', 'fr-hint', "Couldn't load your friends just now. Pull down or reload to try again."));
      return;
    }
    code = info.code ?? code;
    const parts: HTMLElement[] = [];

    // Opened from someone's invite link: ask first.
    const pending = pendingAdd();
    if (pending) {
      const card = await inviteCard(pending, () => {
        clearPendingAdd();
        void draw();
      });
      if (!card.querySelector('button')) clearPendingAdd();
      parts.push(card);
    }

    if (!info.name) {
      searchBox.hidden = true;
      const card = el('section', 'fr-name-card');
      card.append(el('h2', '', 'Choose a username'), el('p', '', 'Friends find you by your username and see it next to your scores.'), usernameForm(() => void draw()));
      parts.push(card);
      panel.replaceChildren(...parts);
      return;
    }
    searchBox.hidden = false;

    if (info.requests?.length) parts.push(requestsGroup(info.requests));

    const mine = readToday();
    const s = streakNow();
    const you: Ranked = {
      id: null,
      name: 'You',
      username: info.name,
      look: myLook(),
      streak: s.current,
      today: Object.fromEntries(Object.entries(mine).map(([g, r]) => [g, r!.pct])),
    };
    const list: Ranked[] = [
      you,
      ...info.friends.map((f) => ({ id: f.id, name: f.display || f.name, username: f.name, look: f.avatar ?? lookFor(f.name), streak: liveStreak(f, day), today: f.today as Record<string, number>, friend: f })),
    ].sort((a, b) => scoreOf(b) - scoreOf(a) || (a.id === null ? -1 : b.id === null ? 1 : a.name.localeCompare(b.name)));

    if (!info.friends.length) {
      const empty = el('div', 'empty');
      const b = button('Invite friends', 'btn btn-primary');
      b.addEventListener('click', () => void share());
      empty.append(el('p', 'empty-title', 'No friends yet'), el('p', 'empty-text', 'Invite friends with your link, or search for their username above. Once they accept, you’ll see each other’s scores here.'), b, inviteMsg);
      parts.push(group(list.map((r) => rankRow(r, 0))), empty);
      empty.classList.add('fr-empty');
    } else {
      let rank = 0;
      parts.push(group(list.map((r) => rankRow(r, Object.keys(r.today).length ? ++rank : 0)), { title: 'Today', id: 'fr-today' }));
      const cta = el('div', 'fr-invite-cta');
      const b = button('Invite friends', 'btn btn-primary');
      b.addEventListener('click', () => void share());
      cta.append(b, inviteMsg);
      parts.push(cta);
    }
    panel.replaceChildren(...parts);
  };

  const requestsGroup = (reqs: PlayerCard[]) => {
    const rows = reqs.map((p) => {
      const accept = button('Accept', 'btn btn-ink fr-pill');
      accept.setAttribute('aria-label', `Accept ${p.name}`);
      const decline = iconButton('close', `Decline ${p.name}`, 'icon-btn');
      const side = el('span', 'fr-req-actions');
      side.append(accept, decline);
      const r = row({ lead: traveller(p.avatar ?? lookFor(p.username), 44), title: p.name, sub: `@${p.username}`, trail: side });
      r.classList.add('fr-req');
      const act = async (fn: () => Promise<unknown>, ok: () => void) => {
        accept.disabled = decline.disabled = true;
        try {
          await fn();
          ok();
          void draw();
        } catch (err) {
          accept.disabled = decline.disabled = false;
          r.querySelector('.lg-sub')!.textContent = errText(err);
        }
      };
      accept.addEventListener('click', () => void act(() => acceptFriend(p.id), () => haptic.success()));
      decline.addEventListener('click', () => void act(() => declineFriend(p.id), () => haptic.tap()));
      return r;
    });
    return group(rows, { title: 'Requests', id: 'fr-requests' });
  };

  const rankRow = (r: Ranked, rank: number): HTMLLIElement => {
    const li = el('li', 'has-lead fr-li');
    const item = el('div', 'fr-item');
    const played = Object.keys(r.today);
    const avg = played.length ? Math.round(Object.values(r.today).reduce((a, b) => a + b, 0) / played.length) : 0;
    const open = r.id ? el('button', 'fr-open') : el('a', 'fr-open');
    if (open instanceof HTMLButtonElement) open.type = 'button';
    else open.href = '/account';
    const lead = el('span', 'lg-lead');
    lead.append(traveller(r.look, 44));
    const text = el('span', 'lg-text');
    const sub = played.length
      ? `${played.length} ${played.length === 1 ? 'game' : 'games'} · ${avg}% average`
      : r.id === null
        ? 'You haven’t played yet today.'
        : r.streak >= 1
          ? 'Hasn’t played yet. Streak at risk.'
          : 'Hasn’t played yet today.';
    text.append(el('span', 'lg-title', r.name), el('span', 'lg-sub', sub));
    open.append(el('span', 'fr-rank', rank ? String(rank) : ''), lead, text);
    open.setAttribute('aria-label', `${rank ? `${rank}. ` : ''}${r.name}${r.id ? `, @${r.username}` : ''}. ${sub}${r.streak >= 1 ? ` ${r.streak}-day streak.` : ''}`);
    const side = el('span', 'fr-side');
    const status = el('p', 'fr-status');
    status.setAttribute('role', 'status');
    const f = r.friend;
    // The streak stays in sight, with a nudge beside it while it's at risk.
    if (r.streak >= 1) side.append(streakBadge(r.streak));
    if (f && !played.length) {
      const b = button(f.nudged ? 'Nudged' : 'Nudge', 'btn fr-nudge');
      b.disabled = f.nudged;
      b.setAttribute('aria-label', f.nudged ? `Nudged ${r.name}` : `Nudge ${r.name} to play today`);
      b.addEventListener('click', async () => {
        haptic.tap();
        if (!f.nudgeable && !f.nudged) {
          status.textContent = nudgeShareNote(await shareNudge(), r.name);
          return;
        }
        b.disabled = true;
        try {
          const res = await nudge(f.id, day);
          f.nudged = true;
          b.textContent = 'Nudged';
          status.textContent = res.delivered ? 'Sent.' : "Couldn't reach their device. Try again tomorrow.";
        } catch (err) {
          if (err instanceof ApiError && err.status === 409) b.textContent = 'Nudged';
          else {
            b.disabled = false;
            status.textContent = errText(err);
          }
        }
      });
      side.append(b);
    }
    if (f) open.addEventListener('click', () => openFriend(f, day, () => void draw()));
    item.append(open, side);
    li.append(item, status);
    return li;
  };

  /* ----- Search ----- */
  let timer = 0;
  let asked = '';
  const hint = (text: string) => results.replaceChildren(el('p', 'fr-hint', text));
  const runSearch = async (q: string) => {
    asked = q;
    let found: SearchResult[];
    try {
      found = await searchPlayers(q);
    } catch (err) {
      if (asked === q) hint(errText(err));
      return;
    }
    if (asked !== q) return; // a newer search is on its way
    if (!found.length) return hint(`No one found with a username starting “${q}”.`);
    results.replaceChildren(group(found.map(resultRow), { title: 'Results', id: 'fr-found', cls: 'is-quiet' }));
  };
  const onInput = () => {
    const q = input.value.trim().replace(/^@/, '');
    clear.hidden = !input.value;
    clearTimeout(timer);
    const searching = !!q;
    results.hidden = !searching;
    panel.hidden = searching;
    if (!searching) return results.replaceChildren();
    if (!/^[A-Za-z0-9_]*$/.test(q)) return hint('Usernames use only letters, numbers and underscores.');
    if (q.length < 3) return hint('Type at least 3 letters of a username.');
    timer = window.setTimeout(() => void runSearch(q.toLowerCase()), 250);
  };
  input.addEventListener('input', onInput);
  searchBox.addEventListener('submit', (e) => {
    e.preventDefault();
    input.blur();
  });
  clear.addEventListener('click', () => {
    input.value = '';
    onInput();
    void draw();
    input.focus();
  });

  const resultRow = (p: SearchResult) => {
    const side = el('span', 'fr-req-actions');
    const r = row({ lead: traveller(p.avatar ?? lookFor(p.username), 44), title: p.name, sub: `@${p.username}`, trail: side });
    const drawSide = (state: SearchResult['state']) => {
      p.state = state;
      if (state === 'you' || state === 'friend') return side.replaceChildren(el('span', 'lg-trail-text', state === 'you' ? 'You' : 'Friends'));
      const b = button(state === 'none' ? 'Add' : state === 'sent' ? 'Requested' : 'Accept', `btn fr-pill${state === 'sent' ? '' : ' btn-ink'}`);
      b.setAttribute('aria-label', state === 'none' ? `Add ${p.name} as a friend` : state === 'sent' ? `Cancel request to ${p.name}` : `Accept ${p.name}`);
      b.addEventListener('click', async () => {
        haptic.tap();
        b.disabled = true;
        try {
          if (state === 'none') {
            const res = await requestFriend(p.username);
            if (res.state === 'friend') haptic.success();
            drawSide(res.state === 'friend' ? 'friend' : 'sent');
          } else if (state === 'sent') {
            await cancelRequest(p.id);
            drawSide('none');
          } else {
            await acceptFriend(p.id);
            haptic.success();
            drawSide('friend');
          }
        } catch (err) {
          b.disabled = false;
          r.querySelector('.lg-sub')!.textContent = errText(err);
        }
      });
      side.replaceChildren(b);
    };
    drawSide(p.state);
    return r;
  };

  await draw();
}

void render();
