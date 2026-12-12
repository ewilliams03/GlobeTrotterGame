// The sign-in form, shared by the post-game "save your scores" prompt and the account page.
// Two short steps: an email address, then the 6-digit code we email. Face ID is offered on
// devices that support passkeys. No password is ever asked for or stored.
import './account.css';
import { startEmail, verifyEmail, passkeySignIn, passkeysAvailable, biometricName, isCancel, ApiError } from './account';

export interface SignInOptions {
  /** Called once the player is signed in. */
  onDone: (info: { newAccount: boolean }) => void;
  /** Let the browser offer saved passkeys right in the email field (account page only). */
  autofill?: boolean;
  /** Smaller layout for the result card. */
  compact?: boolean;
}

let uid = 0;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text) n.textContent = text;
  return n;
};

export function signInForm(opts: SignInOptions): HTMLElement {
  const id = `si-${++uid}`;
  const root = el('div', `si${opts.compact ? ' si-compact' : ''}`);
  const status = el('p', 'si-status');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  let email = '';
  let busy = false;

  const say = (text: string, kind: 'error' | 'ok' | '' = '') => {
    status.textContent = text;
    status.dataset.kind = kind;
  };
  const working = (btn: HTMLButtonElement, on: boolean, label?: string) => {
    busy = on;
    btn.disabled = on;
    if (label) btn.textContent = label;
    root.toggleAttribute('aria-busy', on);
  };

  /* ---------- Step 1: email ---------- */
  const emailForm = el('form', 'si-step');
  emailForm.noValidate = true;
  const emailLabel = el('label', 'si-label', 'Email');
  emailLabel.htmlFor = `${id}-email`;
  const emailInput = el('input', 'si-input');
  Object.assign(emailInput, { type: 'email', id: `${id}-email`, name: 'email', required: true, spellcheck: false, placeholder: 'you@example.com' });
  emailInput.autocomplete = (opts.autofill ? 'email webauthn' : 'email') as AutoFill;
  emailInput.setAttribute('autocapitalize', 'off');
  emailInput.setAttribute('inputmode', 'email');
  const sendBtn = el('button', 'btn btn-primary si-send', 'Email me a code');
  sendBtn.type = 'submit';
  const row = el('div', 'si-row');
  row.append(emailInput, sendBtn);
  const note = el('p', 'si-note');
  note.append('No password needed: we email you a 6-digit code. Must be 13 or older. ');
  const privacy = el('a', '', 'Privacy');
  privacy.href = '/privacy';
  note.append(privacy);
  emailForm.append(emailLabel, row);

  // Optional emails: unticked unless the player ticks it.
  const newsLabel = el('label', 'si-check');
  const newsBox = el('input');
  Object.assign(newsBox, { type: 'checkbox', id: `${id}-news`, name: 'news', checked: false });
  newsLabel.append(newsBox, el('span', '', 'Email me about new games, my streak, and when a friend nudges me.'));
  emailForm.append(newsLabel);

  const faceBtn = el('button', 'btn btn-ghost si-face');
  faceBtn.type = 'button';
  faceBtn.hidden = true;
  const faceWrap = el('div', 'si-alt');
  faceWrap.hidden = true;
  faceWrap.append(el('span', 'si-or', 'or'), faceBtn);

  emailForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy) return;
    const value = emailInput.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      say('Enter your email address, like name@example.com.', 'error');
      emailInput.focus();
      return;
    }
    working(sendBtn, true, 'Sending…');
    say('');
    try {
      await startEmail(value);
      email = value;
      showCode();
    } catch (err) {
      say(err instanceof Error ? err.message : 'Something went wrong.', 'error');
    } finally {
      working(sendBtn, false, 'Email me a code');
    }
  });

  /* ---------- Step 2: code ---------- */
  const codeForm = el('form', 'si-step');
  codeForm.noValidate = true;
  codeForm.hidden = true;
  const sentTo = el('p', 'si-sent');
  const codeLabel = el('label', 'si-label', '6-digit code');
  codeLabel.htmlFor = `${id}-code`;
  const codeInput = el('input', 'si-input si-code');
  Object.assign(codeInput, { type: 'text', id: `${id}-code`, name: 'code', required: true, maxLength: 6, autocomplete: 'one-time-code', placeholder: '000000' });
  codeInput.setAttribute('inputmode', 'numeric');
  codeInput.setAttribute('pattern', '[0-9]*');
  const verifyBtn = el('button', 'btn btn-primary', 'Sign in');
  verifyBtn.type = 'submit';
  const codeRow = el('div', 'si-row');
  codeRow.append(codeInput, verifyBtn);
  const back = el('button', 'si-link', 'Use a different email');
  back.type = 'button';
  const resend = el('button', 'si-link', 'Send a new code');
  resend.type = 'button';
  const links = el('p', 'si-links');
  links.append(back, resend);
  codeForm.append(sentTo, codeLabel, codeRow, links);

  const showCode = () => {
    emailForm.hidden = true;
    faceWrap.hidden = true;
    note.hidden = true;
    codeForm.hidden = false;
    sentTo.replaceChildren('Check ', Object.assign(el('strong'), { textContent: email }), ' for a code. It works for 10 minutes.');
    codeInput.value = '';
    codeInput.focus();
  };

  codeInput.addEventListener('input', () => {
    const digits = codeInput.value.replace(/\D/g, '').slice(0, 6);
    if (digits !== codeInput.value) codeInput.value = digits;
    if (digits.length === 6 && !busy) codeForm.requestSubmit();
  });

  codeForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy) return;
    const code = codeInput.value.replace(/\D/g, '');
    if (code.length !== 6) {
      say('Enter all 6 digits from the email.', 'error');
      codeInput.focus();
      return;
    }
    working(verifyBtn, true, 'Checking…');
    say('');
    try {
      const r = await verifyEmail(email, code, { news: newsBox.checked });
      // A new account: ask about reminders before moving on (one tap, or "Not now").
      if (r.newAccount) await reminderStep(root);
      opts.onDone({ newAccount: !!r.newAccount });
    } catch (err) {
      say(err instanceof Error ? err.message : 'Something went wrong.', 'error');
      codeInput.select();
    } finally {
      working(verifyBtn, false, 'Sign in');
    }
  });

  back.addEventListener('click', () => {
    codeForm.hidden = true;
    emailForm.hidden = false;
    note.hidden = false;
    faceWrap.hidden = faceBtn.hidden;
    say('');
    emailInput.focus();
  });
  resend.addEventListener('click', async () => {
    if (busy) return;
    working(resend, true);
    try {
      await startEmail(email);
      say('A new code is on its way.', 'ok');
      codeInput.focus();
    } catch (err) {
      say(err instanceof Error ? err.message : 'Something went wrong.', 'error');
    } finally {
      working(resend, false);
    }
  });

  /* ---------- Face ID (passkey) ---------- */
  void passkeysAvailable().then((ok) => {
    if (!ok) return;
    faceBtn.textContent = `Sign in with ${biometricName()}`;
    faceBtn.hidden = false;
    faceWrap.hidden = !codeForm.hidden;
    if (opts.autofill) {
      // The browser offers saved passkeys under the email field; picking one signs straight in.
      passkeySignIn(true, { news: () => newsBox.checked })
        .then((done) => done && opts.onDone({ newAccount: false }))
        .catch(() => {
          /* the quiet autofill offer was dismissed or replaced: nothing to say */
        });
    }
  });
  faceBtn.addEventListener('click', async () => {
    if (busy) return;
    working(faceBtn, true);
    say('');
    try {
      await passkeySignIn(false, { news: () => newsBox.checked });
      opts.onDone({ newAccount: false });
    } catch (err) {
      if (!isCancel(err)) say(err instanceof ApiError || err instanceof Error ? err.message : 'Something went wrong.', 'error');
    } finally {
      working(faceBtn, false);
    }
  });

  root.append(emailForm, faceWrap, codeForm, status, note);
  return root;
}

