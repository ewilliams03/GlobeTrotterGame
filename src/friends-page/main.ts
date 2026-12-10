// The Friends tab: your friends' day, invites and nudges. Signed-out visitors see an example of
// what they'd get, then the sign-in form. Invite links land here (/friends?add=<code>).
import '../shared/base';
import '../account/account.css';
import '../shared/account.css';
import '../shared/growth.css';
import { signInForm } from '../shared/signin';
import { me, accountsEnabled, invitePreview, syncLook, type Me } from '../shared/account';
import { renderFriends, inviteCard, streakBadge } from '../shared/friends';
import { traveller, lookFor, myLook, savedLook } from '../shared/avatar';
import { refreshTabFace } from '../shared/nav';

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

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text) n.textContent = text;
  return n;
};

async function render(fresh = false) {
  let who: Me;
  try {
    who = await me(fresh);
  } catch {
    const retry = el('button', 'btn btn-primary', 'Try again');
    retry.type = 'button';
    retry.addEventListener('click', () => {
      retry.disabled = true;
      void render(true);
    });
    root.replaceChildren(el('h1', '', "Couldn't reach your friends"), el('p', 'account-lede', 'Check your connection and try again. Games keep working in the meantime.'), retry);
    return;
  }
  if (who.signedIn) await signedIn(who);
  else await signedOut();
}

/** Three made-up friends, so a newcomer can see what this page is for. */
function example(): HTMLElement {
  const box = el('figure', 'fr-example');
  box.append(el('figcaption', 'fr-example-tag', 'Example'));
  const list = el('ol', 'fr-list');
  list.setAttribute('role', 'list');
  for (const [name, streak, line] of [
    ['Sam', 12, '5 games today · 82% average'],
    ['Priya', 6, "Hasn't played yet. Streak at risk."],
    ['Leo', 3, '2 games today · 64% average'],
  ] as const) {
    const li = el('li', 'fr-row');
    const who = el('div', 'fr-who');
    who.append(el('span', 'fr-name-text', name), streakBadge(streak));
    li.append(traveller(lookFor(name), 40), who, el('p', 'fr-today', line));
    list.append(li);
  }
  box.append(list);
  return box;
}

async function signedOut() {
  document.title = 'Friends · Trotle';
  if (!(await accountsEnabled())) {
    root.replaceChildren(el('h1', '', 'Friends are coming soon'), el('p', 'account-lede', 'Every game still works without an account.'));
    return;
  }
  const h1 = el('h1', '', 'Friends');
  const lede = el('p', 'account-lede', 'See your friends’ scores and streaks every day, and nudge them before they lose one. Sign in or make a free account with your email.');
  const form = signInForm({ autofill: true, onDone: () => void render(true) });
  const code = pendingAdd();
  root.replaceChildren(h1, lede, ...(code ? [form] : [example(), form]));
  if (code) {
    invitePreview(code).then(
      (p) => {
        h1.textContent = `Add ${p.name} on Trotle`;
        lede.textContent = `Sign in or create a free account, and you and ${p.name} can see each other's daily scores and streaks. The same two steps create your account.`;
        lede.before(traveller(p.avatar ?? lookFor(p.name), 96));
      },
      () => clearPendingAdd(),
    );
  }
}

async function signedIn(who: Me) {
  document.title = 'Friends · Trotle';
  void syncLook(who).then(() => savedLook() && refreshTabFace(myLook()));
  const section = el('section', 'fr-page');
  section.id = 'friends';
  section.setAttribute('aria-label', 'Your friends');
  const body = el('div', 'fr-body');
  section.append(body);
  await renderFriends(body, { manage: true });

  // Opened from someone's invite link: ask first.
  const code = pendingAdd();
  const invite: HTMLElement | null = code
    ? await inviteCard(code, () => {
        clearPendingAdd();
        invite?.remove();
        void renderFriends(body, { manage: true });
      })
    : null;
  if (code && invite && !invite.querySelector('button')) clearPendingAdd();
  root.replaceChildren(el('h1', '', 'Friends'), ...(invite ? [invite] : []), section);
}

void render();
