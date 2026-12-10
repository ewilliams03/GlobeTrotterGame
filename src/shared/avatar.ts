// Your traveller: a small drawn character. Saved on this device, and on your account (so friends
// see it) when you're signed in.
//
// A look is eight characters, one per part, each a base-36 digit: skin, hair, hair colour, face,
// extra, hat, jacket, background. Looks saved before December 2026 were four digits (skin, hair,
// hat, jacket); they still work and are read as the nearest new look. api/_lib/friends.js accepts
// the same two shapes.
import './traveller.css';

const NS = 'http://www.w3.org/2000/svg';
const KEY = 'gg:avatar';
const INK = '#241a14';

type Option = { name: string; colour?: string };
type Part = { label: string; options: Option[]; kind: 'swatch' | 'look' };

const SKIN: Option[] = [
  { name: 'Very light', colour: '#fbe3cd' },
  { name: 'Light', colour: '#f6d3b3' },
  { name: 'Fair', colour: '#e8b48c' },
  { name: 'Medium', colour: '#d9a06f' },
  { name: 'Tan', colour: '#c98d5f' },
  { name: 'Brown', colour: '#9a6440' },
  { name: 'Dark brown', colour: '#6b4226' },
  { name: 'Deep', colour: '#4f2f1c' },
];
const HAIR: Option[] = ['None', 'Buzz', 'Short', 'Swept', 'Spiky', 'Bob', 'Long', 'Ponytail', 'Bun', 'Curly', 'Afro', 'Braids'].map((name) => ({ name }));
const HAIR_COLOUR: Option[] = [
  { name: 'Black', colour: '#1c1410' },
  { name: 'Dark brown', colour: '#2b2018' },
  { name: 'Brown', colour: '#5e3b22' },
  { name: 'Blond', colour: '#d9a845' },
  { name: 'Ginger', colour: '#c0592a' },
  { name: 'Auburn', colour: '#8a3420' },
  { name: 'Grey', colour: '#8f8f94' },
  { name: 'White', colour: '#e9e4dc' },
  { name: 'Blue', colour: '#3a68c9' },
  { name: 'Pink', colour: '#de7aa8' },
];
const FACE: Option[] = ['Smile', 'Grin', 'Calm', 'Wink', 'Happy', 'Surprised'].map((name) => ({ name }));
const EXTRA: Option[] = ['None', 'Glasses', 'Sunglasses', 'Freckles', 'Rosy cheeks', 'Beard', 'Moustache', 'Earrings', 'Scarf'].map((name) => ({ name }));
const HAT: Option[] = ['None', 'Explorer', 'Cap', 'Beanie', 'Sun hat', 'Beret', 'Bucket hat', 'Headphones'].map((name) => ({ name }));
const JACKET: Option[] = [
  { name: 'Orange', colour: '#d9531e' },
  { name: 'Blue', colour: '#2f6fb5' },
  { name: 'Green', colour: '#2d8a5f' },
  { name: 'Pink', colour: '#c4467f' },
  { name: 'Navy', colour: '#2a3350' },
  { name: 'Red', colour: '#c8372d' },
  { name: 'Yellow', colour: '#e0ac2a' },
  { name: 'Purple', colour: '#6d4bb3' },
  { name: 'Teal', colour: '#1f8a8a' },
  { name: 'Charcoal', colour: '#3a3b40' },
];
const BACKDROP: Option[] = [
  { name: 'Sky', colour: '#cfe3ef' },
  { name: 'Sand', colour: '#f1e2c4' },
  { name: 'Mint', colour: '#cfeadb' },
  { name: 'Peach', colour: '#f8d6c6' },
  { name: 'Lilac', colour: '#e0d6f2' },
  { name: 'Butter', colour: '#f6ebb4' },
  { name: 'Rose', colour: '#f4d0dc' },
  { name: 'Slate', colour: '#d3dae3' },
];

