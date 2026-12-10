// The three places in the app: Play, Friends, You. Header links on a laptop, a bottom tab bar on
// a phone. The You tab wears your traveller once you've made one.
import { icon } from './icons';
import { signedInHint } from './account';
import { savedLook, traveller } from './avatar';

/** Swap the You tab's icon for the player's traveller. */
export function refreshTabFace(look: string) {
  const tab = document.querySelector('.tabbar a[href="/account"]');
  tab?.firstElementChild?.replaceWith(traveller(look, 24));
}

export function buildNav() {
  const path = window.location.pathname.replace(/\/$/, '') || '/';
  if (path.startsWith('/admin')) return;
  const places: [string, string, string, boolean][] = [
    ['/', 'Play', 'home', path === '/' || path.startsWith('/games')],
    ['/friends', 'Friends', 'friends', path === '/friends'],
    ['/account', 'You', 'person', path === '/account'],
  ];
  const link = ([href, label, , current]: (typeof places)[number]) => {
    const a = document.createElement('a');
    a.href = href;
    if (current) a.setAttribute('aria-current', 'page');
    if (href === '/account') a.dataset.signed = signedInHint() ? 'yes' : 'no';
    const text = document.createElement('span');
    text.textContent = label;
    a.append(text);
    return a;
  };

  const header = document.querySelector<HTMLElement>('.site-nav');
  header?.replaceChildren(
    ...places.map((p) => {
      const a = link(p);
      if (p[0] === '/account') a.className = 'nav-account';
      return a;
    }),
  );

  const bar = document.createElement('nav');
  bar.className = 'tabbar';
  bar.setAttribute('aria-label', 'App');
  const look = savedLook();
  for (const p of places) {
    const a = link(p);
    a.prepend(p[0] === '/account' && look ? traveller(look, 24) : icon(p[2], 22));
    bar.append(a);
  }
  document.body.append(bar);

  // Already on the home page: "Play" glides back to the top instead of reloading it.
  if (path === '/') {
    bar.querySelector('a')!.addEventListener('click', (e) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      if (window.location.hash) history.pushState(null, '', '/');
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
    });
  }

  // About moved out of the main navigation; it stays a tap away at the bottom of every page.
  const legal = document.querySelector('.site-footer nav');
  if (legal && !legal.querySelector('a[href="/about"]')) {
    const a = document.createElement('a');
    a.href = '/about';
    a.textContent = 'About';
    legal.prepend(a);
  }
}
