// Profile (/account): your traveller, name, @username, favourite fun fact, stats, the countries
// you've trotted and your favourite country. Nothing else: everything about the account itself
// (email, sign-in methods, emails, reminders, data, sign out) lives in Settings, behind the gear.
// Signed out, this is the sign-in screen.
import '../shared/base';
import '../shared/account.css';
import './account.css';
import { signInForm } from '../shared/signin';
import { me, accountsEnabled, history, setUsername, setProfile, saveAvatar, syncLook, markLookUnsaved, isHomeScreenApp, type Me, type Profile } from '../shared/account';
import { traveller, travellerBuilder, myLook } from '../shared/avatar';
import { streakNow } from '../shared/streak';
import { averageOf, gradeName } from '../shared/grades';
import { haptic } from '../shared/haptics';
import { refreshTabFace } from '../shared/nav';
import { el, button, errText, uiIcon, flag, countryName, row, group, sheet, headButton, appBar, settingsLink, placesBlock } from './ui';
import { openCountryPicker } from './picker';

/* ---------- Old links: invites live on Friends, email choices in Settings ---------- */
const leaving = (() => {
  const u = new URL(location.href);
  const add = u.searchParams.get('add');
  if (add) {
    location.replace(`/friends?add=${encodeURIComponent(add)}`);
    return true;
  }
  if (u.searchParams.has('emails')) {
    location.replace(`/settings${u.search}`);
    return true;
  }
  return false;
})();

const root = document.getElementById('account')!;
const FACT_MAX = 140;
const UNAME = /^[A-Za-z0-9_]{3,20}$/;

async function render(fresh = false) {
  let who: Me;
  try {
    who = await me(fresh);
  } catch {
    return unreachable();
  }
  if (who.signedIn) await signedIn(who);
  else await signedOut();
}

/** The server couldn't be asked. Say so, rather than showing a signed-in player the sign-in form. */
function unreachable() {
  const retry = button('Try again', 'btn btn-primary');
  retry.addEventListener('click', () => {
    retry.disabled = true;
    void render(true);
  });
  const box = el('div', 'empty');
  box.append(el('h1', 'empty-title', "Couldn't reach your profile"), el('p', 'empty-text', 'Check your connection and try again. Your scores are safe, and games keep working in the meantime.'), retry);
  root.replaceChildren(appBar({ title: 'Profile', actions: [settingsLink()] }), box);
  document.title = 'Profile · Trotle';
}

/* ---------- Your traveller: tap it to change how you look ---------- */
function avatarButton(size: number, signedInNow: boolean, mount: HTMLElement): HTMLButtonElement {
  const btn = el('button', 'pf-avatar tv-face');
  btn.type = 'button';
  btn.setAttribute('aria-label', 'Change look');
  btn.setAttribute('aria-haspopup', 'dialog');
  const badge = el('span', 'pf-avatar-badge');
  badge.append(uiIcon('pencil', 15));
  const draw = (look: string) => btn.replaceChildren(traveller(look, size), badge);
  draw(myLook());

  btn.addEventListener('click', () => {
    haptic.tap();
    const done = headButton('Done', true);
    const s = sheet({ title: 'Your traveller', right: done, mount });
    done.addEventListener('click', () => void s.close());
    const face = el('div', 'tv-sheet-face');
    face.append(traveller(myLook(), 112));
    const msg = el('p', 'tv-error');
    msg.setAttribute('role', 'status');
    let timer = 0;
    const builder = travellerBuilder((look) => {
      haptic.select();
      face.replaceChildren(traveller(look, 112));
      draw(look);
      refreshTabFace(look);
      if (!signedInNow) return;
      markLookUnsaved(); // in case they leave before the save below runs
      clearTimeout(timer);
      msg.textContent = '';
      timer = window.setTimeout(() => void saveAvatar(look).catch(() => (msg.textContent = "Couldn't save your look to your account just now. It's kept on this device.")), 600);
    });
    s.body.append(face, builder, msg);
    s.onClose(() => {
      s.dialog.remove();
      btn.focus();
    });
    s.open();
  });
  return btn;
}

