// Every shape, symbol and colour Flag Forge can build, drawn in a 4:3 box (400 by 300).
// The geometry was checked against the real flags by the question master. Slot order matters:
// flags.json lists each flag's colours in the order of its layout's slots.

export type Colour = 'red' | 'white' | 'blue' | 'lightblue' | 'green' | 'yellow' | 'black' | 'orange' | 'maroon';
export type Symbol = 'none' | 'star' | 'stars' | 'crescent' | 'sun' | 'disc' | 'cross' | 'bird' | 'tree' | 'writing' | 'wheel' | 'emblem';
export interface Spec {
  layout: Layout;
  colors: (Colour | null)[];
  symbol: Symbol;
  symbolColor?: Colour | null;
}

export const HEX: Record<Colour, string> = {
  red: '#d52b1e',
  white: '#ffffff',
  blue: '#0b3d91',
  lightblue: '#75aadb',
  green: '#138a36',
  yellow: '#fcd116',
  black: '#141414',
  orange: '#ff8200',
  maroon: '#8a1538',
};
export const COLOUR_NAME: Record<Colour, string> = { red: 'Red', white: 'White', blue: 'Dark blue', lightblue: 'Light blue', green: 'Green', yellow: 'Yellow', black: 'Black', orange: 'Orange', maroon: 'Maroon' };
export const COLOURS = Object.keys(HEX) as Colour[];

export const SYMBOLS: { id: Symbol; label: string; coloured: boolean }[] = [
  { id: 'none', label: 'None', coloured: false },
  { id: 'star', label: 'Star', coloured: true },
  { id: 'stars', label: 'Several stars', coloured: true },
  { id: 'crescent', label: 'Crescent & star', coloured: true },
  { id: 'sun', label: 'Sun', coloured: true },
  { id: 'disc', label: 'Disc', coloured: true },
  { id: 'cross', label: 'Cross', coloured: true },
  { id: 'bird', label: 'Bird', coloured: true },
  { id: 'tree', label: 'Tree or leaf', coloured: true },
  { id: 'writing', label: 'Writing', coloured: true },
  { id: 'wheel', label: 'Wheel', coloured: true },
  { id: 'emblem', label: 'Coat of arms', coloured: false },
];

/** Which colour slot paints a shape, a fixed colour, or nothing (bare paper). */
type Slot = number | string | null;
type Shape = [Slot, 'path' | 'line', string, number?];
type Anchor = [number, number, number];
interface LayoutDef {
  label: string;
  group: string;
  slots: string[];
  shapes: Shape[];
  fixed?: Shape[];
  anchor?: number[];
}

const R = (s: Slot, x: number, y: number, w: number, h: number): Shape => [s, 'path', `M${x} ${y}h${w}v${h}h${-w}Z`];
const P = (s: Slot, d: string): Shape => [s, 'path', d];
const L = (s: Slot, d: string, w: number): Shape => [s, 'line', d, w]; // stroked path, stroke colour = slot
const stripes = (slots: number[], x = 0, w = 400, H = 300): Shape[] => slots.map((s, i) => R(s, x, +(i * H / slots.length).toFixed(2), w, +(H / slots.length + 0.5).toFixed(2)));
const FIELD = R(0, 0, 0, 400, 300);
const UJ: Shape[] = [
  ['#0b3d91', 'path', 'M0 0h200v150h-200Z'],
  ['#ffffff', 'line', 'M0 0L200 150M200 0L0 150', 30],
  ['#d52b1e', 'line', 'M0 0L200 150M200 0L0 150', 12],
  ['#ffffff', 'line', 'M100 0V150M0 75H200', 50],
  ['#d52b1e', 'line', 'M100 0V150M0 75H200', 30],
];
const wave = (y: number) => `M0 ${y}q25 -20 50 0t50 0t50 0t50 0t50 0t50 0t50 0t50 0`;
const CENTRE: Anchor = [200, 150, 1];