/** The parts in look order (the builder shows them in this order too). */
export const PARTS: Part[] = [
  { label: 'Skin', options: SKIN, kind: 'swatch' },
  { label: 'Hair', options: HAIR, kind: 'look' },
  { label: 'Hair colour', options: HAIR_COLOUR, kind: 'swatch' },
  { label: 'Face', options: FACE, kind: 'look' },
  { label: 'Extras', options: EXTRA, kind: 'look' },
  { label: 'Hat', options: HAT, kind: 'look' },
  { label: 'Jacket', options: JACKET, kind: 'swatch' },
  { label: 'Background', options: BACKDROP, kind: 'swatch' },
];
const DEFAULT = '22100100'; // short dark hair, explorer hat, orange jacket, sky

const OLD = /^[0-4][0-5][0-4][0-4]$/;
const OLD_SKIN = [1, 2, 4, 5, 6];
const OLD_HAIR = [[2, 1], [2, 3], [6, 1], [6, 4], [9, 0], [0, 1]]; // [style, colour]

/** Any saved look (old four-digit or current) as a current look, or null if it isn't one. */
export function normalLook(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  if (OLD.test(v)) {
    const [s, h, t, j] = v.split('').map(Number);
    const [style, colour] = OLD_HAIR[h];
    return [OLD_SKIN[s], style, colour, 0, 0, t, j, 0].map((n) => n.toString(36)).join('');
  }
  if (v.length !== PARTS.length) return null;
  for (let i = 0; i < v.length; i++) {
    const n = parseInt(v[i], 36);
    if (!/[0-9a-z]/.test(v[i]) || !(n < PARTS[i].options.length)) return null;
  }
  return v;
}
export const isLook = (v: unknown): v is string => normalLook(v) !== null;

/** The look chosen on this device, if any. */
export function savedLook(): string | null {
  try {
    return normalLook(localStorage.getItem(KEY));
  } catch {
    return null;
  }
}
export function saveLook(look: string): void {
  try {
    localStorage.setItem(KEY, look);
  } catch {
    /* storage blocked: the look lasts for this page only */
  }
}

/** A steady look for someone who hasn't chosen one, picked from their name. */
export function lookFor(seed: string): string {
  let h = 7;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return PARTS.map((p, i) => {
    h = (Math.imul(h ^ (h >>> 15), 2246822507) + i) >>> 0;
    // Most people get a plain smile and no extras, so a crowd of strangers doesn't look like fancy dress.
    if ((p === PARTS[3] || p === PARTS[4]) && h % 3) return '0';
    return (h % p.options.length).toString(36);
  }).join('');
}
export const randomLook = () => PARTS.map((p) => Math.floor(Math.random() * p.options.length).toString(36)).join('');
export const myLook = () => savedLook() ?? DEFAULT;

type Attrs = Record<string, string | number>;
function shape(tag: string, attrs: Attrs): SVGElement {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  return n;
}
const path = (d: string, fill: string, extra: Attrs = {}) => shape('path', { d, fill, ...extra });
const circle = (cx: number, cy: number, r: number, fill: string, extra: Attrs = {}) => shape('circle', { cx, cy, r, fill, ...extra });
const line = (d: string, width = 1.5, colour = INK) => path(d, 'none', { stroke: colour, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });

const SHORT_FRONT = 'M20 27c-1-9 5-13 12-13s13 4 12 13c-3-1-5-4-6-7-4 4-11 6-18 7z';
const CURLS = [[22, 22], [26, 17], [32, 15], [38, 17], [42, 22], [20, 27], [44, 27]];

