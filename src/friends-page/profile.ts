// A friend's profile, in a sheet: traveller, name, fun fact, streak, today's games, countries
// trotted and favourite country. Only friends can load it (the server checks).
import { friendProfile, nudge, removeFriend, ApiError, type Friend } from '../shared/account';
import { GAMES, type GameId } from '../shared/grades';
import { traveller, lookFor } from '../shared/avatar';
import { haptic } from '../shared/haptics';
import { shareNudge, nudgeShareNote } from '../shared/share';
import { liveStreak } from '../shared/friends';
import { el, button, errText, flag, countryName, row, group, sheet } from '../account/ui';

const gameName = (id: string) => GAMES.find((g) => g.id === id)?.name ?? id;

export function openFriend(f: Friend, day: string, onChange: () => void) {
  const shown = f.display || f.name;
  const s = sheet({ title: shown, hideTitle: true, cls: 'fp' });
  const body = s.body;

  /* Head: drawn from the list straight away, so the sheet opens full. */
  const head = el('div', 'fp-head');
  const nameEl = el('p', 'fp-name', shown);
  nameEl.setAttribute('aria-hidden', 'true');
  head.append(traveller(f.avatar ?? lookFor(f.name), 88), nameEl, el('p', 'fp-user', `@${f.name}`));
  const fact = el('p', 'fp-fact');
  fact.hidden = true;
  head.append(fact);

  const streak = liveStreak(f, day);
  const played = Object.keys(f.today) as GameId[];
  const avg = played.length ? Math.round(played.reduce((n, g) => n + (f.today[g] ?? 0), 0) / played.length) : 0;
  const stats = el('dl', 'pf-stats fp-stats');
  const stat = (label: string, value: Node | string) => {
    const d = el('div', 'pf-stat');
    const dd = el('dd');
    dd.append(value);
    d.append(el('dt', '', label), dd);
    stats.append(d);
    return dd;
  };
  stat('Day streak', String(streak));
  stat('Today', played.length ? `${avg}%` : '–');
  const countriesDd = stat('Countries', '–');

  /* Today's games, one row each. */
  const today = el('section', 'fp-sec');
  const th = el('h3', '', 'Today');
  today.append(th);
  if (played.length) {
    today.append(group(played.map((g) => row({ title: gameName(g), trail: `${f.today[g]}%` }))));
  } else {
    const p = el('p', 'fp-muted', streak >= 1 ? `Hasn’t played yet today. Their ${streak}-day streak is at risk.` : 'Hasn’t played yet today.');
    today.append(p);
    // Everyone gets a Nudge: from the server when they can be reached, else from your own phone.
    {
      const b = button(f.nudged ? 'Nudged' : `Nudge ${shown}`, 'btn btn-sm');
      b.disabled = f.nudged;
      const status = el('p', 'fr-status');
      status.setAttribute('role', 'status');
      b.addEventListener('click', async () => {
        haptic.tap();
        if (!f.nudgeable && !f.nudged) {
          status.textContent = nudgeShareNote(await shareNudge(), shown);
          return;
        }
        b.disabled = true;
        try {
          const r = await nudge(f.id, day);
          f.nudged = true;
          b.textContent = 'Nudged';
          status.textContent = r.delivered ? 'Sent.' : 'Nudged. They can’t be reached today.';
          onChange();
        } catch (err) {
          if (err instanceof ApiError && err.status === 409) b.textContent = 'Nudged';
          else {
            b.disabled = false;
            status.textContent = errText(err);
          }
        }
      });
      const wrap = el('div', 'fp-nudge');
      wrap.append(b, status);
      today.append(wrap);
    }
  }

  /* Countries and favourite: fetched (friends only). Space is held so nothing jumps. */
  const more = el('div', 'fp-more');
  const skel = el('div', 'fp-skel');
  skel.setAttribute('aria-hidden', 'true');
  more.append(skel);

  /* Remove, behind a second tap. */
  const removeBox = el('div', 'fp-remove');
  const rm = button('Remove friend', 'text-btn is-danger');
  rm.setAttribute('aria-label', `Remove ${shown} from your friends`);
  rm.addEventListener('click', () => {
    const confirmBox = el('div', 'fp-confirm');
    confirmBox.setAttribute('role', 'group');
    confirmBox.setAttribute('aria-label', `Confirm removing ${shown}`);
    const yes = button('Remove', 'btn btn-danger btn-sm');
    const no = button('Keep', 'btn btn-sm');
    const msg = el('p', 'si-status');
    msg.setAttribute('role', 'status');
    confirmBox.append(el('p', '', `Remove ${shown}? You’ll both stop seeing each other’s scores.`), yes, no, msg);
    no.addEventListener('click', () => {
      confirmBox.replaceWith(removeBox);
      rm.focus();
    });
    yes.addEventListener('click', async () => {
      yes.disabled = no.disabled = true;
      try {
        await removeFriend(f.id);
        haptic.tap();
        await s.close();
        onChange();
      } catch (err) {
        yes.disabled = no.disabled = false;
        msg.dataset.kind = 'error';
        msg.textContent = errText(err);
      }
    });
    removeBox.replaceWith(confirmBox);
    no.focus();
  });
  removeBox.append(rm);

  body.append(head, stats, today, more, removeBox);
  s.onClose(() => s.dialog.remove());
  s.open();

  void friendProfile(f.id).then(
    (p) => {
      if (p.fact) {
        fact.hidden = false;
        fact.textContent = p.fact;
      }
      countriesDd.textContent = String(p.countries.length);
      const parts: HTMLElement[] = [];
      const cs = el('section', 'fp-sec');
      const h = el('h3', '', 'Countries trotted');
      if (p.countries.length) h.append(el('span', 'pf-count', String(p.countries.length)));
      cs.append(h);
      if (p.countries.length) {
        const chips = el('ul', 'chips');
        chips.setAttribute('role', 'list');
        for (const code of [...p.countries].sort((a, b) => countryName(a).localeCompare(countryName(b), 'en'))) {
          const li = el('li', 'chip');
          li.append(flag(code, 26), el('span', '', countryName(code)));
          chips.append(li);
        }
        cs.append(chips);
      } else cs.append(el('p', 'fp-muted', 'None marked yet.'));
      parts.push(cs);
      const fs = el('section', 'fp-sec');
      fs.append(el('h3', '', 'Favourite country'));
      fs.append(p.fav ? group([row({ lead: flag(p.fav, 40), title: countryName(p.fav) })]) : el('p', 'fp-muted', 'Not chosen yet.'));
      parts.push(fs);
      more.replaceChildren(...parts);
    },
    (err) => {
      more.replaceChildren(el('p', 'fp-muted', errText(err)));
    },
  );
  return s;
}