/**
 * After signing up: "Want a reminder in the evening if you haven't played?" The notification
 * prompt has to come from a tap, so this is its own short step. Skipped where reminders can't
 * work, are already on, or the server isn't set up for them.
 */
async function reminderStep(root: HTMLElement): Promise<void> {
  const r = await import('./reminders').catch(() => null);
  if (!r) return;
  const state = r.reminderState();
  if ((state !== 'off' && state !== 'install-first') || !(await r.pushKey())) return;
  const control = r.reminderControl("Want a reminder in the evening if you haven't played yet? It keeps your streak going.");
  if (!control) return;
  return new Promise<void>((resolve) => {
    const step = el('div', 'si-step si-remind');
    const title = el('p', 'si-remind-title', "You're in. One more thing:");
    title.tabIndex = -1;
    const next = el('button', 'btn btn-ghost si-remind-next', 'Not now');
    next.type = 'button';
    // Once reminders are on (or the iPhone steps are showing), "Not now" becomes "Continue".
    new MutationObserver(() => {
      if (control.dataset.state === 'on' || control.querySelector('.remind-steps')) next.textContent = 'Continue';
    }).observe(control, { attributes: true, childList: true, subtree: true });
    const before = [...root.children].map((c) => [c, c.hasAttribute('hidden')] as const);
    next.addEventListener('click', () => {
      step.remove();
      before.forEach(([c, wasHidden]) => c.toggleAttribute('hidden', wasHidden));
      resolve();
    });
    step.append(title, control, next);
    before.forEach(([c]) => c.setAttribute('hidden', ''));
    root.prepend(step);
    title.focus();
  });
}