/* ---------- Signed out: sign in or sign up ---------- */
async function signedOut() {
  document.title = 'Sign in · Trotle';
  const bar = appBar({ title: 'Profile', actions: [settingsLink()] });
  if (!(await accountsEnabled())) {
    const box = el('div', 'signin-screen');
    box.append(el('h1', '', 'Accounts are coming soon'), el('p', 'account-lede', "Soon you'll be able to keep your scores on every device. Until then, everything works without one, and today's results stay on this device."));
    root.replaceChildren(bar, box);
    return;
  }
  const screen = el('section', 'signin-screen tv-card');
  screen.setAttribute('aria-labelledby', 'signin-title');
  const h1 = el('h1', '', 'Sign in');
  h1.id = 'signin-title';
  const lede = el(
    'p',
    'account-lede',
    isHomeScreenApp()
      ? 'This Home Screen app keeps its own sign-in, separate from Safari. Sign in here once and it stays signed in. New here? The same two steps make your account.'
      : 'Keep your scores and streak on every device, and play with friends. New here? The same two steps make your account.',
  );
  const form = signInForm({ autofill: true, onDone: () => void render(true) });
  screen.append(avatarButton(96, false, screen), h1, lede, form);
  root.replaceChildren(bar, screen);
}

/* ---------- Signed in: the profile ---------- */
let profile: Profile = { username: null, display: null, fact: null, fav: null, countries: [] };