const DEFS = {
  // ----- existing (rescaled to 4:3) -----
  plain: { label: 'Plain', group: 'existing', slots: ['Field'], shapes: [FIELD] },
  h2: { label: '2 horizontal', group: 'existing', slots: ['Top', 'Bottom'], shapes: stripes([0, 1]) },
  h3: { label: '3 horizontal', group: 'existing', slots: ['Top', 'Middle', 'Bottom'], shapes: stripes([0, 1, 2]) },
  v2: { label: '2 vertical', group: 'existing', slots: ['Left', 'Right'], shapes: [R(0, 0, 0, 200.5, 300), R(1, 200, 0, 200, 300)] },
  v3: { label: '3 vertical', group: 'existing', slots: ['Left', 'Middle', 'Right'], shapes: [R(0, 0, 0, 134, 300), R(1, 133.33, 0, 134, 300), R(2, 266.67, 0, 133.33, 300)] },
  nordic: { label: 'Nordic cross', group: 'existing', slots: ['Field', 'Cross'], shapes: [FIELD, R(1, 112, 0, 46, 300), R(1, 0, 127, 400, 46)] },

  // ----- shared new blocks -----
  h121: { label: 'Wide middle', group: 'Stripes', slots: ['Top', 'Middle', 'Bottom'], shapes: [R(0, 0, 0, 400, 75), R(1, 0, 75, 400, 150), R(2, 0, 225, 400, 75)] },
  v121: { label: 'Wide centre', group: 'Stripes', slots: ['Left', 'Centre', 'Right'], shapes: [R(0, 0, 0, 100, 300), R(1, 100, 0, 200, 300), R(2, 300, 0, 100, 300)] },
  bands5: { label: 'Edged middle', group: 'Stripes', slots: ['Top', 'Thin lines', 'Middle', 'Bottom'], shapes: [R(0, 0, 0, 400, 90), R(1, 0, 90, 400, 20), R(2, 0, 110, 400, 80), R(1, 0, 190, 400, 20), R(3, 0, 210, 400, 90)] },
  stripe: { label: 'One thin stripe', group: 'Stripes', slots: ['Field', 'Stripe'], anchor: [100, 232, 0.6], shapes: [FIELD, R(1, 0, 125, 400, 50)] },
  sideBar: { label: 'Narrow side bar', group: 'Stripes', slots: ['Side bar', 'Field'], anchor: [250, 150, 1], shapes: [R(1, 0, 0, 400, 300), R(0, 0, 0, 100, 300)] },
  barH2: { label: 'Side bar + 2', group: 'Stripes', slots: ['Side bar', 'Top', 'Bottom'], anchor: [67, 150, 0.7], shapes: [R(0, 0, 0, 134, 300), R(1, 133, 0, 267, 150), R(2, 133, 150, 267, 150)] },
  barH3: { label: 'Side bar + 3', group: 'Stripes', slots: ['Side bar', 'Top', 'Middle', 'Bottom'], anchor: [55, 55, 0.6], shapes: [R(0, 0, 0, 110, 300), R(1, 109, 0, 291, 100.5), R(2, 109, 100, 291, 100.5), R(3, 109, 200, 291, 100)] },
  canton: { label: 'Corner box', group: 'Corners', slots: ['Field', 'Box'], anchor: [100, 75, 0.7], shapes: [FIELD, R(1, 0, 0, 200, 150)] },
  cantonStripes: { label: 'Stripes + box', group: 'Corners', slots: ['Stripe 1', 'Stripe 2', 'Box'], anchor: [90, 83, 0.75], shapes: [...stripes([0, 1, 0, 1, 0, 1, 0, 1, 0]), R(2, 0, 0, 180, 166.67)] },
  unionCanton: { label: 'Union Jack corner', group: 'Corners', slots: ['Field'], anchor: [295, 150, 1], shapes: [FIELD], fixed: UJ },
  quarters: { label: 'Four quarters', group: 'Corners', slots: ['Top left', 'Top right', 'Bottom left', 'Bottom right'], anchor: [100, 75, 0.8], shapes: [R(0, 0, 0, 200.5, 150.5), R(1, 200, 0, 200, 150.5), R(2, 0, 150, 200.5, 150), R(3, 200, 150, 200, 150)] },
  frame: { label: 'Border', group: 'Corners', slots: ['Border', 'Centre'], shapes: [FIELD, R(1, 50, 50, 300, 200)] },
  cross: { label: 'Centre cross', group: 'Crosses', slots: ['Top left + bottom right', 'Top right + bottom left', 'Cross'], shapes: [R(0, 0, 0, 200, 150), R(0, 200, 150, 200, 150), R(1, 200, 0, 200, 150), R(1, 0, 150, 200, 150), R(2, 170, 0, 60, 300), R(2, 0, 120, 400, 60)] },
  nordic2: { label: 'Outlined Nordic cross', group: 'Crosses', slots: ['Field', 'Outline', 'Cross'], shapes: [FIELD, R(1, 104, 0, 72, 300), R(1, 0, 114, 400, 72), R(2, 122, 0, 36, 300), R(2, 0, 132, 400, 36)] },
  saltire: { label: 'Diagonal cross', group: 'Crosses', slots: ['Top + bottom', 'Sides', 'Cross'], shapes: [P(0, 'M0 0H400L200 150Z'), P(0, 'M0 300H400L200 150Z'), P(1, 'M0 0L200 150L0 300Z'), P(1, 'M400 0L200 150L400 300Z'), P(2, 'M0 0H40L400 270V300H360L0 30Z'), P(2, 'M400 0V30L40 300H0V270L360 0Z')] },
  tri2: { label: 'Triangle + 2', group: 'Triangles', slots: ['Triangle', 'Top', 'Bottom'], anchor: [68, 150, 0.7], shapes: [R(1, 0, 0, 400, 150.5), R(2, 0, 150, 400, 150), P(0, 'M0 0L200 150L0 300Z')] },
  tri3: { label: 'Triangle + 3', group: 'Triangles', slots: ['Triangle', 'Top', 'Middle', 'Bottom'], anchor: [65, 150, 0.65], shapes: [R(1, 0, 0, 400, 100.5), R(2, 0, 100, 400, 100.5), R(3, 0, 200, 400, 100), P(0, 'M0 0L190 150L0 300Z')] },
  arrow: { label: 'Double triangle', group: 'Triangles', slots: ['Field', 'Outer triangle', 'Inner triangle'], anchor: [60, 150, 0.65], shapes: [FIELD, P(1, 'M0 0L300 150L0 300Z'), P(2, 'M0 0L170 150L0 300Z')] },
  serrated: { label: 'Zigzag edge', group: 'Triangles', slots: ['Left', 'Right'], shapes: [R(1, 0, 0, 400, 300), P(0, 'M0 0H110L170 30L110 60L170 90L110 120L170 150L110 180L170 210L110 240L170 270L110 300H0Z')] },
  diagUp: { label: 'Rising band', group: 'Diagonals', slots: ['Top left', 'Band edges', 'Band', 'Bottom right'], anchor: [75, 70, 0.7], shapes: [P(0, 'M0 0H400L0 300Z'), P(3, 'M400 0V300H0Z'), P(1, 'M0 300V195L260 0H400V105L140 300Z'), P(2, 'M0 300V230L306.7 0H400V70L93.3 300Z')] },
  diagDown: { label: 'Falling band', group: 'Diagonals', slots: ['Bottom left', 'Band edges', 'Band', 'Top right'], anchor: [320, 70, 0.7], shapes: [P(0, 'M0 0V300H400Z'), P(3, 'M0 0H400V300Z'), P(1, 'M400 300V195L140 0H0V105L260 300Z'), P(2, 'M400 300V230L93.3 0H0V70L306.7 300Z')] },
  splitUp: { label: 'Split rising', group: 'Diagonals', slots: ['Top left', 'Bottom right'], shapes: [P(0, 'M0 0H400L0 300Z'), P(1, 'M400 0V300H0Z')] },
  splitDown: { label: 'Split falling', group: 'Diagonals', slots: ['Top right', 'Bottom left'], shapes: [P(0, 'M0 0H400V300Z'), P(1, 'M0 0V300H400Z')] },

  // ----- one-off shapes -----
  union: { label: 'Union Jack', group: 'One-off', slots: ['Field', 'White parts', 'Crosses'], shapes: [FIELD, L(1, 'M0 0L400 300M400 0L0 300', 60), L(2, 'M0 0L400 300M400 0L0 300', 24), L(1, 'M200 0V300M0 150H400', 100), L(2, 'M200 0V300M0 150H400', 60)] },
  diamond: { label: 'Diamond', group: 'One-off', slots: ['Field', 'Diamond'], shapes: [FIELD, P(1, 'M200 25L375 150L200 275L25 150Z')] },
  h4: { label: '4 horizontal', group: 'One-off', slots: ['1st', '2nd', '3rd', '4th'], shapes: stripes([0, 1, 2, 3]) },
  h4bar: { label: '4 stripes + post', group: 'One-off', slots: ['1st', '2nd', '3rd', '4th', 'Upright bar'], anchor: [55, 40, 0.5], shapes: [...stripes([0, 1, 2, 3]), R(4, 170, 0, 60, 300)] },
  h6: { label: '6 repeating', group: 'One-off', slots: ['1st + 4th', '2nd + 5th', '3rd + 6th'], shapes: stripes([0, 1, 2, 0, 1, 2]) },
  tri4: { label: 'Triangle + 4', group: 'One-off', slots: ['Triangle', '1st', '2nd', '3rd', '4th'], anchor: [68, 150, 0.65], shapes: [...stripes([1, 2, 3, 4]), P(0, 'M0 0L200 150L0 300Z')] },
  tri5: { label: 'Triangle + 5', group: 'One-off', slots: ['Triangle', 'Stripe 1', 'Stripe 2'], anchor: [75, 150, 0.7], shapes: [...stripes([1, 2, 1, 2, 1]), P(0, 'M0 0L220 150L0 300Z')] },
  tri7: { label: 'Triangle + 7', group: 'One-off', slots: ['Triangle', '1st + 7th', '2nd + 6th', '3rd + 5th', 'Centre'], anchor: [65, 150, 0.65], shapes: [...stripes([1, 2, 3, 4, 3, 2, 1]), P(0, 'M0 0L190 150L0 300Z')] },
  longtri: { label: 'Long triangle', group: 'One-off', slots: ['Triangle', 'Top', 'Bottom'], anchor: [105, 150, 0.9], shapes: [P(1, 'M0 0H400V150Z'), P(2, 'M0 300H400V150Z'), P(0, 'M0 0L400 150L0 300Z')] },
  triplecross: { label: 'Triple cross', group: 'One-off', slots: ['Field', '1st line', '2nd line', '3rd line'], shapes: [FIELD, R(1, 170, 0, 20, 300), R(2, 190, 0, 20, 300), R(3, 210, 0, 20, 300), R(1, 0, 120, 400, 20), R(2, 0, 140, 400, 20), R(3, 0, 160, 400, 20)] },
  lowbars: { label: 'Corner stripes', group: 'One-off', slots: ['Field', '1st bar', '2nd bar', '3rd bar'], anchor: [320, 55, 0.7], shapes: [FIELD, R(1, 240, 105, 54, 195), R(2, 293, 105, 54, 195), R(3, 346, 105, 54, 195)] },
  twobands: { label: 'Two falling bands', group: 'One-off', slots: ['Field', 'Upper band', 'Lower band'], shapes: [FIELD, P(1, 'M0 40L400 165V217L0 92Z'), P(2, 'M0 90L400 215V265L0 140Z')] },
  rays: { label: 'Two rising rays', group: 'One-off', slots: ['Field', 'Upper ray', 'Lower ray'], anchor: [100, 90, 0.9], shapes: [FIELD, P(1, 'M0 300L400 0V60Z'), P(2, 'M0 300L400 60V120Z')] },
  fan: { label: 'Fan', group: 'One-off', slots: ['1st', '2nd', '3rd', '4th', '5th'], shapes: [P(0, 'M0 300V0H133Z'), P(1, 'M0 300L133 0H267Z'), P(2, 'M0 300L267 0H400V100Z'), P(3, 'M0 300L400 100V200Z'), P(4, 'M0 300L400 200V300Z')] },
  pall: { label: 'Sideways Y', group: 'One-off', slots: ['Top', 'Bottom', 'Y shape', 'Y outline', 'Triangle'], shapes: [R(0, 0, 0, 400, 150.5), R(1, 0, 150, 400, 150), L(3, 'M-20 -15L180 150L-20 315M180 150H420', 110), L(2, 'M-20 -15L180 150L-20 315M180 150H420', 66), P(4, 'M0 62L108 150L0 238Z')] },
  yfork: { label: 'Black-edged Y', group: 'One-off', slots: ['Top', 'Bottom', 'Wedge', 'Y line'], anchor: [60, 150, 0.6], shapes: [R(0, 0, 0, 400, 150.5), R(1, 0, 150, 400, 150), P(2, 'M0 0L185 125H400V175H185L0 300Z'), L(3, 'M-10 22L170 150L-10 278M170 150H400', 16)] },
  vee: { label: 'Big V', group: 'One-off', slots: ['Sides', 'V top', 'V middle', 'V bottom'], anchor: [200, 95, 1], shapes: [FIELD, P(1, 'M0 0H400L320 120H80Z'), P(2, 'M80 120H320L280 180H120Z'), P(3, 'M120 180H280L200 300Z')] },
  peak: { label: 'Centre peak', group: 'One-off', slots: ['Field', 'Outline', 'Tall triangle', 'Low triangle'], shapes: [FIELD, P(1, 'M200 35L325 265H75Z'), P(2, 'M200 75L305 265H95Z'), P(3, 'M200 150L325 265H75Z')] },
  framedSaltire: { label: 'Bordered diagonal cross', group: 'One-off', slots: ['Border', 'Top + bottom', 'Sides'], shapes: [FIELD, P(1, 'M50 50H350L200 150Z'), P(1, 'M50 250H350L200 150Z'), P(2, 'M50 50L200 150L50 250Z'), P(2, 'M350 50L200 150L350 250Z')] },
  waves: { label: 'Waves', group: 'One-off', slots: ['Sky', 'Wave lines', 'Sea'], anchor: [200, 90, 1], shapes: [R(0, 0, 0, 400, 300), P(2, `${wave(175)}V300H0Z`), L(1, wave(190), 18), L(1, wave(232), 18), L(1, wave(274), 18)] },
  pennants: { label: 'Two pennants', group: 'One-off', slots: ['Flag', 'Border'], anchor: [165, 215, 0.55], shapes: [[null, 'path', 'M0 0h400v300h-400Z'], P(0, 'M90 10L320 160H200L320 290H90Z'), L(1, 'M90 10L320 160H200L320 290H90Z', 12)] },
  panels: { label: 'Framed panels', group: 'One-off', slots: ['Border', '1st stripe', '2nd stripe', 'Panel'], anchor: [270, 150, 1], shapes: [FIELD, R(1, 22, 22, 58, 256), R(2, 80, 22, 58, 256), R(3, 160, 22, 218, 256)] },
} satisfies Record<string, LayoutDef>;
export type Layout = keyof typeof DEFS;
export const LAYOUTS: (LayoutDef & { id: Layout })[] = (Object.keys(DEFS) as Layout[]).map((id) => ({ id, ...(DEFS[id] as LayoutDef) }));
export const layoutOf = (id: Layout) => LAYOUTS.find((l) => l.id === id)!;
export const symbolOf = (id: Symbol) => SYMBOLS.find((s) => s.id === id)!;
export const isLayout = (id: unknown): id is Layout => typeof id === 'string' && Object.hasOwn(DEFS, id);

