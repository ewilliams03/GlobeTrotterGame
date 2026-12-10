// Your traveller: a small drawn character made from four choices. Saved on this device, and on
// your account (so friends see it) when you're signed in. A look is four digits: skin, hair,
// hat, jacket. api/_lib/friends.js accepts the same ranges.
import './traveller.css';

const NS = 'http://www.w3.org/2000/svg';
const KEY = 'gg:avatar';

const SKIN = ['#f6d3b3', '#e8b48c', '#c98d5f', '#9a6440', '#6b4226'];
const HAIR = [
  { name: 'Short dark', colour: '#2b2018', style: 'short' },
  { name: 'Short blond', colour: '#d9a845', style: 'short' },
  { name: 'Long dark', colour: '#2b2018', style: 'long' },
  { name: 'Long ginger', colour: '#b5521f', style: 'long' },
  { name: 'Curly', colour: '#1c1410', style: 'curly' },
  { name: 'None', colour: '', style: 'none' },
];
const HATS = ['None', 'Explorer', 'Cap', 'Beanie', 'Sun hat'];
const JACKETS = [
  { name: 'Orange', colour: '#d9531e' },
  { name: 'Blue', colour: '#2f6fb5' },
  { name: 'Green', colour: '#2d8a5f' },
  { name: 'Pink', colour: '#c4467f' },
  { name: 'Navy', colour: '#2a3350' },
];
const SKIN_NAMES = ['Light', 'Fair', 'Tan', 'Brown', 'Deep'];

export const PARTS = [
  { label: 'Skin', options: SKIN_NAMES, swatches: SKIN },
  { label: 'Hair', options: HAIR.map((h) => h.name) },
  { label: 'Hat', options: HATS },
  { label: 'Jacket', options: JACKETS.map((j) => j.name), swatches: JACKETS.map((j) => j.colour) },
] as { label: string; options: string[]; swatches?: string[] }[];

export const isLook = (v: unknown): v is string => typeof v === 'string' && /^[0-4][0-5][0-4][0-4]$/.test(v);

/** The look chosen on this device, if any. */
export function savedLook(): string | null {
  try {
    const v = localStorage.getItem(KEY);
    return isLook(v) ? v : null;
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
  return PARTS.map((p, i) => (h >>> (i * 5)) % p.options.length).join('');
}
export const randomLook = () => PARTS.map((p) => Math.floor(Math.random() * p.options.length)).join('');
export const myLook = () => savedLook() ?? '1010';

type Attrs = Record<string, string | number>;
function shape(tag: string, attrs: Attrs): SVGElement {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  return n;
}
const path = (d: string, fill: string, extra: Attrs = {}) => shape('path', { d, fill, ...extra });
const circle = (cx: number, cy: number, r: number, fill: string) => shape('circle', { cx, cy, r, fill });

/** The traveller as an SVG. Decorative: whatever it sits beside carries the name. */
export function traveller(look: string, size = 48): SVGSVGElement {
  const [s, h, t, j] = (isLook(look) ? look : '1010').split('').map(Number);
  const skin = SKIN[s];
  const hair = HAIR[h];
  const svg = shape('svg', { viewBox: '0 0 64 64', width: size, height: size, 'aria-hidden': 'true', class: 'traveller' }) as SVGSVGElement;
  svg.dataset.look = look;
  svg.append(circle(32, 32, 32, '#cfe3ef'));
  const add = (...n: SVGElement[]) => svg.append(...n);
  if (hair.style === 'long') add(path('M17 27c0-11 6-17 15-17s15 6 15 17v17c-4 3-8 1-9-2H26c-1 3-5 5-9 2z', hair.colour));
  // Jacket, backpack straps, neck, head.
  add(path('M12 60c2-12 10-17 20-17s18 5 20 17a32 32 0 0 1-40 0z', JACKETS[j].colour));
  add(path('M21 46l3 17h-4l-3-14zM43 46l-3 17h4l3-14z', '#7a5230'));
  add(path('M28 37h8v8c-2 3-6 3-8 0z', skin));
  add(circle(20.5, 29, 2.6, skin), circle(43.5, 29, 2.6, skin), circle(32, 28, 12, skin));
  if (hair.style === 'short' || hair.style === 'long') add(path('M20 27c-1-9 5-13 12-13s13 4 12 13c-3-1-5-4-6-7-4 4-11 6-18 7z', hair.colour));
  if (hair.style === 'curly') for (const [x, y] of [[22, 22], [26, 17], [32, 15], [38, 17], [42, 22], [20, 27], [44, 27]]) add(circle(x, y, 5, hair.colour));
  add(circle(27.5, 29, 1.6, '#241a14'), circle(36.5, 29, 1.6, '#241a14'));
  add(path('M28 34.5c2.4 2 5.6 2 8 0', 'none', { stroke: '#241a14', 'stroke-width': 1.5, 'stroke-linecap': 'round' }));
  if (t === 1) add(path('M22 21c0-8 4-11 10-11s10 3 10 11z', '#b08a4f'), path('M12 21.5c6-3 34-3 40 0-6 3.5-34 3.5-40 0z', '#9b7740'), path('M22.3 18h19.4v3H22.3z', '#5d4526'));
  if (t === 2) add(path('M20 22c0-8 5-12 12-12s12 4 12 12z', '#c8372d'), path('M40 20h13c0 3-4 4-13 3z', '#a42c24'));
  if (t === 3) add(path('M20 23c0-9 5-14 12-14s12 5 12 14z', '#3d5a99'), path('M19.5 19.5h25v5h-25z', '#2f4678'), circle(32, 8.5, 3.5, '#e9edf5'));
  if (t === 4) add(path('M23 20c0-7 3-10 9-10s9 3 9 10z', '#ecd08a'), shape('ellipse', { cx: 32, cy: 20.5, rx: 21, ry: 4, fill: '#e2c070' }), path('M23 17h18v3H23z', '#c4467f'));
  return svg;
}

/**
 * The builder: a big preview, one row of choices per part, and "Surprise me".
 * Calls onChange with every new look (already saved on this device).
 */
export function travellerBuilder(onChange: (look: string) => void): HTMLElement {
  let look = myLook();
  const box = document.createElement('div');
  box.className = 'tv-builder';
  const rows = PARTS.map((part, i) => {
    const set = document.createElement('fieldset');
    set.className = 'tv-row';
    const legend = document.createElement('legend');
    legend.textContent = part.label;
    const opts = document.createElement('div');
    opts.className = 'tv-options';
    part.options.forEach((name, v) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'tv-option';
      if (part.swatches) {
        b.classList.add('tv-swatch');
        b.setAttribute('aria-label', `${part.label}: ${name}`);
        const dot = shape('svg', { viewBox: '0 0 24 24', width: 26, height: 26, 'aria-hidden': 'true' });
        dot.append(circle(12, 12, 11, part.swatches[v]));
        b.append(dot);
      } else b.textContent = name;
      b.addEventListener('click', () => set1(look.slice(0, i) + v + look.slice(i + 1)));
      opts.append(b);
    });
    set.append(legend, opts);
    return set;
  });
  const surprise = document.createElement('button');
  surprise.type = 'button';
  surprise.className = 'btn tv-surprise';
  surprise.textContent = 'Surprise me';
  surprise.addEventListener('click', () => set1(randomLook()));
  const mark = () => rows.forEach((row, i) => row.querySelectorAll('button').forEach((b, v) => b.setAttribute('aria-pressed', String(Number(look[i]) === v))));
  function set1(next: string) {
    look = next;
    saveLook(look);
    mark();
    onChange(look);
  }
  mark();
  box.append(...rows, surprise);
  return box;
}