async function signedIn(who: Me) {
  document.title = 'Profile · Trotle';
  await syncLook(who);
  refreshTabFace(myLook());
  profile = { username: null, display: null, fact: null, fav: null, countries: [], ...who.profile };

  const titleText = () => (profile.username ? `@${profile.username}` : 'Profile');
  const bar = appBar({ title: titleText(), actions: [settingsLink()] });
  const head = el('section', 'pf-head tv-card');
  head.setAttribute('aria-label', 'Your profile');
  const countriesSec = el('section', 'pf-sec pf-places');
  countriesSec.setAttribute('aria-labelledby', 'pf-countries');
  const favSec = el('section', 'pf-sec');
  favSec.setAttribute('aria-labelledby', 'pf-fav');

  /* Stats: reserved in place from the first paint, so nothing moves when the games count arrives. */
  const stat = (label: string, value: string) => {
    const d = el('div', 'pf-stat');
    const dd = el('dd', '', value);
    d.append(el('dt', '', label), dd);
    return { d, dd };
  };
  const s = streakNow();
  const streakStat = stat('Day streak', String(s.current));
  const gamesStat = stat('Games', '–');
  const countriesStat = stat('Countries', String(profile.countries.length));
  // Overall average: the mean of every finished game's score, with the name its grade goes by.
  // It sits on its own line under the three counts; until there's a game to average it says "–",
  // in the same space the figure will take, so nothing moves when the history arrives.
  const avgStat = stat('Overall average', '–');
  avgStat.d.classList.add('pf-avg');
  const stats = el('dl', 'pf-stats');
  stats.append(streakStat.d, gamesStat.d, countriesStat.d, avgStat.d);
  const drawAverage = (pcts: number[]) => {
    const avg = averageOf(pcts);
    if (!avg) return void (avgStat.dd.textContent = '–');
    // Plain inline text, so a screen reader reads it as one phrase: "Overall average: 76% Explorer".
    avgStat.dd.replaceChildren(el('span', 'pf-avg-pct', `${avg.pct}%`), ' ', el('span', 'pf-rank', gradeName(avg.grade)));
  };
  void history().then(
    (scores) => {
      gamesStat.dd.textContent = String(scores.length);
      drawAverage(scores.map((x) => x.pct));
    },
    () => (gamesStat.dd.textContent = '–'),
  );

  const top = el('div', 'pf-top');
  top.append(avatarButton(88, true, head), stats);
  const whoBox = el('div', 'pf-who');
  const actions = el('div', 'pf-actions');
  const edit = button('Edit profile');
  edit.addEventListener('click', () => editProfile());
  actions.append(edit);
  head.append(top, whoBox, actions);

  const drawWho = () => {
    bar.querySelector('.app-bar-title')!.textContent = titleText();
    const name = el('h1', 'pf-name', profile.display || profile.username || 'Your profile');
    const user = profile.username ? el('p', 'pf-user', `@${profile.username}`) : null;
    let bio: HTMLElement;
    if (profile.fact) {
      bio = el('p', 'pf-bio');
      if (profile.fav) bio.append(flag(profile.fav, 22, countryName(profile.fav)));
      bio.append(el('span', '', profile.fact));
    } else {
      bio = button('Add your favourite fun fact', 'text-btn pf-add-fact');
      bio.addEventListener('click', () => editProfile('fact'));
    }
    const parts: HTMLElement[] = [name];
    if (user) parts.push(user);
    else {
      const pick = button('Choose a username', 'text-btn');
      pick.addEventListener('click', () => editProfile('username'));
      parts.push(pick);
    }
    parts.push(bio);
    whoBox.replaceChildren(...parts);
    countriesStat.dd.textContent = String(profile.countries.length);
  };

  const drawCountries = () => {
    const h = el('h2', 'pf-eyebrow', 'Countries trotted');
    h.id = 'pf-countries';
    const pick = () =>
      openCountryPicker({
        mode: 'many',
        title: 'Countries trotted',
        selected: profile.countries,
        onDone: async (codes) => {
          profile = { ...profile, ...(await setProfile({ countries: codes })) };
          drawWho();
          drawCountries();
        },
      });
    if (profile.countries.length) {
      const editBtn = button('Edit countries', 'btn btn-sm pf-places-edit');
      editBtn.setAttribute('aria-label', 'Edit countries trotted');
      editBtn.prepend(uiIcon('pencil', 16));
      editBtn.addEventListener('click', pick);
      countriesSec.replaceChildren(h, placesBlock({ codes: profile.countries, fav: profile.fav, label: 'Countries trotted' }), editBtn);
    } else {
      const empty = el('div', 'empty');
      const add = button('Add countries', 'btn btn-sm');
      add.addEventListener('click', pick);
      empty.append(el('p', 'empty-title', 'Where have you been?'), el('p', 'empty-text', 'Mark every country you’ve visited and watch your map fill up.'), add);
      countriesSec.replaceChildren(h, empty);
    }
  };

  const drawFav = () => {
    const h = el('h2', 'pf-eyebrow', 'Favourite country');
    h.id = 'pf-fav';
    const pick = () =>
      openCountryPicker({
        mode: 'one',
        title: 'Favourite country',
        selected: profile.fav,
        onPick: async (code) => {
          profile = { ...profile, ...(await setProfile({ fav: code })) };
          drawWho();
          drawCountries();
          drawFav();
        },
      });
    const r = profile.fav
      ? row({ lead: flag(profile.fav, 40), title: countryName(profile.fav), sub: 'Tap to change', onClick: pick, chevron: true })
      : row({ lead: uiIcon('plus', 22), title: 'Choose your favourite country', onClick: pick, chevron: true, cls: 'is-quiet' });
    r.querySelector('button')!.setAttribute('aria-label', profile.fav ? `Favourite country: ${countryName(profile.fav)}. Change` : 'Choose your favourite country');
    favSec.replaceChildren(h, group([r]));
  };

  /* ---------- Edit profile sheet: name, username, fun fact ---------- */
  function editProfile(focus?: 'username' | 'fact') {
    const cancel = headButton('Cancel');
    const save = headButton('Save', true);
    const s2 = sheet({ title: 'Edit profile', tall: true, left: cancel, right: save });
    cancel.addEventListener('click', () => void s2.close());
    const form = el('form', 'pf-form');
    form.noValidate = true;
    const field = (id: string, label: string, input: HTMLInputElement | HTMLTextAreaElement, foot?: HTMLElement, wrapCls?: string) => {
      const f = el('div', 'field');
      const l = el('label', 'field-label', label);
      l.htmlFor = id;
      input.id = id;
      const err = el('p', 'field-error');
      err.id = `${id}-err`;
      err.setAttribute('role', 'alert');
      input.setAttribute('aria-describedby', err.id);
      const wrap = wrapCls ? el('div', wrapCls) : null;
      if (wrap) wrap.append(input);
      f.append(l, wrap ?? input, ...(foot ? [foot] : []), err);
      return { f, err };
    };
    const nameIn = el('input', 'field-input');
    Object.assign(nameIn, { value: profile.display ?? '', maxLength: 30, autocomplete: 'nickname', placeholder: profile.username ?? 'Your name', enterKeyHint: 'next' });
    const userIn = el('input', 'field-input');
    Object.assign(userIn, { value: profile.username ?? '', maxLength: 20, spellcheck: false, placeholder: 'map_nerd', enterKeyHint: 'next' });
    userIn.setAttribute('autocapitalize', 'off');
    userIn.setAttribute('autocomplete', 'username');
    const factIn = el('textarea', 'field-input');
    // maxLength counts UTF-16 units, so an emoji uses two. Allow two per character as a hard stop;
    // the counter and Save count real characters, as the server does.
    Object.assign(factIn, { value: profile.fact ?? '', maxLength: FACT_MAX * 2, rows: 3, placeholder: 'Bhutan measures Gross National Happiness.' });
    const counter = el('span', 'field-count');
    const factFoot = el('div', 'field-foot');
    factFoot.append(el('span', '', 'Your favourite fact about your favourite country.'), counter);
    const userFoot = el('p', 'field-foot', 'Letters, numbers and underscores. Friends find you by it.');
    const nameF = field('pf-display', 'Name', nameIn);
    const userF = field('pf-username', 'Username', userIn, userFoot, 'field-at');
    const factF = field('pf-fact', 'Favourite fun fact', factIn, factFoot);
    const count = () => {
      const n = [...factIn.value].length;
      counter.textContent = `${n}/${FACT_MAX}`;
      counter.toggleAttribute('data-over', n > FACT_MAX);
    };
    factIn.addEventListener('input', count);
    count();
    const general = el('p', 'field-error');
    general.setAttribute('role', 'alert');
    form.append(nameF.f, userF.f, factF.f, general);
    s2.body.append(form);

    const submit = async () => {
      for (const e of [nameF.err, userF.err, factF.err, general]) e.textContent = '';
      const uname = userIn.value.trim().replace(/^@/, '');
      const display = nameIn.value.replace(/\s+/g, ' ').trim();
      const fact = factIn.value.replace(/\s+/g, ' ').trim();
      if (uname !== (profile.username ?? '') && !UNAME.test(uname)) {
        userF.err.textContent = 'Use 3 to 20 letters, numbers or underscores.';
        userIn.focus();
        return;
      }
      if ([...fact].length > FACT_MAX) {
        factF.err.textContent = `Keep it to ${FACT_MAX} characters.`;
        factIn.focus();
        return;
      }
      save.disabled = true;
      let at: { err: HTMLElement; input: HTMLElement } = { err: general, input: save };
      try {
        if (uname && uname !== (profile.username ?? '')) {
          at = { err: userF.err, input: userIn };
          const r = await setUsername(uname);
          profile = { ...profile, username: r.name };
        }
        if (display !== (profile.display ?? '')) {
          at = { err: nameF.err, input: nameIn };
          profile = { ...profile, ...(await setProfile({ display })) };
        }
        if (fact !== (profile.fact ?? '')) {
          at = { err: factF.err, input: factIn };
          profile = { ...profile, ...(await setProfile({ fact })) };
        }
        haptic.success();
        void me(true).catch(() => {});
        drawWho();
        void s2.close();
      } catch (err) {
        at.err.textContent = errText(err);
        at.input.focus();
        drawWho();
      } finally {
        save.disabled = false;
      }
    };
    save.addEventListener('click', () => void submit());
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      void submit();
    });
    // Enter moves on from the one-line fields instead of sending the form early.
    nameIn.addEventListener('keydown', (e) => e.key === 'Enter' && (e.preventDefault(), userIn.focus()));
    userIn.addEventListener('keydown', (e) => e.key === 'Enter' && (e.preventDefault(), factIn.focus()));
    s2.onClose(() => {
      s2.dialog.remove();
      edit.focus();
    });
    s2.open();
    if (focus === 'username') userIn.focus();
    if (focus === 'fact') factIn.focus();
  }

  drawWho();
  drawCountries();
  drawFav();
  root.replaceChildren(bar, head, countriesSec, favSec);
}

if (!leaving) void render();