/** Hair that sits behind the head and shoulders. */
function hairBack(style: string, c: string): SVGElement[] {
  switch (style) {
    case 'Bob': return [path('M18 30c0-12 6-18 14-18s14 6 14 18v8c-3 1.5-6 .5-7-2V27H25v9c-1 2.5-4 3.5-7 2z', c)];
    case 'Long': return [path('M17 27c0-11 6-17 15-17s15 6 15 17v17c-4 3-8 1-9-2H26c-1 3-5 5-9 2z', c)];
    case 'Ponytail': return [path('M40 15c8 0 12 7 11 16-.5 6-3 10-6 12 1.5-6 1-13-3-18z', c)];
    case 'Afro': return [circle(32, 23, 17.5, c)];
    case 'Braids': return [19.5, 44.5].flatMap((x) => [33, 38, 43].map((y) => circle(x, y, 2.8, c)));
    default: return [];
  }
}
/** Hair over the head. */
function hairFront(style: string, c: string): SVGElement[] {
  switch (style) {
    case 'Buzz': return [path('M20.3 26c-.6-8.5 4.8-13.2 11.7-13.2S44.3 17.5 43.7 26c-3-2.6-7-3.8-11.7-3.8S23.3 23.4 20.3 26z', c, { opacity: 0.9 })];
    case 'Short': case 'Long': case 'Ponytail': case 'Braids': return [path(SHORT_FRONT, c)];
    case 'Swept': return [path('M20 28c-1.5-10 4.5-15 12.5-15 7 0 12 4.5 11.5 12-5 0-11-2-15-6-2 4-5 7-9 9z', c)];
    case 'Spiky': return [path('M20 27l-1.5-9 4 2.5 1-7 4.5 4 3.5-7 3 6.5 4.5-5 .5 7 4.5-1.5-2 9.5c-3-1.5-5.5-4-6.5-7-4 4-10 6.5-15.5 7z', c)];
    case 'Bob': return [path('M20 25.5c-.5-8 5-12.5 12-12.5s12.5 4.5 12 12.5c-3.5-2-7.5-3-12-3s-8.5 1-12 3z', c)];
    case 'Bun': return [circle(32, 11.5, 5.5, c), path(SHORT_FRONT, c)];
    case 'Curly': return CURLS.map(([x, y]) => circle(x, y, 5, c));
    case 'Afro': return [path('M21 25c1-7 5.5-10.5 11-10.5S42 18 43 25c-3.5-2-7-3-11-3s-7.5 1-11 3z', c)];
    default: return [];
  }
}
function hat(name: string): SVGElement[] {
  switch (name) {
    case 'Explorer': return [path('M22 21c0-8 4-11 10-11s10 3 10 11z', '#b08a4f'), path('M12 21.5c6-3 34-3 40 0-6 3.5-34 3.5-40 0z', '#9b7740'), path('M22.3 18h19.4v3H22.3z', '#5d4526')];
    case 'Cap': return [path('M20 22c0-8 5-12 12-12s12 4 12 12z', '#c8372d'), path('M40 20h13c0 3-4 4-13 3z', '#a42c24')];
    case 'Beanie': return [path('M20 23c0-9 5-14 12-14s12 5 12 14z', '#3d5a99'), path('M19.5 19.5h25v5h-25z', '#2f4678'), circle(32, 8.5, 3.5, '#e9edf5')];
    case 'Sun hat': return [path('M23 20c0-7 3-10 9-10s9 3 9 10z', '#ecd08a'), shape('ellipse', { cx: 32, cy: 20.5, rx: 21, ry: 4, fill: '#e2c070' }), path('M23 17h18v3H23z', '#c4467f')];
    case 'Beret': return [shape('ellipse', { cx: 30, cy: 16.5, rx: 14, ry: 6, fill: '#2a3350', transform: 'rotate(-10 30 16.5)' }), circle(29, 10.2, 1.7, '#2a3350')];
    case 'Bucket hat': return [path('M22.5 21c0-8 4-11 9.5-11s9.5 3 9.5 11z', '#7d8f5a'), path('M17.5 20.5h29l-3.5 5H21z', '#6c7d4c')];
    case 'Headphones': return [line('M18.5 29c0-11.5 6.5-16.5 13.5-16.5S45.5 17.5 45.5 29', 3, '#2a2a2e'), shape('rect', { x: 15.5, y: 24, width: 6.5, height: 11, rx: 3, fill: '#2a2a2e' }), shape('rect', { x: 42, y: 24, width: 6.5, height: 11, rx: 3, fill: '#2a2a2e' }), circle(18.75, 29.5, 1.6, '#d9531e'), circle(45.25, 29.5, 1.6, '#d9531e')];
    default: return [];
  }
}
function eyes(face: string): SVGElement[] {
  const dot = (x: number) => circle(x, 29, face === 'Surprised' ? 1.9 : 1.6, INK);
  const shut = (x: number) => line(`M${x - 1.7} 29.6c1-1.4 2.4-1.4 3.4 0`);
  if (face === 'Happy') return [shut(27.5), shut(36.5)];
  if (face === 'Wink') return [shut(27.5), dot(36.5)];
  return [dot(27.5), dot(36.5)];
}
function mouth(face: string): SVGElement[] {
  if (face === 'Grin') return [path('M27.8 33.6h8.4c0 3-2 4.6-4.2 4.6s-4.2-1.6-4.2-4.6z', '#7a2e2a'), path('M28.6 33.6h6.8v1.2h-6.8z', '#f4efe6')];
  if (face === 'Calm') return [line('M29.2 35h5.6')];
  if (face === 'Surprised') return [circle(32, 35.2, 1.8, '#7a2e2a')];
  return [line('M28 34.5c2.4 2 5.6 2 8 0')];
}