// ----- symbols: drawn around (0,0) in the builder's current units, then translate(anchor) scale(s * 4/3) -----
const star = (cx: number, cy: number, R: number) => {
  const p: string[] = [];
  for (let i = 0; i < 10; i++) { const r = i % 2 ? R * 0.4 : R; const a = -Math.PI / 2 + i * Math.PI / 5; p.push(`${(cx + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)}`); }
  return `M${p.join('L')}Z`;
};
const PLUS = 'M-14 -42H14V-14H42V14H14V42H-14V14H-42V-14H-14Z';
const BIRD = 'M0 -34C6 -34 10 -29 9 -23L17 -20L9 -17C14 -22 30 -34 50 -36L44 -24L52 -24L42 -12L48 -10L34 0L38 3C28 10 18 12 10 10L18 36L6 28L0 40L-6 28L-18 36L-10 10C-18 12 -28 10 -38 3L-34 0L-48 -10L-42 -12L-52 -24L-44 -24L-50 -36C-30 -34 -14 -22 -9 -15C-12 -28 -8 -34 0 -34Z';
const TREE = 'M0 -48L18 -28H8L32 -10H17L46 12H22L40 26H7V46H-7V26H-40L-22 12H-46L-17 -10H-32L-8 -28H-18Z';
const WRITING = 'M-62 -6q8 -20 16 0t16 -4v10h-32ZM-24 -22h8v28h-8ZM-8 -4q10 -18 20 0v10h-20ZM20 -22h8v28h-8ZM36 -6q12 -18 26 0v12h-26ZM-62 14H62V22H-62ZM-50 -24h6v8h-6ZM44 -24h6v8h-6Z';
const STARS = [[0, -32], [-36, -6], [36, -6], [-22, 32], [22, 32]];

