import '../shared/base';
import './account.css';
import { signInForm } from '../shared/signin';
import { me, accountsEnabled, history, signOut, deleteAccount, downloadData, setEmailPrefs, addPasskey, removePasskeys, passkeysAvailable, biometricName, isCancel, type Me, type Score } from '../shared/account';
import { GAMES, gradeFor, bandOf } from '../shared/grades';
import { reminderControl, pushKey } from '../shared/reminders';
import { traveller, travellerBuilder, myLook } from '../shared/avatar';
import { saveAvatar, syncLook, markLookUnsaved, isHomeScreenApp } from '../shared/account';
import { streakNow } from '../shared/streak';
import { streakFlame, nextMilestone } from '../shared/flame';
import { haptic } from '../shared/haptics';
import { refreshTabFace } from '../shared/nav';
import '../shared/growth.css';

const root = document.getElementById('account')!;

/* ---------- Invite links (/account?add=<code>) now live on the Friends tab ---------- */
{
  const add = new URL(location.href).searchParams.get('add');
  if (add) location.replace(`/friends?add=${encodeURIComponent(add)}`);
}
const leaving = new URL(location.href).searchParams.has('add');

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
const statusLine = () => {
  const p = el('p', 'si-status');
  p.setAttribute('role', 'status');
  return p;
};
const fail = (p: HTMLElement, err: unknown) => {
  p.dataset.kind = 'error';
  p.textContent = err instanceof Error ? err.message : 'Something went wrong. Please try again.';
};

async function render(fresh = false) {
  let who: Me;
  try {
    who = await me(fresh);
  } catch {
    return unreachable();
  }
  if (who.signedIn) await signedIn(who);
  else await signedOut();
  showEmailNotice();
}

