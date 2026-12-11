// Your traveller: a small drawn character. Saved on this device, and on your account (so friends
// see it) when you're signed in. The drawing itself lives in traveller-art.js.
//
// A look is sixteen characters, one per part, each a base-36 digit, in the order of PARTS below.
// Older looks still work and are read as the nearest new look: eight characters from early
// December 2026 (skin, hair, hair colour, face, extra, hat, jacket, background) and four digits
// from before that (skin, hair, hat, jacket). api/_lib/friends.js accepts all three shapes.
import './traveller.css';
import * as art from './traveller-art.js';

const NS = 'http://www.w3.org/2000/svg';
const KEY = 'gg:avatar';

type Option = { name: string; colour?: string };
type Part = { key: string; label: string; options: Option[]; kind: 'swatch' | 'look' };

const colourNames: Record<string, string[]> = {
  skin: art.SKIN_NAMES,
  hairC: art.HAIRC_NAMES,
  topC: art.PAL_NAMES,
  bg: art.BG_NAMES,
};

/** The parts in look order (the builder shows them in this order too). */
export const PARTS: Part[] = art.PARTS.map(([key, label]) => {
  const values = art.names(key);
  if (key === 'hatC') return { key, label, kind: 'look', options: values.map((_, i) => ({ name: i ? art.PAL_NAMES[i - 1] : "Hat's own" })) };
  const swatch = key in colourNames;
  return { key, label, kind: swatch ? 'swatch' : 'look', options: values.map((v, i) => (swatch ? { name: colourNames[key][i], colour: v } : { name: v })) };
});
const at = (key: string) => PARTS.findIndex((p) => p.key === key);

const toLook = (parts: art.LookParts) => PARTS.map((p) => (parts[p.key] ?? 0).toString(36)).join('');
const toParts = (look: string): art.LookParts => Object.fromEntries(PARTS.map((p, i) => [p.key, parseInt(look[i], 36)]));

/* ---------- Older looks ---------- */
// Eight-character looks: [skin, hair, hair colour, face, extra, hat, jacket, background].
const OLD8_SIZES = [8, 12, 10, 6, 9, 8, 10, 8];
const OLD8_SKIN = [0, 1, 2, 3, 4, 6, 7, 9];
const OLD8_HAIR = [0, 1, 2, 3, 4, 7, 8, 10, 11, 5, 6, 13]; // None Buzz Short Swept Spiky Bob Long Ponytail Bun Curly Afro Braids
const OLD8_HAIRC = [0, 1, 2, 5, 4, 3, 7, 8, 9, 10];
const OLD8_FACE = [[0, 0], [0, 1], [0, 3], [2, 0], [1, 0], [4, 4]]; // [eyes, mouth]: Smile Grin Calm Wink Happy Surprised
const OLD8_HAT = [0, 1, 3, 5, 6, 8, 2, 13];
const OLD8_JACKET = [2, 6, 4, 7, 0, 1, 3, 8, 5, 10];
const OLD8_BG = [0, 7, 3, 5, 4, 1, 2, 8];
function fromOld8(v: string): string {
  const [s, h, hc, f, x, t, j, b] = v.split('').map((d) => parseInt(d, 36));
  const p: art.LookParts = { ...art.DEFAULT, skin: OLD8_SKIN[s], hair: OLD8_HAIR[h], hairC: OLD8_HAIRC[hc], eyes: OLD8_FACE[f][0], mouth: OLD8_FACE[f][1], hat: OLD8_HAT[t], hatC: 0, top: 3, topC: OLD8_JACKET[j], gear: 7, bg: OLD8_BG[b] };
  // Extras: None Glasses Sunglasses Freckles Rosy-cheeks Beard Moustache Earrings Scarf
  const extra: Record<number, art.LookParts> = { 1: { glasses: 1 }, 2: { glasses: 3 }, 3: { mark: 2 }, 4: { mark: 1 }, 5: { beard: 5 }, 6: { beard: 2 }, 7: { ears: 1 }, 8: { gear: 4 } };
  return toLook({ ...p, ...extra[x] });
}
const OLD4 = /^[0-4][0-5][0-4][0-4]$/;
const OLD4_SKIN = [1, 2, 4, 5, 6];
const OLD4_HAIR = [[2, 1], [2, 3], [6, 1], [6, 4], [9, 0], [0, 1]]; // [style, colour] in the eight-character set
const fromOld4 = (v: string) => {
  const [s, h, t, j] = v.split('').map(Number);
  return fromOld8([OLD4_SKIN[s], OLD4_HAIR[h][0], OLD4_HAIR[h][1], 0, 0, t, j, 0].map((n) => n.toString(36)).join(''));
};
const validFor = (v: string, sizes: number[]) => v.length === sizes.length && [...v].every((c, i) => /[0-9a-z]/.test(c) && parseInt(c, 36) < sizes[i]);

