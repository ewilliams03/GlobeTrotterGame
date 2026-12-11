// The feedback form (moved here from the home page): posts to this site's own /api/feedback,
// which emails it on. Nothing is stored on the site.
import { haptic } from '../shared/haptics';
import { el, uiIcon } from '../account/ui';

const PARTS: [string, string][] = [
  ['general', 'The site in general'],
  ['globe-links', 'Globe Links'],
  ['fact-or-fib', 'Fact or Fib'],
  ['rank-the-world', 'Rank the World'],
  ['mystery-passport', 'Mystery Passport'],
  ['outline-sketch', 'Outline Drop'],
  ['flag-forge', 'Flag Forge'],
  ['flag-dash', 'Flag Dash'],
  ['country-craft', 'Country Craft'],
  ['countrygories', 'Countrygories'],
];

export function feedbackForm(onSent?: () => void): HTMLFormElement {
  const form = el('form', 'fb-form');
  form.id = 'ideas-form';
  form.noValidate = true;

  const field = (label: string | Node, control: HTMLElement, id: string) => {
    const f = el('div', 'field');
    const l = el('label', 'field-label');
    l.htmlFor = id;
    l.append(label);
    (control.matches('input, select, textarea') ? control : control.querySelector('select')!).id = id;
    f.append(l, control);
    return f;
  };

  const select = el('select', 'field-input');
  select.name = 'game';
  for (const [v, t] of PARTS) select.append(Object.assign(el('option', '', t), { value: v }));
  const selWrap = el('div', 'fb-select');
  selWrap.append(select, uiIcon('chevron', 18));

  const message = el('textarea', 'field-input');
  Object.assign(message, { name: 'message', rows: 5, maxLength: 2000, required: true, placeholder: 'What would make it better?' });

  const email = el('input', 'field-input');
  Object.assign(email, { type: 'email', name: 'email', maxLength: 200, autocomplete: 'email', inputMode: 'email' });
  email.setAttribute('autocapitalize', 'off');
  const emailLabel = document.createDocumentFragment();
  emailLabel.append('Email ', Object.assign(el('em'), { textContent: '(optional, only if you’d like a reply)' }));

  // Left empty by people; bots fill it in.
  const trap = el('label', 'fb-trap');
  trap.setAttribute('aria-hidden', 'true');
  const trapIn = el('input');
  Object.assign(trapIn, { type: 'text', name: 'website', tabIndex: -1, autocomplete: 'off' });
  trap.append('Website ', trapIn);

  const send = el('button', 'btn btn-primary btn-block', 'Send feedback');
  send.type = 'submit';
  send.id = 'ideas-send';
  const status = el('p', 'fb-status');
  status.id = 'ideas-status';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  const note = el('p', 'fb-note');
  const how = el('a', '', 'How feedback is handled');
  how.href = '/privacy#feedback';
  note.append('Please don’t include personal details. It’s emailed straight to the person who makes Trotle and not stored on this site; if you’re under 13, leave the email blank. ', how, '.');

  form.append(field('Which part?', selWrap, 'ideas-game'), field('Your feedback', message, 'ideas-message'), field(emailLabel, email, 'ideas-email'), trap, send, status, note);

  const opened = performance.now();
  let sending = false;
  class ServerSaid extends Error {}
  const say = (text: string, kind: '' | 'ok' | 'error' = '') => {
    status.textContent = text;
    status.classList.toggle('is-ok', kind === 'ok');
    status.classList.toggle('is-error', kind === 'error');
  };
  // Once they start fixing what the error pointed at, clear it.
  form.addEventListener('input', () => {
    if (status.classList.contains('is-error')) say('');
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = message.value.trim();
    if (text.length < 5) {
      say('Please write a little more first.', 'error');
      message.focus();
      return;
    }
    if (email.value && !email.checkValidity()) {
      say('That email address looks off. You can also leave it blank.', 'error');
      email.focus();
      return;
    }
    if (sending) return; // a second tap or Enter while the first send is in flight
    sending = true;
    send.disabled = true;
    say('Sending…');
    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          game: select.value,
          message: text,
          email: email.value.trim(),
          website: trapIn.value,
          elapsed: Math.round(performance.now() - opened),
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: unknown };
      if (!res.ok) throw new ServerSaid(typeof body.error === 'string' ? body.error : '');
      form.reset();
      haptic.success();
      say('Thank you! Your feedback is on its way.', 'ok');
      if (onSent) setTimeout(onSent, 1400);
    } catch (err) {
      haptic.error();
      // Only the server's own sentences are shown; browser network errors get one friendly line.
      const msg = err instanceof ServerSaid && err.message ? err.message : "Couldn't send right now. Please try again in a bit.";
      say(msg, 'error');
    } finally {
      sending = false;
      send.disabled = false;
    }
  });
  return form;
}