/** The traveller as an SVG. Decorative: whatever it sits beside carries the name. `zoom` crops to the head (for the builder's buttons). */
export function traveller(look: string, size = 48, zoom = false): SVGSVGElement {
  const l = normalLook(look) ?? DEFAULT;
  const [s, h, hc, f, x, t, j, b] = l.split('').map((d) => parseInt(d, 36));
  const skin = SKIN[s].colour!;
  const style = HAIR[h].name;
  const hairC = HAIR_COLOUR[hc].colour!;
  const face = FACE[f].name;
  const extra = EXTRA[x].name;
  const jacket = JACKET[j].colour!;
  const svg = shape('svg', { viewBox: zoom ? '10 5 44 44' : '0 0 64 64', width: size, height: size, 'aria-hidden': 'true', class: 'traveller' }) as SVGSVGElement;
  svg.dataset.look = l;
  const add = (...n: SVGElement[]) => svg.append(...n);
  add(zoom ? shape('rect', { x: 0, y: 0, width: 64, height: 64, fill: BACKDROP[b].colour! }) : circle(32, 32, 32, BACKDROP[b].colour!));
  add(...hairBack(style, hairC));
  // Jacket, backpack straps, neck, ears, head.
  add(path('M12 60c2-12 10-17 20-17s18 5 20 17a32 32 0 0 1-40 0z', jacket));
  add(path('M21 46l3 17h-4l-3-14zM43 46l-3 17h4l3-14z', '#7a5230'));
  add(path('M28 37h8v8c-2 3-6 3-8 0z', skin));
  add(circle(20.5, 29, 2.6, skin), circle(43.5, 29, 2.6, skin), circle(32, 28, 12, skin));
  if (extra === 'Scarf') {
    const c = jacket === '#e0ac2a' ? '#c8372d' : '#e0ac2a';
    add(path('M35.5 44.5l3.5 9-3.6 1.2-2.4-9.4z', c), path('M23 41.5c5.5 3 12.5 3 18 0l1.6 4.2c-6.4 3.8-14.8 3.8-21.2 0z', c));
  }
  if (extra === 'Earrings') add(circle(20.5, 32.6, 1.3, '#e0b12f'), circle(43.5, 32.6, 1.3, '#e0b12f'));
  if (extra === 'Rosy cheeks') add(circle(24.5, 33, 2.4, '#e8807a', { opacity: 0.45 }), circle(39.5, 33, 2.4, '#e8807a', { opacity: 0.45 }));
  if (extra === 'Freckles') for (const [fx, fy] of [[24, 32], [26, 33.5], [23.5, 34.5], [40, 32], [38, 33.5], [40.5, 34.5]]) add(circle(fx, fy, 0.6, '#9a5a34', { opacity: 0.7 }));
  if (extra === 'Beard') add(path('M20.6 30c.4 8.6 5.2 13.4 11.4 13.4S43 38.6 43.4 30c-1.6 2.8-3.6 4.6-5.6 5.2-1.7-1.7-9.9-1.7-11.6 0-2-.6-4-2.4-5.6-5.2z', hairC));
  add(...hairFront(style, hairC));
  add(...eyes(face), ...mouth(face));
  if (extra === 'Moustache') add(path('M26.3 34.4c1.6-2.3 4-2.8 5.7-1.2 1.7-1.6 4.1-1.1 5.7 1.2-2 .5-3.9.2-5.7-.9-1.8 1.1-3.7 1.4-5.7.9z', hairC));
  if (extra === 'Glasses') add(circle(27.5, 29, 3.4, 'none', { stroke: '#2a2a2e', 'stroke-width': 1.3 }), circle(36.5, 29, 3.4, 'none', { stroke: '#2a2a2e', 'stroke-width': 1.3 }), line('M30.9 29h2.2', 1.3, '#2a2a2e'));
  if (extra === 'Sunglasses') add(shape('rect', { x: 23.3, y: 26.4, width: 8, height: 5.4, rx: 2.4, fill: '#1d2230' }), shape('rect', { x: 32.7, y: 26.4, width: 8, height: 5.4, rx: 2.4, fill: '#1d2230' }), line('M31 28.2h2', 1.3, '#1d2230'));
  add(...hat(HAT[t].name));
  return svg;
}