/* ---------- Arrived from an email's unsubscribe link (/account?emails=confirm&u=&t=) ---------- */
const unsubLink = (() => {
  const u = new URL(location.href);
  const v = u.searchParams.get('emails');
  if (v === null) return null;
  const link = { kind: v, u: u.searchParams.get('u') ?? '', t: u.searchParams.get('t') ?? '' };
  for (const k of ['emails', 'u', 't']) u.searchParams.delete(k);
  window.history.replaceState(window.history.state, '', u.pathname + u.search + u.hash);
  return link;
})();
function showEmailNotice() {
  if (!unsubLink || root.querySelector('.acct-notice')) return;
  const box = el('div', 'acct-notice');
  const msg = el('p', 'si-status');
  msg.setAttribute('role', 'status');
  if (unsubLink.kind !== 'confirm') {
    msg.textContent = 'That unsubscribe link didn’t work. Sign in and untick “Email me” on this page.';
    box.append(msg);
  } else {
    const stop = el('button', 'btn btn-primary', 'Stop Trotle emails');
    stop.type = 'button';
    box.append(el('p', 'account-text', 'Stop streak and news emails from Trotle? Sign-in codes still work.'), stop, msg);
    stop.addEventListener('click', async () => {
      stop.disabled = true;
      try {
        const q = new URLSearchParams({ a: 'unsub', u: unsubLink.u, t: unsubLink.t });
        const r = await fetch(`/api/account?${q}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
        await r.text().catch(() => '');
        if (!r.ok) throw new Error('unsub failed');
        stop.remove();
        msg.dataset.kind = 'ok';
        msg.textContent = 'You’re unsubscribed. Trotle won’t send you streak or news emails.';
        const sw = root.querySelector<HTMLInputElement>('#acct-news');
        if (sw) sw.checked = false;
      } catch {
        stop.disabled = false;
        msg.dataset.kind = 'error';
        msg.textContent = 'That didn’t work. Please try again, or sign in and untick “Email me” below.';
      }
    });
  }
  root.prepend(box);
}

/** The server couldn't be asked. Say so, rather than showing a signed-in player the sign-in form. */
function unreachable() {
  const retry = button('Try again', 'btn btn-primary');
  retry.addEventListener('click', () => {
    retry.disabled = true;
    void render(true);
  });
  root.replaceChildren(
    el('p', 'eyebrow', 'Your account'),
    el('h1', '', "Couldn't reach your account"),
    el('p', 'account-lede', 'Check your connection and try again. Your scores are safe, and games keep working in the meantime.'),
    retry,
  );
  document.title = 'Your account · Trotle';
}

async function signedOut() {
  if (!(await accountsEnabled())) {
    root.replaceChildren(el('p', 'eyebrow', 'Your account'), el('h1', '', 'Accounts are coming soon'), el('p', 'account-lede', "Soon you'll be able to keep your scores on every device. Until then, everything still works without one, and today's results are kept on this device."));
    return;
  }
  const h1 = el('h1', '', 'Sign in');
  const lede = el(
    'p',
    'account-lede',
    isHomeScreenApp()
      ? 'This Home Screen app keeps its own sign-in, separate from Safari. Sign in here once and it stays signed in. New here? The same two steps create your account.'
      : "Keep your daily scores on every device and see how you're improving. New here? The same two steps create your account.",
  );
  const form = signInForm({ autofill: true, onDone: () => void render(true) });
  root.replaceChildren(el('p', 'eyebrow', 'You'), travellerCard(false), h1, lede, form, aboutLink());
  document.title = 'Sign in · Trotle';
}

/** Your traveller, your streak, and the builder to change how you look. */
function travellerCard(signedInNow: boolean): HTMLElement {
  const card = el('section', 'tv-card');
  card.setAttribute('aria-label', 'Your traveller');
  const face = el('div', 'tv-face');
  face.append(traveller(myLook(), 96));
  const s = streakNow();
  const info = el('div');
  const line = el('p', 'tv-streak', s.current >= 1 ? `${s.current}-day streak` : 'No streak yet');
  line.prepend(streakFlame(s.current, 44));
  const next = nextMilestone(s.current);
  const grows = s.current >= 1 && next ? `Your flame grows at ${next} days.` : s.current ? 'Your flame is as big as it gets.' : 'Play any game each day to light your flame.';
  info.append(line, el('p', 'tv-note', s.best > s.current ? `${grows} Your best is ${s.best} days.` : grows));
  const change = button('Change look');
  change.setAttribute('aria-expanded', 'false');
  info.append(change);
  const top = el('div', 'tv-top');
  top.append(face, info);
  const msg = el('p', 'tv-note tv-error');
  msg.setAttribute('role', 'status');
  let timer = 0;
  const builder = travellerBuilder((look) => {
    haptic.select();
    face.replaceChildren(traveller(look, 96));
    refreshTabFace(look);
    if (!signedInNow) return;
    markLookUnsaved(); // in case they leave before the save below runs
    // Save once the tapping settles.
    clearTimeout(timer);
    msg.textContent = '';
    timer = window.setTimeout(() => void saveAvatar(look).catch(() => (msg.textContent = "Couldn't save your look to your account just now. It's kept on this device.")), 600);
  });
  builder.hidden = true;
  change.addEventListener('click', () => {
    haptic.tap();
    builder.hidden = !builder.hidden;
    change.setAttribute('aria-expanded', String(!builder.hidden));
    change.textContent = builder.hidden ? 'Change look' : 'Done';
  });
  card.append(top, builder, msg);
  return card;
}

function aboutLink(): HTMLElement {
  const p = el('p', 'account-text');
  const a = el('a', '', 'About Trotle');
  a.href = '/about';
  p.append(a);
  return p;
}

async function signedIn(who: Me) {
  document.title = 'Your account · Trotle';
  await syncLook(who);
  refreshTabFace(myLook());
  const h1 = el('h1', '', 'Your account');
  const as = el('p', 'account-lede');
  as.append('Signed in as ', Object.assign(el('strong'), { textContent: who.email ?? 'you' }), '.');

  /* ---------- Record ---------- */
  const record = el('section', 'account-section');
  record.setAttribute('aria-labelledby', 'acct-record');
  const recH = el('h2', '', 'Your record');
  recH.id = 'acct-record';
  record.append(recH, await history().then(recordTable, () => el('p', 'account-text', "Couldn't load your record just now. Reload the page to try again.")));

  /* ---------- Face ID ---------- */
  const face = el('section', 'account-section');
  face.setAttribute('aria-labelledby', 'acct-face');
  const name = biometricName();
  const faceH = el('h2', '', 'Quick sign-in');
  faceH.id = 'acct-face';
  const faceText = el('p', 'account-text');
  const faceActions = el('div', 'account-actions');
  const faceMsg = statusLine();
  const can = await passkeysAvailable();
  const n = who.passkeys ?? 0;
  faceText.textContent = n
    ? `${name} or a passkey is set up for ${n === 1 ? 'one device' : `${n} devices`}. On those, you can sign in without waiting for an email.`
    : can
      ? `Sign in with ${name} instead of waiting for an email code.`
      : 'This device doesn’t offer Face ID, Touch ID or Windows Hello sign-in. Email codes always work.';
  if (can) {
    const add = button(n ? `Add ${name} on this device` : `Use ${name}`, n ? 'btn' : 'btn btn-primary');
    add.addEventListener('click', async () => {
      add.disabled = true;
      try {
        await addPasskey();
        await render(true);
      } catch (err) {
        add.disabled = false;
        if (!isCancel(err)) fail(faceMsg, err);
      }
    });
    faceActions.append(add);
  }
  if (n) {
    const off = button('Turn off quick sign-in', 'btn btn-ghost');
    off.addEventListener('click', async () => {
      off.disabled = true;
      try {
        await removePasskeys();
        await render(true);
      } catch (err) {
        off.disabled = false;
        fail(faceMsg, err);
      }
    });
    faceActions.append(off);
  }
  face.append(faceH, faceText, faceActions, faceMsg);

  /* ---------- Streak reminders on this device ---------- */
  const remind = el('section', 'account-section');
  remind.setAttribute('aria-labelledby', 'acct-remind');
  const remindH = el('h2', '', 'Streak reminders');
  remindH.id = 'acct-remind';
  const control = reminderControl("One evening reminder on this device, only on days you haven't played yet.");
  remind.append(remindH, control ?? el('p', 'account-text', "This browser can't show notifications. On iPhone, add Trotle to your Home Screen from Safari's share menu first."));
  // Reminders aren't set up on the server yet: hide the whole section, not just the button.
  if (control) void pushKey().then((k) => { if (!k) remind.hidden = true; });

  /* ---------- Data and sign out ---------- */
  const data = el('section', 'account-section');
  data.setAttribute('aria-labelledby', 'acct-data');
  const dataH = el('h2', '', 'Your data');
  dataH.id = 'acct-data';
  const dataText = el('p', 'account-text');
  dataText.append('We keep your email (encrypted), your scores and streak, your username and friends if you use them, your email choice, and when your account was made and last used. ');
  const pl = el('a', '', 'How we handle it');
  pl.href = '/privacy#accounts';
  dataText.append(pl, '.');
  const dataActions = el('div', 'account-actions');
  const dataMsg = statusLine();
  const dl = button('Download my data');
  dl.addEventListener('click', async () => {
    dl.disabled = true;
    try {
      await downloadData();
    } catch (err) {
      fail(dataMsg, err);
    } finally {
      dl.disabled = false;
    }
  });
  const out = button('Sign out');
  out.addEventListener('click', async () => {
    out.disabled = true;
    await signOut().catch(() => {});
    await render(true);
  });
  const del = button('Delete account', 'btn btn-ghost account-danger');
  del.addEventListener('click', () => {
    const confirmBox = el('div', 'account-confirm');
    confirmBox.setAttribute('role', 'group');
    confirmBox.setAttribute('aria-label', 'Confirm deleting your account');
    const p = el('p', '', 'This deletes your account, your saved scores and any Face ID or passkey sign-in, for good. Scores on this device stay until you clear them.');
    const yes = button('Delete everything', 'btn account-danger-solid');
    const no = button('Keep my account', 'btn btn-ghost');
    no.addEventListener('click', () => {
      confirmBox.remove();
      del.hidden = false;
      del.focus();
    });
    yes.addEventListener('click', async () => {
      yes.disabled = no.disabled = true;
      try {
        await deleteAccount();
        root.replaceChildren(el('p', 'eyebrow', 'Your account'), el('h1', '', 'Account deleted'), el('p', 'account-lede', 'Your account and saved scores are gone. Thanks for playing.'), Object.assign(el('a', 'btn btn-primary', 'Back to the games'), { href: '/' }));
      } catch (err) {
        yes.disabled = no.disabled = false;
        fail(dataMsg, err);
      }
    });
    const row = el('div', 'account-actions');
    row.append(yes, no);
    confirmBox.append(p, row);
    del.hidden = true;
    data.append(confirmBox);
    no.focus();
  });
  dataActions.append(dl, out, del);
  data.append(dataH, dataText, dataActions, dataMsg);

  /* ---------- Emails ---------- */
  const mail = el('section', 'account-section');
  mail.setAttribute('aria-labelledby', 'acct-mail');
  const mailH = el('h2', '', 'Emails');
  mailH.id = 'acct-mail';
  const mailLabel = el('label', 'si-check');
  const mailBox = el('input');
  Object.assign(mailBox, { type: 'checkbox', id: 'acct-news', checked: who.news === true });
  mailLabel.append(mailBox, el('span', '', 'Email me about new games and when my streak is about to end.'));
  const mailNote = el('p', 'si-note', 'At most one streak email a day, only on days you haven’t played and only if reminders aren’t on for any of your devices. Sign-in codes are always sent.');
  const mailMsg = statusLine();
  mailBox.addEventListener('change', async () => {
    const want = mailBox.checked;
    mailBox.disabled = true;
    mailMsg.textContent = '';
    try {
      await setEmailPrefs(want);
      mailMsg.dataset.kind = 'ok';
      mailMsg.textContent = want ? 'Done. We’ll email you about new games and your streak.' : 'Done. No more emails except sign-in codes.';
    } catch (err) {
      mailBox.checked = !want;
      fail(mailMsg, err);
    } finally {
      mailBox.disabled = false;
    }
  });
  mail.append(mailH, mailLabel, mailNote, mailMsg);

  /* ---------- Friends have their own tab ---------- */
  const friendsLink = el('a', 'btn', 'Your friends');
  friendsLink.href = '/friends';
  const settings = el('h2', 'acct-group', 'Settings');

  root.replaceChildren(h1, as, travellerCard(true), friendsLink, record, settings, face, remind, mail, data, aboutLink());
}

function recordTable(scores: Score[]): HTMLElement {
  if (!scores.length) {
    const p = el('p', 'account-text', 'No saved scores yet. Finish any game and it shows up here.');
    return p;
  }
  const days = new Set(scores.map((s) => s.day)).size;
  const wrap = el('div');
  const sum = el('p', 'account-text');
  sum.textContent = `${scores.length} ${scores.length === 1 ? 'game' : 'games'} over ${days} ${days === 1 ? 'day' : 'days'}.`;
  const list = el('ol', 'account-record');
  list.setAttribute('role', 'list');
  for (const g of GAMES) {
    const mine = scores.filter((s) => s.game === g.id);
    const li = el('li');
    const nameEl = el('a', 'account-game', g.name);
    nameEl.href = `/games/${g.id}`;
    const meta = el('span', 'account-meta');
    if (mine.length) {
      const avg = Math.round(mine.reduce((n, s) => n + s.pct, 0) / mine.length);
      const best = Math.max(...mine.map((s) => s.pct));
      meta.textContent = `${mine.length} played · best ${best}%`;
      const chip = el('span', 'account-chip', gradeFor(avg));
      chip.dataset.band = bandOf(gradeFor(avg));
      chip.title = `Average ${avg}%`;
      chip.setAttribute('aria-label', `Average grade ${gradeFor(avg)}, ${avg}%`);
      li.append(el('span', 'account-game-wrap'), chip);
      li.firstElementChild!.append(nameEl, meta);
    } else {
      meta.textContent = 'Not played yet';
      const wrapName = el('span', 'account-game-wrap');
      wrapName.append(nameEl, meta);
      li.append(wrapName);
    }
    list.append(li);
  }
  wrap.append(sum, list);
  return wrap;
}

// On the way to the Friends tab: don't start loading this page.
if (!leaving) void render();
