// The app's three places: Friends, Play, Profile. Header links on a laptop, a bottom tab bar on a
// phone with Play as the big button in the middle. Game pages get a compact top bar instead (back,
// game name, How to play, sound) and no tab bar, so the game has the whole screen.
import { icon } from './icons';
import { signedInHint } from './account';
import { savedLook, traveller } from './avatar';
import { load, save } from './storage';
import { gameHistory, tabSwipe } from './wayfinding';
import { keyboardFit } from './fit';

/** Swap the Profile tab's icon for the player's traveller. */
export function refreshTabFace(look: string) {
  const tab = document.querySelector('.tabbar a[href="/account"]');
  tab?.firstElementChild?.replaceWith(traveller(look, 26));
}

type Place = { href: string; label: string; icon: string; current: boolean };

export function buildNav() {
  const path = window.location.pathname.replace(/\/$/, '') || '/';
  if (path.startsWith('/admin') || path.startsWith('/control')) return;
  const isGame = path.startsWith('/games/');
  const play: Place = { href: '/', label: 'Play', icon: 'play', current: path === '/' || isGame };
  const friends: Place = { href: '/friends', label: 'Friends', icon: 'friends', current: path === '/friends' };
  const profile: Place = { href: '/account', label: 'Profile', icon: 'person', current: path === '/account' || path === '/settings' };

  const link = (p: Place) => {
    const a = document.createElement('a');
    a.href = p.href;
    if (p.current) a.setAttribute('aria-current', 'page');
    if (p.href === '/account') a.dataset.signed = signedInHint() ? 'yes' : 'no';
    const text = document.createElement('span');
    text.textContent = p.label;
    a.append(text);
    return a;
  };

  // Laptop header: Play, Friends, Profile.
  document.querySelector<HTMLElement>('.site-nav')?.replaceChildren(
    ...[play, friends, profile].map((p) => {
      const a = link(p);
      if (p === profile) a.className = 'nav-account';
      return a;
    }),
  );

  // Phone tab bar: Friends | Play | Profile, Play raised in the middle.
  const bar = document.createElement('nav');
  bar.className = 'tabbar';
  bar.setAttribute('aria-label', 'App');
  const look = savedLook();
  for (const p of [friends, play, profile]) {
    const a = link(p);
    if (p === play) {
      a.className = 'tab-play';
      const disc = document.createElement('span');
      disc.className = 'tab-play-disc';
      disc.append(icon('play', 26));
      a.prepend(disc);
    } else {
      a.prepend(p === profile && look ? traveller(look, 26) : icon(p.icon, 24));
    }
    bar.append(a);
  }
  document.body.append(bar);

  // Already home: Play glides to today's games instead of reloading the page.
  if (path === '/') {
    bar.querySelector<HTMLAnchorElement>('.tab-play')!.addEventListener('click', (e) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const target = document.getElementById('today');
      if (!target) return;
      e.preventDefault();
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    });
  }

  // About and Settings stay a tap away at the bottom of every page.
  const legal = document.querySelector('.site-footer nav');
  if (legal) {
    for (const [href, text] of [['/settings', 'Settings'], ['/about', 'About']]) {
      if (legal.querySelector(`a[href="${href}"]`)) continue;
      const a = document.createElement('a');
      a.href = href;
      a.textContent = text;
      legal.prepend(a);
    }
  }

  if (isGame) {
    gameHistory();
    keyboardFit();
    gameBar(path.split('/')[2]);
  } else {
    tabSwipe();
  }
}