function symbolSvg(name: Symbol, colour: string): string {
  const f = colour;
  switch (name) {
    case 'star': return `<path d="${star(0, 0, 42)}" fill="${f}"/>`;
    case 'stars': return STARS.map(([x, y]) => `<path d="${star(x, y, 17)}" fill="${f}"/>`).join('');
    case 'crescent': return `<path d="M25.1 -27.2A46 46 0 1 0 25.1 27.2A37 37 0 1 1 25.1 -27.2Z" fill="${f}"/><path d="${star(44, 0, 20)}" transform="rotate(-18 44 0)" fill="${f}"/>`;
    case 'sun': {
      let o = `<circle r="24" fill="${f}"/>`;
      for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8; const r2 = i % 2 ? 38 : 44; o += `<path fill="${f}" d="M${[[26, a - 0.12], [r2, a], [26, a + 0.12]].map(([r, t]) => `${(r * Math.cos(t)).toFixed(1)} ${(r * Math.sin(t)).toFixed(1)}`).join('L')}Z"/>`; }
      return o;
    }
    case 'disc': return `<circle r="58" fill="${f}"/>`;
    case 'cross': return `<path d="${PLUS}" fill="${f}"/>`;
    case 'bird': return `<path d="${BIRD}" fill="${f}"/>`;
    case 'tree': return `<path d="${TREE}" fill="${f}"/>`;
    case 'writing': return `<path d="${WRITING}" fill="${f}"/>`;
    case 'wheel': {
      let o = `<g stroke="${f}" fill="none"><circle r="26" stroke-width="5"/>`;
      for (let i = 0; i < 12; i++) { const a = i * Math.PI / 12; o += `<path stroke-width="2.5" d="M${(-25 * Math.cos(a)).toFixed(1)} ${(-25 * Math.sin(a)).toFixed(1)}L${(25 * Math.cos(a)).toFixed(1)} ${(25 * Math.sin(a)).toFixed(1)}"/>`; }
      return o + `</g><circle r="6" fill="${f}"/>`;
    }
    case 'emblem': return '<g transform="translate(-26 -32)"><path d="M26 0 52 8v22c0 18-12 30-26 34C12 60 0 48 0 30V8Z" fill="#c99a2e" stroke="#6e5212" stroke-width="2.5"/><path d="M26 12 40 17v13c0 10-6 17-14 20-8-3-14-10-14-20V17Z" fill="#2f6b3a"/></g>';
    default: return '';
  }
}