const DEFAULT = fromOld8('22100100'); // short dark hair, explorer hat, orange jacket, sky

/** Any saved look (four, eight or sixteen characters) as a current look, or null if it isn't one. */
export function normalLook(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  if (OLD4.test(v)) return fromOld4(v);
  if (validFor(v, OLD8_SIZES)) return fromOld8(v);
  if (validFor(v, PARTS.map((p) => p.options.length))) return v;
  return null;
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
  const rnd = () => {
    h = (Math.imul(h ^ (h >>> 15), 2246822507) + 0x6d2b79f5) >>> 0;
    return h / 4294967296;
  };
  return toLook(art.randomLook(rnd));
}
export const randomLook = () => toLook(art.randomLook());
export const myLook = () => savedLook() ?? DEFAULT;

let drawn = 0;
/** The traveller as an SVG. Decorative: whatever it sits beside carries the name. `zoom` crops to the head (for the builder's buttons). */
export function traveller(look: string, size = 48, zoom = false): SVGSVGElement {
  const l = normalLook(look) ?? DEFAULT;
  const svg = document.createElementNS(NS, 'svg') as SVGSVGElement;
  svg.setAttribute('viewBox', zoom ? '8 2 48 48' : '0 0 64 64');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'traveller');
  svg.dataset.look = l;
  // Each drawing's clip paths need ids no other drawing on the page uses.
  svg.innerHTML = art.travellerMarkup(toParts(l), zoom).replace(/id="tv|url\(#tv/g, (m) => m.replace('tv', `tv${++drawn}-`));
  return svg;
}

const HAT_AT = at('hat');
const with1 = (look: string, i: number, v: number) => look.slice(0, i) + v.toString(36) + look.slice(i + 1);

/**
 * The builder: one tab per part, its choices below, and "Surprise me".
 * Calls onChange with every new look (already saved on this device).
 */
export function travellerBuilder(onChange: (look: string) => void): HTMLElement {
  let look = myLook();
  let open = at('hair'); // start on Hair, the part people most want to change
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
      const pick = () => with1(look, i, v);
      if (part.kind === 'swatch') {
        const dot = document.createElementNS(NS, 'svg');
        dot.setAttribute('viewBox', '0 0 24 24');
        dot.setAttribute('width', '28');
        dot.setAttribute('height', '28');
        dot.setAttribute('aria-hidden', 'true');
        const c = document.createElementNS(NS, 'circle');
        for (const [k, val] of Object.entries({ cx: 12, cy: 12, r: 11, fill: opt.colour! })) c.setAttribute(k, String(val));
        dot.append(c);
        b.append(dot);
      } else {
        // Hair choices are shown without a hat, so you can see them; hat colours are shown on a cap if there's no hat.
        const preview = () => (part.key === 'hair' ? with1(pick(), HAT_AT, 0) : part.key === 'hatC' && look[HAT_AT] === '0' ? with1(pick(), HAT_AT, 3) : pick());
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