/** The compact top bar of a game page, and How to play as a sheet. */
function gameBar(game: string) {
  document.documentElement.classList.add('is-game');
  const wrap = document.querySelector<HTMLElement>('.site-header .wrap');
  const h1 = document.querySelector<HTMLElement>('.game-head h1');
  if (!wrap || !h1) return;

  const back = document.createElement('a');
  back.className = 'game-back';
  back.href = '/';
  back.setAttribute('aria-label', 'All games');
  back.append(icon('back', 24));

  const title = document.createElement('div');
  title.className = 'game-title';
  title.setAttribute('aria-hidden', 'true'); // the page's own h1 carries the name for screen readers
  const name = document.createElement('strong');
  name.textContent = h1.textContent ?? '';
  const meta = document.createElement('span');
  const source = document.getElementById('puzzle-meta');
  const sync = () => (meta.textContent = source?.textContent?.trim() ?? '');
  sync();
  if (source) new MutationObserver(sync).observe(source, { childList: true, characterData: true, subtree: true });
  title.append(name, meta);
  wrap.prepend(back);
  wrap.querySelector('.brand')?.after(title);

  const howto = document.querySelector<HTMLDetailsElement>('details.howto');
  const body = howto?.querySelector('.howto-body');
  if (!howto || !body) return;
  const sheet = document.createElement('dialog');
  sheet.className = 'gsheet howto-sheet';
  sheet.setAttribute('aria-labelledby', 'howto-title');
  const head = document.createElement('div');
  head.className = 'gsheet-head';
  const h2 = document.createElement('h2');
  h2.id = 'howto-title';
  h2.textContent = 'How to play';
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'gsheet-close';
  close.setAttribute('aria-label', 'Close');
  close.append(icon('close', 20));
  // Older iPhones (before iOS 15.4) have no dialog.showModal(): there the sheet is shown with the
  // open attribute and a fallback style, and Escape and the buttons close it the same way.
  const modal = typeof sheet.showModal === 'function';
  if (!modal) sheet.classList.add('is-fallback');
  let opener: HTMLElement | null = null;
  const shut = () => {
    if (modal) return sheet.close();
    if (!sheet.hasAttribute('open')) return;
    sheet.removeAttribute('open');
    opener?.focus();
  };
  if (!modal) {
    sheet.addEventListener('keydown', (e) => e.key === 'Escape' && shut());
    // The fallback backdrop is only a shadow, so a tap outside the sheet would reach the game:
    // catch it first, close the sheet and keep the game from seeing it.
    document.addEventListener(
      'click',
      (e) => {
        if (!sheet.hasAttribute('open') || sheet.contains(e.target as Node)) return;
        e.preventDefault();
        e.stopPropagation();
        shut();
      },
      true,
    );
  }
  close.addEventListener('click', shut);
  head.append(h2, close);
  const go = document.createElement('button');
  go.type = 'button';
  go.className = 'btn btn-primary gsheet-go';
  go.textContent = "Let's play";
  go.addEventListener('click', shut);
  sheet.append(head, body, go);
  // A tap on the dimmed backdrop closes the sheet (a tap in the sheet's own padding doesn't).
  sheet.addEventListener('click', (e) => {
    if (e.target !== sheet) return;
    const r = sheet.getBoundingClientRect();
    const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    if (!inside) shut();
  });
  document.body.append(sheet);
  howto.remove();
  // The game-sub row only held How to play in most games; drop it when it's empty.
  const sub = document.querySelector('.game-sub');
  if (sub && !sub.children.length) sub.remove();

  const help = document.createElement('button');
  help.type = 'button';
  help.className = 'game-help';
  help.setAttribute('aria-label', 'How to play');
  help.setAttribute('aria-haspopup', 'dialog');
  help.append(icon('help', 22));
  const open = () => {
    if (sheet.hasAttribute('open')) return;
    if (modal) return sheet.showModal();
    opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    sheet.setAttribute('open', '');
    close.focus();
  };
  help.addEventListener('click', open);
  title.after(help);

  // The first time someone opens a game, show them how it works. Anyone who has played it
  // before (any saved state or stats for it on this device) already knows, and a game restored
  // mid-round must never be covered by a sheet.
  const seen = load<string[]>('howto-seen', []);
  if (!seen.includes(game)) {
    save('howto-seen', [...seen, game]);
    const played = Object.keys(localStorage).some((k) => k.startsWith(`gg:${game}:`));
    if (!played && !/[?&]nohowto\b/.test(location.search) && !navigator.webdriver) requestAnimationFrame(open);
  }
}
