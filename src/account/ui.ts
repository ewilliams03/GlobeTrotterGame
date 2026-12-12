// Small building blocks shared by Profile, Friends and Settings: list rows grouped like iOS
// Settings, bottom sheets, switches, flags and a few line icons. Styles live in ./account.css.
import { COUNTRIES } from '../data/countries';

export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text) n.textContent = text;
  return n;
};
export const button = (text: string, cls = 'btn') => {
  const b = el('button', cls, text);
  b.type = 'button';
  return b;
};
export const statusLine = (cls = 'si-status') => {
  const p = el('p', cls);
  p.setAttribute('role', 'status');
  return p;
};
export const errText = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Something went wrong. Please try again.');

/* ---------- Icons (24px grid, 2px stroke, currentColor) ---------- */
const NS = 'http://www.w3.org/2000/svg';
const PATHS: Record<string, string> = {
  gear: 'M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4ZM19.4 13.5l1.6 1.3-1.9 3.3-2-.7a7.5 7.5 0 0 1-2.2 1.3l-.3 2.1h-3.8l-.3-2.1a7.5 7.5 0 0 1-2.2-1.3l-2 .7-1.9-3.3 1.6-1.3a7.6 7.6 0 0 1 0-3l-1.6-1.3 1.9-3.3 2 .7a7.5 7.5 0 0 1 2.2-1.3l.3-2.1h3.8l.3 2.1a7.5 7.5 0 0 1 2.2 1.3l2-.7 1.9 3.3-1.6 1.3a7.6 7.6 0 0 1 0 3Z',
  chevron: 'm9.5 5.5 6.5 6.5-6.5 6.5',
  back: 'M15 5.5 8.5 12l6.5 6.5',
  search: 'M10.8 17.6a6.8 6.8 0 1 0 0-13.6 6.8 6.8 0 0 0 0 13.6ZM15.8 15.8 20 20',
  close: 'M6.5 6.5l11 11M17.5 6.5l-11 11',
  check: 'm5.5 12.5 4.2 4.2 8.8-9.4',
  share: 'M12 3.5v11M8 7.5l4-4 4 4M6.5 11H5.5v9h13v-9h-1',
  plus: 'M12 5v14M5 12h14',
  pencil: 'M4.5 19.5l1-4.2L15.8 5a1.9 1.9 0 0 1 2.7 0l.5.5a1.9 1.9 0 0 1 0 2.7L8.7 18.5Z',
  person: 'M4.5 20c.8-3.6 3.8-5.5 7.5-5.5s6.7 1.9 7.5 5.5M12 12.3a3.8 3.8 0 1 0 0-7.6 3.8 3.8 0 0 0 0 7.6Z',
  star: 'm12 4 2.4 5 5.4.7-4 3.7 1 5.4L12 16.2l-4.8 2.6 1-5.4-4-3.7 5.4-.7Z',
};
export function uiIcon(name: keyof typeof PATHS, size = 22): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg') as SVGSVGElement;
  for (const [k, v] of Object.entries({ width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', class: 'ui-icon' }))
    svg.setAttribute(k, String(v));
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', PATHS[name]);
  svg.append(p);
  return svg;
}
/** A round, icon-only button with an accessible name. */
export function iconButton(name: keyof typeof PATHS, label: string, cls = 'icon-btn'): HTMLButtonElement {
  const b = button('', cls);
  b.setAttribute('aria-label', label);
  b.append(uiIcon(name));
  return b;
}

/* ---------- Countries and flags (the flag games' own flag-icons files, served from this site) ---------- */
const flagUrls = import.meta.glob('/node_modules/flag-icons/flags/4x3/*.svg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
export const flagUrl = (code: string) => flagUrls[`/node_modules/flag-icons/flags/4x3/${code}.svg`] ?? '';
export const countryName = (code: string) => COUNTRIES[code]?.name ?? code.toUpperCase();
/** A flag image. Decorative unless `alt` is given (the country name is usually written beside it). */
export function flag(code: string, width = 28, alt = ''): HTMLImageElement {
  const img = el('img', 'flag');
  img.src = flagUrl(code);
  img.alt = alt;
  img.width = width;
  img.height = Math.round((width * 3) / 4);
  img.decoding = 'async';
  return img;
}
/** Other names people type when looking for a country. */
const ALIASES: Record<string, string> = {
  gb: 'uk britain great britain england scotland wales northern ireland',
  us: 'usa america united states of america',
  ae: 'uae emirates dubai',
  cd: 'drc congo kinshasa',
  cg: 'congo brazzaville',
  kr: 'korea south korea',
  kp: 'korea north korea',
  cz: 'czech republic',
  ci: 'ivory coast',
  mm: 'burma',
  sz: 'swaziland',
  mk: 'macedonia',
  tl: 'east timor',
  va: 'vatican holy see',
  cv: 'cape verde',
  nl: 'holland',
  tr: 'turkey',
};
export const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').trim();
export const ALL_COUNTRIES = Object.entries(COUNTRIES)
  .map(([code, c]) => ({ code, name: c.name, key: fold(`${c.name} ${ALIASES[code] ?? ''} ${code}`) }))
  .sort((a, b) => a.name.localeCompare(b.name, 'en'));
export const COUNTRY_TOTAL = ALL_COUNTRIES.length;

/* ---------- Countries trotted: a centred count, then flags with their names ---------- */
/**
 * The countries someone has visited, as Profile and a friend's profile both show them: a big centred
 * count with how much of the world that is, then a grid of flags with names (favourite first, starred).
 * Long lists show the first rows and a "Show all" button.
 */
export function placesBlock(o: { codes: string[]; fav: string | null; label: string; limit?: number }): HTMLElement {
  const box = el('div', 'pl');
  const n = o.codes.length;
  const share = Math.max(1, Math.round((n / COUNTRY_TOTAL) * 100));
  const count = el('p', 'pl-count');
  count.append(el('span', 'pl-num', String(n)), ' ', el('span', 'pl-unit', n === 1 ? 'country' : 'countries'));
  const cap = el('p', 'pl-cap', `${share}% of the world`);
  const meter = el('span', 'pl-meter');
  meter.setAttribute('aria-hidden', 'true');
  const fill = el('span', 'pl-meter-fill');
  fill.style.setProperty('--pl-share', `${Math.min(100, (n / COUNTRY_TOTAL) * 100).toFixed(1)}%`);
  meter.append(fill);
  box.append(count, cap, meter);

  const byName = (a: string, b: string) => countryName(a).localeCompare(countryName(b), 'en');
  const codes = [...o.codes].sort((a, b) => Number(b === o.fav) - Number(a === o.fav) || byName(a, b));
  const list = el('ul', 'pl-grid');
  list.setAttribute('role', 'list');
  list.setAttribute('aria-label', o.label);
  list.id = `pl-${Math.random().toString(36).slice(2, 8)}`;
  const limit = o.limit ?? 12;
  const items = codes.map((code, i) => {
    const li = el('li', `pl-item${code === o.fav ? ' is-fav' : ''}`);
    const pic = el('span', 'pl-flag');
    pic.append(flag(code, 44));
    if (code === o.fav) {
      const star = el('span', 'pl-star');
      star.append(uiIcon('star', 12));
      pic.append(star);
    }
    li.append(pic, el('span', 'pl-name', countryName(code)));
    if (code === o.fav) li.append(el('span', 'visually-hidden', ', favourite'));
    if (i >= limit) li.hidden = true;
    return li;
  });
  list.append(...items);
  box.append(list);
  if (codes.length > limit) {
    const more = button(`Show all ${codes.length}`, 'text-btn pl-more');
    more.setAttribute('aria-expanded', 'false');
    more.setAttribute('aria-controls', list.id);
    more.addEventListener('click', () => {
      const open = more.getAttribute('aria-expanded') !== 'true';
      items.forEach((li, i) => (li.hidden = !open && i >= limit));
      more.setAttribute('aria-expanded', String(open));
      more.textContent = open ? 'Show fewer' : `Show all ${codes.length}`;
      if (open) items[limit]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
    box.append(more);
  }
  return box;
}

/* ---------- Grouped list rows ---------- */
export interface RowOptions {
  title: string;
  sub?: string | null;
  lead?: Node | null;
  trail?: Node | string | null;
  /** A link row (chevron added unless `trail` is given). */
  href?: string;
  /** A button row. */
  onClick?: (e: MouseEvent) => void;
  /** Extra classes on the row. */
  cls?: string;
  chevron?: boolean;
}
export function row(o: RowOptions): HTMLLIElement {
  const li = el('li');
  const inner: HTMLElement = o.href ? Object.assign(el('a'), { href: o.href }) : o.onClick ? button('') : el('div');
  inner.className = `lg-row${o.cls ? ` ${o.cls}` : ''}`;
  if (o.lead) {
    const lead = el('span', 'lg-lead');
    lead.append(o.lead);
    inner.append(lead);
    li.classList.add('has-lead');
  }
  const text = el('span', 'lg-text');
  text.append(el('span', 'lg-title', o.title));
  if (o.sub) text.append(el('span', 'lg-sub', o.sub));
  inner.append(text);
  if (o.trail != null) {
    const t = el('span', 'lg-trail');
    t.append(o.trail);
    inner.append(t);
  }
  if ((o.href && o.chevron !== false) || o.chevron) {
    const chev = uiIcon('chevron', 18);
    chev.classList.add('lg-chev');
    inner.append(chev);
  }
  if (o.onClick) inner.addEventListener('click', o.onClick as EventListener);
  li.append(inner);
  return li;
}
/** One rounded block of rows, optionally with a small title above and a note below. */
export function group(rows: (HTMLElement | null | false | undefined)[], opts: { title?: string; note?: string; id?: string; cls?: string } = {}): HTMLElement {
  const sec = el('section', `lg-group${opts.cls ? ` ${opts.cls}` : ''}`);
  if (opts.id) sec.id = opts.id;
  if (opts.title) {
    const h = el('h2', 'lg-head', opts.title);
    h.id = `${opts.id ?? `g-${Math.random().toString(36).slice(2, 7)}`}-h`;
    sec.setAttribute('aria-labelledby', h.id);
    sec.append(h);
  }
  const ul = el('ul', 'lg');
  ul.setAttribute('role', 'list');
  for (const r of rows) if (r) ul.append(r);
  sec.append(ul);
  if (opts.note) sec.append(el('p', 'lg-note', opts.note));
  return sec;
}

/** A row with an on/off switch. The whole row is the label, so the switch is easy to hit. */
export function switchRow(o: { id: string; title: string; sub?: string; checked: boolean; disabled?: boolean; onChange: (on: boolean, input: HTMLInputElement) => void }) {
  const li = el('li');
  const label = el('label', 'lg-row lg-switch');
  label.htmlFor = o.id;
  const text = el('span', 'lg-text');
  text.append(el('span', 'lg-title', o.title));
  const sub = el('span', 'lg-sub', o.sub ?? '');
  if (o.sub) text.append(sub);
  const input = el('input', 'switch');
  Object.assign(input, { type: 'checkbox', id: o.id, checked: o.checked, disabled: !!o.disabled });
  input.setAttribute('role', 'switch');
  input.addEventListener('change', () => o.onChange(input.checked, input));
  label.append(text, input);
  li.append(label);
  return { li, input, sub };
}

/* ---------- Sheets: slide up from the bottom on phones, centred on laptops ---------- */
export interface Sheet {
  dialog: HTMLDialogElement;
  body: HTMLElement;
  head: HTMLElement;
  open: () => void;
  close: () => Promise<void>;
  /** Called after the sheet has closed (any way: button, Escape, backdrop). */
  onClose: (fn: () => void) => void;
}
let sheets = 0;
export function sheet(o: { title: string; tall?: boolean; cls?: string; left?: HTMLElement; right?: HTMLElement; hideTitle?: boolean; mount?: HTMLElement }): Sheet {
  const dialog = el('dialog', `sheet${o.tall ? ' sheet-tall' : ''}${o.cls ? ` ${o.cls}` : ''}`);
  const id = `sheet-${++sheets}`;
  dialog.setAttribute('aria-labelledby', `${id}-t`);
  const panel = el('div', 'sheet-panel');
  const grab = el('div', 'sheet-grab');
  grab.setAttribute('aria-hidden', 'true');
  const head = el('div', 'sheet-head');
  const title = el('h2', `sheet-title${o.hideTitle ? ' visually-hidden' : ''}`, o.title);
  title.id = `${id}-t`;
  // Opening lands on the title (read out first, no focus ring, no keyboard popping up).
  title.tabIndex = -1;
  title.autofocus = true;
  const left = el('div', 'sheet-side');
  if (o.left) left.append(o.left);
  const right = el('div', 'sheet-side sheet-side-r');
  const closeBtn = iconButton('close', 'Close', 'icon-btn sheet-x');
  right.append(o.right ?? closeBtn);
  head.append(left, title, right);
  const body = el('div', 'sheet-body');
  panel.append(grab, head, body);
  dialog.append(panel);
  (o.mount ?? document.body).append(dialog);

  const after: (() => void)[] = [];
  let closing: Promise<void> | null = null;
  const reduce = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const close = () => {
    if (!dialog.open) return Promise.resolve();
    closing ??= new Promise<void>((done) => {
      dialog.classList.remove('is-open');
      const finish = () => {
        dialog.close();
        document.documentElement.classList.toggle('sheet-lock', !!document.querySelector('dialog.sheet[open]'));
        closing = null;
        after.forEach((f) => f());
        done();
      };
      if (reduce()) finish();
      else setTimeout(finish, 230);
    });
    return closing;
  };
  const open = () => {
    if (dialog.open) return;
    dialog.showModal();
    document.documentElement.classList.add('sheet-lock');
    // Two frames, so the starting position is painted before it slides in.
    requestAnimationFrame(() => requestAnimationFrame(() => dialog.classList.add('is-open')));
  };
  closeBtn.addEventListener('click', () => void close());
  dialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    void close();
  });
  // A tap on the dimmed backdrop (outside the panel) closes it.
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) void close();
  });
  // Pull the handle or header down to close (phones).
  let startY = 0;
  let dy = 0;
  const down = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' || (e.target as Element).closest('button, input, a')) return;
    startY = e.clientY;
    dy = 0;
    panel.classList.add('is-dragging');
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    if (!startY) return;
    dy = Math.max(0, e.clientY - startY);
    panel.style.transform = dy ? `translateY(${dy}px)` : '';
  };
  const up = () => {
    if (!startY) return;
    startY = 0;
    panel.classList.remove('is-dragging');
    panel.style.transform = '';
    if (dy > 90) void close();
  };
  for (const t of [grab, head]) {
    t.addEventListener('pointerdown', down);
    t.addEventListener('pointermove', move);
    t.addEventListener('pointerup', up);
    t.addEventListener('pointercancel', up);
  }
  return { dialog, body, head, open, close, onClose: (fn) => after.push(fn) };
}

/** The page's own 56px top bar (phones); a plain title row on laptops. */
export function appBar(o: { title: string; heading?: boolean; back?: { href: string; label: string }; actions?: HTMLElement[] }): HTMLElement {
  const bar = el('header', `app-bar${o.back ? ' has-back' : ''}`);
  if (o.back) {
    const a = el('a', 'icon-btn app-back');
    a.href = o.back.href;
    a.setAttribute('aria-label', o.back.label);
    a.append(uiIcon('back', 24));
    bar.append(a);
  }
  bar.append(el(o.heading ? 'h1' : 'p', 'app-bar-title', o.title));
  const actions = el('div', 'app-bar-actions');
  actions.append(...(o.actions ?? []));
  bar.append(actions);
  return bar;
}
/** The gear that opens Settings. */
export function settingsLink(): HTMLAnchorElement {
  const a = el('a', 'icon-btn');
  a.href = '/settings';
  a.setAttribute('aria-label', 'Settings');
  a.append(uiIcon('gear', 24));
  return a;
}

/** Text button for sheet headers ("Done", "Save", "Cancel"). */
export const headButton = (text: string, strong = false) => button(text, `head-btn${strong ? ' is-strong' : ''}`);