const HAT_AT = PARTS.findIndex((p) => p.options === HAT);
const noHat = (look: string) => look.slice(0, HAT_AT) + '0' + look.slice(HAT_AT + 1);

/**
 * The builder: one tab per part, its choices below, and "Surprise me".
 * Calls onChange with every new look (already saved on this device).
 */
export function travellerBuilder(onChange: (look: string) => void): HTMLElement {
  let look = myLook();
  let open = 1; // start on Hair, the part people most want to change
  const box = document.createElement('div');
  box.className = 'tv-builder';
  const uid = Math.random().toString(36).slice(2, 7);

  const tabs = document.createElement('div');
  tabs.className = 'tv-tabs';
  tabs.setAttribute('role', 'tablist');
  tabs.setAttribute('aria-label', 'Change part');
  const panels: HTMLElement[] = [];
  const redraws: (() => void)[] = [];
  const tabButtons = PARTS.map((part, i) => {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.className = 'tv-tab';
    tab.id = `tv-tab-${uid}-${i}`;
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', `tv-panel-${uid}-${i}`);
    tab.textContent = part.label;
    tab.addEventListener('click', () => show(i));
    tab.addEventListener('keydown', (e) => {
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!step) return;
      e.preventDefault();
      show((open + step + PARTS.length) % PARTS.length);
      tabButtons[open].focus();
    });
    tabs.append(tab);

    const panel = document.createElement('div');
    panel.className = 'tv-options';
    panel.id = `tv-panel-${uid}-${i}`;
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', tab.id);
    part.options.forEach((opt, v) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `tv-option ${part.kind === 'swatch' ? 'tv-swatch' : 'tv-thumb'}`;
      b.setAttribute('aria-label', `${part.label}: ${opt.name}`);
      b.title = opt.name;
      const pick = () => look.slice(0, i) + v.toString(36) + look.slice(i + 1);
      if (part.kind === 'swatch') {
        const dot = shape('svg', { viewBox: '0 0 24 24', width: 28, height: 28, 'aria-hidden': 'true' });
        dot.append(circle(12, 12, 11, opt.colour!));
        b.append(dot);
      } else {
        // Hair choices are shown without a hat, so you can see them.
        const preview = () => (i === 1 ? noHat(pick()) : pick());
        redraws.push(() => b.replaceChildren(traveller(preview(), 52, true)));
      }
      b.addEventListener('click', () => set1(pick()));
      panel.append(b);
    });
    panels.push(panel);
    return tab;
  });

  const surprise = document.createElement('button');
  surprise.type = 'button';
  surprise.className = 'btn tv-surprise';
  surprise.textContent = 'Surprise me';
  surprise.addEventListener('click', () => set1(randomLook()));

  function show(i: number) {
    open = i;
    tabButtons.forEach((t, k) => {
      t.setAttribute('aria-selected', String(k === i));
      t.tabIndex = k === i ? 0 : -1;
    });
    panels.forEach((p, k) => (p.hidden = k !== i));
  }
  function mark() {
    panels.forEach((p, i) => p.querySelectorAll('button').forEach((b, v) => b.setAttribute('aria-pressed', String(parseInt(look[i], 36) === v))));
    redraws.forEach((r) => r());
  }
  function set1(next: string) {
    look = next;
    saveLook(look);
    mark();
    onChange(look);
  }
  show(open);
  mark();
  box.append(tabs, ...panels, surprise);
  return box;
}
