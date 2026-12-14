// What a Nudge button says after it was pressed. A nudge through Trotle that didn't arrive says
// why, and offers to send a message from your own phone instead, so a nudge always gets somewhere.
import { haptic } from '../shared/haptics';
import { shareNudge } from '../shared/share';
import { button } from '../account/ui';

export interface NudgeResult {
  delivered: boolean;
  /** Why it didn't arrive: too many nudges for them today, Trotle couldn't send, their phone turned it down, or no phone. */
  why?: 'limit' | 'server' | 'phone' | 'none';
}

export function nudgeNote(status: HTMLElement, r: NudgeResult, name: string) {
  if (r.delivered) {
    status.textContent = 'Sent.';
    return;
  }
  status.textContent =
    r.why === 'limit'
      ? `${name} has had a lot of nudges today.`
      : r.why === 'server'
        ? 'Trotle couldn’t send it right now.'
        : r.why === 'phone'
        ? `${name}’s phone didn’t take the nudge.`
        : `${name} can’t get notifications today.`;
  const send = button('Send a message', 'text-btn');
  send.addEventListener('click', async () => {
    haptic.tap();
    const res = await shareNudge();
    if (res === 'cancelled') return;
    status.textContent = res === 'shared' ? 'Sent from your phone.' : res === 'copied' ? 'A message is copied. Paste it to them.' : 'Send them the link yourself.';
  });
  status.append(' ', send);
}
