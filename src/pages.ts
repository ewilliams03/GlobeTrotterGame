import './shared/base';
import { clearAll, remove } from './shared/storage';
import { optedOut, setOptOut } from './shared/visitor';

const btn = document.getElementById('clear-data');
const msg = document.getElementById('clear-msg');
btn?.addEventListener('click', async () => {
  // Turn reminders off first (it needs the saved device ID), so no push address is left behind.
  await import('./shared/reminders').then((m) => m.turnOff()).catch(() => {});
  clearAll();
  if (msg) msg.textContent = 'Done. Your game data on this device has been deleted.';
});

// "Don't measure this device": no source, no visitor ID, only anonymous totals (privacy page).
const opt = document.getElementById('no-measure');
const optMsg = document.getElementById('no-measure-msg');
if (opt) {
  const draw = () => (opt.textContent = optedOut() ? 'Measure this device again' : "Don't measure this device");
  draw();
  opt.addEventListener('click', () => {
    const on = !optedOut();
    setOptOut(on);
    if (on) {
      remove('origin');
      remove('returns');
    }
    draw();
    if (optMsg) optMsg.textContent = on ? 'Done. This device now only counts in anonymous totals.' : 'Thanks. Measuring is back on for this device.';
  });
}

// Reminders on/off for this device, for players without an account page.
const remindSlot = document.getElementById('privacy-remind');
if (remindSlot) {
  void import('./shared/reminders').then(({ reminderControl }) => {
    const c = reminderControl('Streak reminders on this device.');
    if (c) remindSlot.append(c);
  });
}
