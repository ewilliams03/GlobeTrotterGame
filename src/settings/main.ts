// Settings (/settings): everything about the account and this device, kept off the Profile.
// Reached from the gear on Profile and the footer. Works signed out too (device settings and a
// Sign in row). Grouped rows, like iOS Settings.
import '../shared/base';
import '../shared/account.css';
import '../account/account.css';
import {
  me, signOut, deleteAccount, downloadData, setEmailPrefs, addPasskey, removePasskeys, passkeysAvailable, biometricName, isCancel, accountsEnabled, signedInHint,
  type Me,
} from '../shared/account';
import { reminderState, turnOn, turnOff, pushKey, sendTest, testNote } from '../shared/reminders';
import { soundOn, setSound, sound } from '../shared/sound';
import { optedOut, setOptOut, gpc } from '../shared/visitor';
import { clearAll, remove } from '../shared/storage';
import { haptic } from '../shared/haptics';
import { el, button, errText, uiIcon, row, group, switchRow, sheet, appBar, statusLine } from '../account/ui';
import { feedbackForm } from './feedback';

const root = document.getElementById('settings')!;

/* ---------- Arrived from an email's unsubscribe link (/settings?emails=confirm&u=&t=) ---------- */
const unsubLink = (() => {
  const u = new URL(location.href);
  const v = u.searchParams.get('emails');
  if (v === null) return null;
  const link = { kind: v, u: u.searchParams.get('u') ?? '', t: u.searchParams.get('t') ?? '' };
  for (const k of ['emails', 'u', 't']) u.searchParams.delete(k);
  window.history.replaceState(window.history.state, '', u.pathname + u.search + u.hash);
  return link;
})();
let unsubDone = false;
function emailNotice(): HTMLElement | null {
  if (!unsubLink || unsubDone) return null;
  const box = el('div', 'st-notice acct-notice');
  const msg = statusLine();
  if (unsubLink.kind !== 'confirm') {
    msg.textContent = 'That unsubscribe link didn’t work. Sign in and turn off News emails below.';
    box.append(msg);
    return box;
  }
  const stop = button('Stop Trotle emails', 'btn btn-primary');
  box.append(el('p', 'account-text', 'Stop streak and news emails from Trotle? Sign-in codes still work.'), stop, msg);
  stop.addEventListener('click', async () => {
    stop.disabled = true;
    try {
      const q = new URLSearchParams({ a: 'unsub', u: unsubLink.u, t: unsubLink.t });
      const r = await fetch(`/api/account?${q}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
      await r.text().catch(() => '');
      if (!r.ok) throw new Error('unsub failed');
      stop.remove();
      unsubDone = true;
      msg.dataset.kind = 'ok';
      msg.textContent = 'You’re unsubscribed. Trotle won’t send you streak or news emails.';
      const sw = root.querySelector<HTMLInputElement>('#acct-news');
      if (sw) sw.checked = false;
    } catch {
      stop.disabled = false;
      msg.dataset.kind = 'error';
      msg.textContent = 'That didn’t work. Please try again, or sign in and turn off News emails below.';
    }
  });
  return box;
}

async function render(fresh = false) {
  document.title = 'Settings · Trotle';
  let who: Me | null = null;
  let offline = false;
  try {
    who = await me(fresh);
  } catch {
    offline = true;
  }
  const signedIn = !!who?.signedIn;
  const parts: (HTMLElement | null)[] = [appBar({ title: 'Settings', heading: true, back: { href: '/account', label: 'Profile' } }), emailNotice()];

  /* ----- Account ----- */
  if (signedIn && who) parts.push(await accountGroup(who));
  else if (offline && signedInHint()) {
    const retry = row({ title: 'Couldn’t reach your account', sub: 'Tap to try again', onClick: () => void render(true) });
    parts.push(group([retry], { title: 'Account', cls: 'is-quiet' }));
  } else if (await accountsEnabled()) {
    parts.push(group([row({ lead: uiIcon('person', 24), title: 'Sign in', sub: 'Keep your scores on every device and play with friends', href: '/account' })], { title: 'Account', cls: 'is-quiet' }));
  }

  /* ----- Notifications and emails ----- */
  const notify: HTMLElement[] = [];
  const remind = await reminderRow();
  if (remind) notify.push(...remind);
  if (signedIn && who) {
    const msg = statusLine();
    const sw = switchRow({
      id: 'acct-news',
      title: 'News emails',
      sub: 'New games, a note when your streak is about to end, and a friend’s nudge if your phone has no reminders.',
      checked: who.news === true,
      onChange: async (want, input) => {
        input.disabled = true;
        msg.textContent = '';
        try {
          await setEmailPrefs(want);
          haptic.select();
          msg.dataset.kind = 'ok';
          msg.textContent = want ? 'Done. We’ll email you about new games, your streak and friends’ nudges.' : 'Done. No more emails except sign-in codes.';
        } catch (err) {
          input.checked = !want;
          msg.dataset.kind = 'error';
          msg.textContent = errText(err);
        } finally {
          input.disabled = false;
        }
      },
    });
    notify.push(sw.li);
    const g = group(notify, { title: 'Notifications', id: 'acct-mail', cls: 'is-quiet' });
    g.append(msg);
    msg.classList.add('lg-note');
    parts.push(g);
  } else if (notify.length) parts.push(group(notify, { title: 'Notifications', cls: 'is-quiet' }));

  /* ----- Sound ----- */
  const snd = switchRow({
    id: 'st-sound',
    title: 'Sound effects',
    checked: soundOn(),
    onChange: (on) => {
      setSound(on);
      if (on) setTimeout(() => sound.right(), 30);
      document.querySelectorAll('.sound-toggle').forEach((b) => b.setAttribute('aria-pressed', String(on)));
    },
  });
  parts.push(group([snd.li], { title: 'Sound', cls: 'is-quiet' }));

  /* ----- Privacy and data ----- */
  parts.push(privacyGroup(signedIn));

  /* ----- Feedback ----- */
  parts.push(
    group([row({ title: 'Send feedback', sub: 'Too hard, a bug, an idea for a game? Tell me.', onClick: openFeedback, chevron: true })], {
      title: 'Feedback',
      cls: 'is-quiet',
    }),
  );

  /* ----- About ----- */
  parts.push(
    group([row({ title: 'About Trotle', href: '/about' }), row({ title: 'Privacy', href: '/privacy' }), row({ title: 'Terms', href: '/terms' })], {
      title: 'About',
      cls: 'is-quiet',
    }),
  );

  /* ----- Sign out, delete ----- */
  if (signedIn) {
    const out = row({
      title: 'Sign out',
      cls: 'is-center',
      onClick: async (e) => {
        const b = e.currentTarget as HTMLButtonElement;
        b.disabled = true;
        await signOut().catch(() => {});
        await render(true);
      },
    });
    const del = row({ title: 'Delete account', cls: 'is-center is-danger', onClick: (e) => confirmDelete(e.currentTarget as HTMLButtonElement) });
    parts.push(group([out]), group([del]));
  }

  const foot = el('p', 'st-foot', 'Trotle · free daily geography games');
  parts.push(foot);
  root.replaceChildren(...parts.filter((p): p is HTMLElement => !!p));
}

/* ---------- Account: email and Face ID ---------- */
async function accountGroup(who: Me): Promise<HTMLElement> {
  const rows: HTMLElement[] = [];
  const email = el('span', 'lg-trail-text', who.email ?? '');
  rows.push(row({ title: 'Email', trail: email }));
  const name = biometricName();
  const can = await passkeysAvailable();
  const n = who.passkeys ?? 0;
  const msg = statusLine();
  msg.classList.add('lg-note');
  if (can) {
    rows.push(
      row({
        title: n ? `Add ${name} on this device` : `Use ${name}`,
        sub: n ? `Set up on ${n === 1 ? 'one device' : `${n} devices`}.` : 'Sign in without waiting for an email code.',
        chevron: true,
        onClick: async (e) => {
          const b = e.currentTarget as HTMLButtonElement;
          b.disabled = true;
          msg.textContent = '';
          try {
            await addPasskey();
            haptic.success();
            await render(true);
          } catch (err) {
            b.disabled = false;
            if (!isCancel(err)) {
              msg.dataset.kind = 'error';
              msg.textContent = errText(err);
            }
          }
        },
      }),
    );
  } else if (!n) {
    rows.push(row({ title: 'Quick sign-in', sub: 'This device doesn’t offer Face ID, Touch ID or Windows Hello. Email codes always work.' }));
  }
  if (n) {
    rows.push(
      row({
        title: `Turn off ${name} sign-in`,
        sub: 'On every device. Email codes keep working.',
        onClick: async (e) => {
          const b = e.currentTarget as HTMLButtonElement;
          b.disabled = true;
          try {
            await removePasskeys();
            await render(true);
          } catch (err) {
            b.disabled = false;
            msg.dataset.kind = 'error';
            msg.textContent = errText(err);
          }
        },
      }),
    );
  }
  const g = group(rows, { title: 'Account', id: 'st-account', cls: 'is-quiet' });
  g.append(msg);
  return g;
}

/* ---------- Streak reminders on this device ---------- */
async function reminderRow(): Promise<HTMLElement[] | null> {
  const state = reminderState();
  if (state === 'unsupported') return null;
  if (!(await pushKey())) return null; // not set up on the server yet
  if (state === 'install-first') {
    return [row({
      title: 'Streak reminders',
      sub: 'On iPhone, these work from the Home Screen app.',
      chevron: true,
      onClick: () => {
        const s = sheet({ title: 'Streak reminders' });
        const steps = el('ol', 'st-steps');
        steps.append(
          el('li', '', 'Tap the Share button in Safari.'),
          el('li', '', 'Choose “Add to Home Screen”.'),
          el('li', '', 'Open Trotle from your Home Screen, go to Settings and turn on Streak reminders.'),
        );
        s.body.append(el('p', 'account-text', 'On iPhone and iPad, reminders work from the Trotle app on your Home Screen:'), steps);
        if (!signedInHint()) s.body.append(el('p', 'lg-note', 'The Home Screen app keeps its own progress. Sign in first so your streak comes with you.'));
        s.onClose(() => s.dialog.remove());
        s.open();
      },
    })];
  }
  const subText = state === 'blocked' ? 'Notifications are blocked for Trotle. Allow them in your browser or phone settings.' : 'One evening reminder, only on days you haven’t played.';
  // While reminders are on: a test notification on demand, to check they still reach this device.
  const test = row({
    title: 'Send a test notification',
    sub: 'Check reminders reach this device',
    onClick: async () => {
      haptic.tap();
      const btn = test.querySelector('button');
      if (btn) btn.disabled = true;
      const sub = test.querySelector('.lg-sub');
      try {
        const r = await sendTest();
        if (sub) sub.textContent = r.sent ? 'Sent. It should arrive in a few seconds.' : testNote(r);
      } catch (err) {
        if (err instanceof Error && /off on this device/.test(err.message)) {
          // The server forgot this device (60 quiet days, or its push address went away): show it off.
          await turnOff();
          sw.input.checked = false;
          sw.sub.textContent = 'Reminders were off on this device. Turn them on again to get them.';
          test.hidden = true;
        } else if (sub) sub.textContent = errText(err);
      } finally {
        if (btn) btn.disabled = false;
      }
    },
  });
  test.hidden = state !== 'on';
  const sw = switchRow({
    id: 'st-remind',
    title: 'Streak reminders',
    sub: subText,
    checked: state === 'on',
    disabled: state === 'blocked',
    onChange: async (want, input) => {
      input.disabled = true;
      try {
        if (want) {
          const r = await turnOn();
          sw.sub.textContent = testNote(r);
        } else {
          await turnOff();
          sw.sub.textContent = subText;
        }
        haptic.select();
      } catch (err) {
        sw.sub.textContent = errText(err);
      } finally {
        input.checked = reminderState() === 'on';
        input.disabled = reminderState() === 'blocked';
        test.hidden = reminderState() !== 'on';
      }
    },
  });
  return [sw.li, test];
}

/* ---------- Privacy and data ---------- */
function privacyGroup(signedIn: boolean): HTMLElement {
  const rows: HTMLElement[] = [];
  const msg = statusLine();
  msg.classList.add('lg-note');
  const blockedByBrowser = gpc();
  const measure = switchRow({
    id: 'st-measure',
    title: 'Measure this device',
    sub: blockedByBrowser ? 'Off: your browser asks sites not to track it. Visits count only in anonymous totals.' : 'Which page or post brought you, and whether you came back. Off means anonymous totals only.',
    checked: !blockedByBrowser && !optedOut(),
    disabled: blockedByBrowser,
    onChange: (on) => {
      setOptOut(!on);
      if (!on) {
        remove('origin');
        remove('returns');
      }
      msg.dataset.kind = 'ok';
      msg.textContent = on ? 'Thanks. Measuring is back on for this device.' : 'Done. This device now only counts in anonymous totals.';
    },
  });
  rows.push(measure.li);
  if (signedIn) {
    rows.push(
      row({
        title: 'Download my data',
        sub: 'Everything your account holds, as a file.',
        onClick: async (e) => {
          const b = e.currentTarget as HTMLButtonElement;
          b.disabled = true;
          try {
            await downloadData();
          } catch (err) {
            msg.dataset.kind = 'error';
            msg.textContent = errText(err);
          } finally {
            b.disabled = false;
          }
        },
      }),
    );
  }
  rows.push(
    row({
      title: 'Clear data on this device',
      sub: signedIn ? 'Today’s progress and settings here. Your account keeps its scores.' : 'Your progress, streak and settings on this device.',
      cls: 'is-danger',
      onClick: () => {
        const s = sheet({ title: 'Clear data on this device?' });
        const box = el('div', 'st-confirm');
        const yes = button('Clear data', 'btn btn-danger');
        const no = button('Cancel');
        box.append(el('p', '', 'This deletes your game progress, streak and settings saved in this browser, and turns off reminders here. It can’t be undone.'), yes, no);
        no.addEventListener('click', () => void s.close());
        yes.addEventListener('click', async () => {
          yes.disabled = true;
          // Reminders off first (it needs the saved device ID), so no push address is left behind.
          await turnOff().catch(() => {});
          clearAll();
          await s.close();
          msg.dataset.kind = 'ok';
          msg.textContent = 'Done. Your game data on this device has been deleted.';
        });
        s.body.append(box);
        s.onClose(() => s.dialog.remove());
        s.open();
      },
    }),
  );
  const g = group(rows, { title: 'Privacy', id: 'st-privacy', cls: 'is-quiet', note: undefined });
  const note = el('p', 'lg-note');
  const a = el('a', '', 'How Trotle handles your data');
  a.href = '/privacy';
  note.append(a, '.');
  g.append(msg, note);
  return g;
}

/* ---------- Delete account ---------- */
function confirmDelete(trigger: HTMLButtonElement) {
  const s = sheet({ title: 'Delete your account?' });
  const box = el('div', 'st-confirm');
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', 'Confirm deleting your account');
  const yes = button('Delete everything', 'btn btn-danger');
  const no = button('Keep my account');
  const msg = statusLine();
  box.append(
    el('p', '', 'This deletes your account, your saved scores, your profile, your friends and any Face ID or passkey sign-in, for good. Scores on this device stay until you clear them.'),
    yes,
    no,
    msg,
  );
  no.addEventListener('click', () => void s.close());
  yes.addEventListener('click', async () => {
    yes.disabled = no.disabled = true;
    try {
      await deleteAccount();
      await s.close();
      const done = el('div', 'signin-screen');
      const back = el('a', 'btn btn-primary', 'Back to the games');
      back.href = '/';
      done.append(el('h1', '', 'Account deleted'), el('p', 'account-lede', 'Your account and saved scores are gone. Thanks for playing.'), back);
      root.replaceChildren(appBar({ title: 'Settings' }), done);
    } catch (err) {
      yes.disabled = no.disabled = false;
      msg.dataset.kind = 'error';
      msg.textContent = errText(err);
    }
  });
  s.body.append(box);
  s.onClose(() => {
    s.dialog.remove();
    if (trigger.isConnected) trigger.focus();
  });
  s.open();
  // The safe choice has focus, so a stray Enter keeps the account.
  no.focus();
}

/* ---------- Feedback ---------- */
function openFeedback() {
  const s = sheet({ title: 'Send feedback', tall: true });
  s.body.append(feedbackForm(() => void s.close()));
  s.onClose(() => s.dialog.remove());
  s.open();
}

void render();