const EMPTY = '#e9e4d8';
const UNPICKED = '#9a9384';

/** Where the symbol goes: [x, y, scale, disc colour behind it]. Depends only on the player's own picks. */
function place({ layout, colors, symbol, symbolColor: s }: Spec, anchor: Anchor): [number, number, number, (Colour | null)?] {
  const [a, b, c] = colors;
  if (layout === 'h2' && s && (s === a || s === b) && a !== b) return s === b ? [100, 75, 0.7] : [100, 225, 0.7];
  if (layout === 'h3' && s && s === b) return [200, 50, 0.6];
  if (layout === 'h3' && symbol === 'stars') return [200, 150, 0.75];
  if (layout === 'bands5' && s === 'white' && c === 'white') return [80, 45, 0.55];
  if (layout === 'plain' && s && s === a) return [anchor[0], anchor[1], anchor[2], 'white'];
  if (layout === 'bands5' && s && s === c) return [200, 150, 0.7, 'white'];
  if (layout === 'saltire' && s) return [200, 150, 0.9, c];
  if (layout === 'framedSaltire' && s) return [200, 150, 0.7, a];
  if (layout === 'h6' && s) return [200, 150, 0.8, 'white'];
  return anchor;
}

function markup(spec: Spec): string {
  const lay = layoutOf(spec.layout);
  const slot = (i: number) => (spec.colors[i] ? HEX[spec.colors[i]!] : EMPTY);
  const col = (s: Slot) => (s === null ? EMPTY : typeof s === 'string' ? s : slot(s));
  let o = '';
  for (const [s, kind, d, w] of [...lay.shapes, ...(lay.fixed ?? [])]) o += kind === 'line' ? `<path d="${d}" fill="none" stroke="${col(s)}" stroke-width="${w}"/>` : `<path d="${d}" fill="${col(s)}"/>`;
  // Empty slots get a faint dashed outline so it's clear something is missing.
  if (spec.colors.some((c) => !c)) o += '<path d="M1 1h398v298h-398Z" fill="none" stroke="#b9b2a2" stroke-dasharray="8 7" stroke-width="2.5"/>';
  const at = (x: number, y: number, k: number, inner: string) => `<g transform="translate(${x} ${y}) scale(${((k * 4) / 3).toFixed(3)})">${inner}</g>`;
  const c = spec.symbolColor ? HEX[spec.symbolColor] : UNPICKED;
  if (spec.layout === 'quarters' && spec.symbol === 'stars') o += at(100, 75, 0.8, symbolSvg('star', c)) + at(300, 225, 0.8, symbolSvg('star', spec.colors[1] ? HEX[spec.colors[1]] : UNPICKED));
  else if (spec.layout === 'cross' && spec.symbol === 'cross') for (const [px, py] of [[85, 60], [315, 60], [85, 240], [315, 240]]) o += at(px, py, 0.55, symbolSvg('cross', c));
  else if (spec.symbol !== 'none') {
    const [px, py, pk, disc] = place(spec, (lay.anchor as Anchor | undefined) ?? CENTRE);
    if (disc) o += at(px, py, pk, `<circle r="${spec.layout === 'plain' ? 70 : 52}" fill="${HEX[disc]}"/>`);
    o += at(px, py, pk, symbolSvg(spec.symbol, c));
  }
  return o;
}

/** Draw a flag into an SVG whose viewBox is 0 0 400 300. Everything in it comes from the tables above. */
export function drawFlag(svg: SVGSVGElement, spec: Spec) {
  svg.innerHTML = markup(spec);
}

/* ---------- The short tray of choices for one flag ---------- */
function seeded(seed: string) {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return <T>(list: T[]): T[] => {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
      h = (Math.imul(h, 1664525) + 1013904223) >>> 0;
      const j = Math.floor((h / 4294967296) * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };
}

export const LAYOUT_CHOICES = 8;
export const SYMBOL_CHOICES = 6;

/**
 * Eight layouts to choose from: the right one, the two plain three-stripe layouts, a few that
 * look like the right one, and others. Same choices for everyone on the same day.
 */
export function layoutTray(answer: Layout, seed: string): (LayoutDef & { id: Layout })[] {
  const shuffle = seeded(`layouts:${seed}`);
  const picked = new Set<Layout>([answer, 'h3', 'v3']);
  const group = layoutOf(answer).group;
  for (const l of shuffle(LAYOUTS.filter((l) => l.group === group && !picked.has(l.id))).slice(0, 3)) picked.add(l.id);
  for (const l of shuffle(LAYOUTS.filter((l) => !picked.has(l.id)))) {
    if (picked.size >= LAYOUT_CHOICES) break;
    picked.add(l.id);
  }
  return LAYOUTS.filter((l) => picked.has(l.id));
}

/**
 * Symbols that look alike once drawn small. A many-pointed star (Nauru, the Marshall Islands) looks like
 * a sun, and a sun's disc like a plain disc, so a tray never offers one of these next to the right answer.
 */
export const LOOKALIKES: Partial<Record<Symbol, Symbol[]>> = { star: ['sun'], sun: ['star', 'disc'], disc: ['sun'] };

/** Six symbols: none, coat of arms, the right one, and others that don't look like it. */
export function symbolTray(answer: Symbol, seed: string) {
  const shuffle = seeded(`symbols:${seed}`);
  const picked = new Set<Symbol>(['none', 'emblem', answer]);
  const tooClose = new Set(LOOKALIKES[answer] ?? []);
  for (const s of shuffle(SYMBOLS.filter((s) => !picked.has(s.id) && !tooClose.has(s.id)))) {
    if (picked.size >= SYMBOL_CHOICES) break;
    picked.add(s.id);
  }
  return SYMBOLS.filter((s) => picked.has(s.id));
}

/* ---------- Scoring ---------- */
export interface Check {
  label: string;
  ok: boolean;
  detail: string;
}
const STRIPES: Layout[] = ['h2', 'h3', 'v2', 'v3', 'h121', 'v121'];

/** One check per part of the flag. Each part is judged on its own: a white symbol is the right colour even if the symbol isn't. */
export function evaluate(target: Spec, guess: Spec): Check[] {
  const checks: Check[] = [];
  const tl = layoutOf(target.layout);
  checks.push({ label: 'Layout', ok: guess.layout === target.layout, detail: tl.label });
  // Stripes in the right order still count when only the direction is wrong (three across for three
  // down, say): the layout check already takes the point for that.
  const striped = (l: Layout) => STRIPES.includes(l);
  const sameSlots =
    guess.layout === target.layout || (striped(guess.layout) && striped(target.layout) && layoutOf(guess.layout).slots.length === tl.slots.length);
  tl.slots.forEach((slot, i) => {
    const want = target.colors[i] as Colour;
    checks.push({ label: `${slot} colour`, ok: sameSlots && guess.colors[i] === want, detail: COLOUR_NAME[want] });
  });
  checks.push({ label: 'Symbol', ok: guess.symbol === target.symbol, detail: symbolOf(target.symbol).label });
  if (symbolOf(target.symbol).coloured && target.symbolColor) {
    checks.push({
      label: 'Symbol colour',
      ok: symbolOf(guess.symbol).coloured && guess.symbolColor === target.symbolColor,
      detail: COLOUR_NAME[target.symbolColor],
    });
  }
  return checks;
}
