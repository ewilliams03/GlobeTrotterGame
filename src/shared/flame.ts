// Trotle's streak mark: a little globe that's on fire. At each streak milestone the fire grows and
// burns hotter: its heart turns from yellow towards white. With no streak, the globe is cool and
// unlit. Up to 14 days it's a simple, clean flame rising behind the globe (smallFlame below); at 30
// and 100 days it becomes the big fire that wraps around the globe from underneath. Both are drawn
// so the globe is the same size and in the same place, so nothing jumps when the flame changes.
import './flame.css';
import { flameLevel } from './milestones';
export { flameLevel, nextMilestone, MILESTONES } from './milestones';

// Everything is drawn around the globe's centre (0,0); the globe's radius is 32.

/* The fire behind the globe, three layers from deep red to the hot heart. */
const BACK_OUTER =
  'M-27 20C-43 11-47-9-39-23C-36-29-37-35-42-42C-31-39-27-33-27-27C-29-42-24-53-13-63C-15-54-11-48-7-46C-12-62-1-74 9-87C7-72 16-65 21-55C23-50 23-46 22-42C27-47 30-54 28-64C39-54 41-43 37-31C41-33 44-37 45-43C51-25 46-3 38 8C34 14 31 17 27 20C10 33-10 33-27 20Z';
const BACK_MID =
  'M-26 17C-39 7-40-9-33-19C-31-23-31-28-33-33C-25-29-22-24-22-19C-23-32-17-41-9-49C-10-42-7-37-3-35C-7-49 1-59 8-69C7-56 15-51 18-42C19-38 19-35 18-31C23-36 26-41 25-48C33-39 35-30 32-21C35-23 37-26 38-30C42-15 38 0 26 17C10 29-10 29-26 17Z';
const BACK_CORE =
  'M-23 12C-31 1-30-11-23-19C-23-14-20-11-17-11C-19-23-12-31-4-37C-5-28-2-24 1-23C0-35 6-43 12-50C11-39 18-33 19-24C20-19 19-15 17-12C21-14 24-17 25-21C31-10 30 2 23 12C9 24-9 24-23 12Z';

/* The fire in front: one cradle of flame under the globe that climbs both its sides and licks
   up over its lower half. */
const CRADLE =
  'M-2 36C-16 37-34 22-36 2C-37-8-34-17-28-24C-30-15-27-10-23-9C-24-15-22-19-19-22C-21-9-13-4-14 4C-11 2-10-1-10-4C-3 5-4 13-1 18C-1 14 0 11 1 8C2 11 2 14 1 18C5 11 1 3 8-7C8-3 10-1 13 1C10-8 18-15 15-28C19-24 21-19 21-13C24-15 27-20 25-30C33-21 36-12 36-1C36 21 17 38-2 36Z';
const CRADLE_CORE =
  'M2 33C-16 34-30 19-31 4C-31-2-29-7-27-10C-27-3-23 1-20 1C-20-3-19-6-17-8C-17 2-10 7-11 14C-9 13-8 11-7 9C-4 15-3 20-1 24C0 19 1 15 3 12C4 16 5 20 6 23C8 17 8 11 6 5C7 8 9 10 11 11C10 4 17-2 16-13C18-11 19-8 19-3C22-4 26-7 26-15C29-11 31-6 31 0C31 17 19 32 2 33Z';

const LAND =
  'M-24-14C-19-23-8-26-3-21C1-17-5-14-3-9C-1-4-8-1-12-5C-16-9-20-5-24-7C-27-9-26-11-24-14ZM-10 1C-4-1 3 3 3 8C3 12-1 13-2 18C-3 23-7 25-9 20C-10 15-14 13-14 9C-14 5-13 2-10 1ZM9-19C14-23 23-18 25-13C26-9 21-10 19-7C17-3 22 0 19 3C15 6 13 1 14-3C15-7 8-8 8-12C8-15 7-17 9-19ZM17 12C21 10 27 11 26 14C24 19 19 23 15 21C13 18 14 14 17 12Z';

/** Per level: size of the fire behind, size of the fire in front, sparks (only 30 and 100 days use this fire). */
const STAGE = [
  { back: 0, front: 0, sparks: 0 },
  { back: 0.64, front: 0.5, sparks: 0 },
  { back: 0.72, front: 0.6, sparks: 0 },
  { back: 0.81, front: 0.69, sparks: 1 },
  { back: 0.9, front: 0.77, sparks: 2 },
  { back: 0.99, front: 0.84, sparks: 3 },
  { back: 1.1, front: 0.9, sparks: 5 },
];
const SPARKS: [number, number, number][] = [
  [-34, -55, 2.4],
  [37, -61, 2],
  [-22, -74, 1.6],
  [27, -80, 1.4],
  [-45, -30, 1.3],
];

/** Grow a layer from a point, so a bigger fire stays rooted where it was. */
const grow = (k: number, x: number, y: number, inner: string) => `<g transform="translate(${x} ${y}) scale(${k}) translate(${-x} ${-y})">${inner}</g>`;

/** Blend two #rrggbb colours: t = 0 gives a, 1 gives b. */
function mix(a: string, b: string, t: number): string {
  const c = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  return '#' + [0, 1, 2].map((i) => Math.round(c(a, i) + (c(b, i) - c(a, i)) * t).toString(16).padStart(2, '0')).join('');
}

let instances = 0;

/**
 * The mark as an SVG, `height` pixels tall. Decorative: the text beside it says the number.
 * The box stays the same size at every level, so nothing shifts as the fire grows.
 */
export function streakFlame(days: number, height = 28): SVGSVGElement {
  const level = flameLevel(days);
  const s = STAGE[level];
  const heat = level ? (level - 1) / 5 : 0; // 0 on day 1, 1 at 100 days
  const id = `sf${++instances}`;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg') as SVGSVGElement;
  // Both boxes are 80:104 and put a globe a fifth of the box wide at the same spot.
  svg.setAttribute('viewBox', level < 5 ? '-40 -72 80 104' : '-64 -128 128 166');
  svg.setAttribute('width', String(Math.round((height * 80) / 104)));
  svg.setAttribute('height', String(height));
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', level < 5 ? 'streak-flame sf-small' : 'streak-flame');
  svg.dataset.level = String(level);
  if (level < 5) {
    svg.innerHTML = smallFlame(level, id);
    return svg;
  }

  const u = (name: string) => `url(#${id}${name})`;
  const stop = (at: number, colour: string, opacity = 1) => `<stop offset="${at}" stop-color="${colour}" stop-opacity="${opacity}"/>`;
  const up = (name: string, y1: number, y2: number, stops: string) => `<linearGradient id="${id}${name}" gradientUnits="userSpaceOnUse" x1="0" y1="${y1}" x2="0" y2="${y2}">${stops}</linearGradient>`;
  const round = (name: string, cx: number, cy: number, r: number, stops: string) => `<radialGradient id="${id}${name}" gradientUnits="userSpaceOnUse" cx="${cx}" cy="${cy}" r="${r}">${stops}</radialGradient>`;
  const fill = (d: string, name: string, cls = '') => `<path${cls ? ` class="${cls}"` : ''} d="${d}" fill="${u(name)}"/>`;

  // The hotter the fire, the more of each layer turns yellow and white.
  const white = '#fffdf2';
  const defs =
    round('sea', -10, -12, 48, stop(0, level ? '#4fa3d9' : '#6bb4e0') + stop(0.6, level ? '#2368a8' : '#3a86c4') + stop(1, level ? '#123a6b' : '#25609c')) +
    (level
      ? up('outer', 24, -86, stop(0, mix('#ff7a14', '#ffa21f', heat)) + stop(0.55, '#ee4410') + stop(1, '#c4200c')) +
        up('mid', 22, -68, stop(0, mix('#ffb01f', '#ffd659', heat)) + stop(0.65, mix('#ff7d12', '#ff9a1a', heat)) + stop(1, '#f2530f')) +
        up('core', 18, -50, stop(0, mix('#fff0a8', white, heat)) + stop(0.55, mix('#ffd13a', '#fff1a6', heat)) + stop(1, mix('#ff9a16', '#ffc433', heat))) +
        up('lick', 36, -30, stop(0, mix('#ffb81f', '#ffd65a', heat)) + stop(0.5, '#ff7a10') + stop(1, '#de2f0c')) +
        up('cmid', 34, -20, stop(0, mix('#ffc531', '#ffe27a', heat)) + stop(0.55, mix('#ff9418', '#ffb02a', heat)) + stop(1, '#f05a12', 0.9)) +
        up('hot', 34, -2, stop(0, mix('#ffe66b', white, heat)) + stop(0.6, mix('#ffc22e', '#fff0a0', heat)) + stop(1, mix('#ff9a1c', '#ffc93a', heat), 0.9)) +
        round('glow', 0, -18, 50, stop(0.4, '#ff9a1f', 0.3 + heat * 0.2) + stop(0.75, '#ff7a10', 0.12) + stop(1, '#ff6a00', 0)) +
        round('burn', 0, 4, 33, stop(0.6, '#ff6a00', 0) + stop(0.88, '#ff6a00', 0.5) + stop(1, '#ffb52e', 0.95))
      : '');

  const globe =
    `<circle r="32" fill="${u('sea')}"/>` +
    `<path d="${LAND}" fill="${level ? '#3f9a56' : '#62b874'}"/>` +
    `<path d="M-32 0C-18 8 18 8 32 0M0-32C-19-18-19 18 0 32M0-32C19-18 19 18 0 32" fill="none" stroke="#fff" stroke-opacity="0.16" stroke-width="1.2"/>` +
    // Firelight catching the globe's edge, or a soft daylight shine when unlit.
    (level ? `<circle r="32" fill="${u('burn')}"/>` : '<ellipse cx="-12" cy="-16" rx="11" ry="6.5" fill="#fff" fill-opacity="0.28" transform="rotate(-38 -12 -16)"/>');

  let art = '';
  if (level) {
    art += `<circle class="sf-glow" cy="-18" r="50" fill="${u('glow')}"/>`;
    art += grow(s.back, 0, 14, fill(BACK_OUTER, 'outer', 'sf-back') + fill(BACK_MID, 'mid', 'sf-mid') + fill(BACK_CORE, 'core', 'sf-core'));
  }
  art += globe;
  if (level) {
    art += grow(s.front, 0, 34, `<g class="sf-front">${fill(CRADLE, 'lick')}${fill(CRADLE_CORE, 'cmid')}${grow(0.66, 1, 33, fill(CRADLE_CORE, 'hot', 'sf-heart'))}</g>`);
    art += SPARKS.slice(0, s.sparks)
      .map(([x, y, r], i) => `<circle class="sf-spark sf-spark-${i}" cx="${x}" cy="${y}" r="${r}" fill="${mix('#ffab1f', '#ffe9a0', heat)}"/>`)
      .join('');
  }
  svg.innerHTML = `<defs>${defs}</defs>${art}`;
  return svg;
}

/* ---------- The flame up to 14 days: one clean flame rising behind the globe ---------- */
// Drawn around a globe of radius 20 at (0, 8). The flame stands on y = 16.
const FLAME =
  'M-25 16C-35 4-33-14-22-26C-22-16-18-11-13-10C-16-27-8-43 7-62C5-46 15-38 21-26C23-32 23-38 21-44C33-31 37-13 31 3C29 10 27 14 25 16Z';
const SMALL_LAND =
  'M-15-4C-11-9-4-9-2-5C0-2-4 0-3 4C-2 8-6 10-8 7C-10 4-13 4-15 1C-16-1-16-2-15-4ZM-6 12C-2 11 1 14 0 18C-1 22-4 25-6 22C-7 19-9 17-8 15C-8 13-7 12-6 12ZM6-6C10-9 16-6 17-2C18 1 14 1 13 4C12 8 15 10 13 13C10 16 8 12 8 9C8 5 4 4 4 0C4-3 4-4 6-6Z';
const TONGUES = 'M-22 14C-24 22-16 30-4 30C-10 26-12 20-10 14C-13 18-17 18-22 14ZM22 14C24 22 16 30 4 30C10 26 12 20 10 14C13 18 17 18 22 14Z';
const SMALL_SIZE = [0, 0.62, 0.7, 0.78, 0.86];
const SMALL_SPARKS: [number, number, number][] = [
  [-30, -36, 3.2],
  [31, -44, 2.6],
];
/** A four-pointed twinkle. */
function twinkle(x: number, y: number, r: number, fill: string, cls: string): string {
  const q = r * 0.18;
  return `<path class="${cls}" d="M${x} ${y - r}C${x + q} ${y - q} ${x + q} ${y - q} ${x + r} ${y}C${x + q} ${y + q} ${x + q} ${y + q} ${x} ${y + r}C${x - q} ${y + q} ${x - q} ${y + q} ${x - r} ${y}C${x - q} ${y - q} ${x - q} ${y - q} ${x} ${y - r}Z" fill="${fill}"/>`;
}
function smallFlame(level: number, id: string): string {
  const k = SMALL_SIZE[level];
  const heat = level ? (level - 1) / 5 : 0;
  const u = (name: string) => `url(#${id}${name})`;
  const stops = (list: [number, string, number?][]) => list.map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join('');
  const up = (name: string, y1: number, y2: number, list: [number, string, number?][]) =>
    `<linearGradient id="${id}${name}" gradientUnits="userSpaceOnUse" x1="0" y1="${y1}" x2="0" y2="${y2}">${stops(list)}</linearGradient>`;
  const round = (name: string, cx: number, cy: number, r: number, list: [number, string, number?][]) =>
    `<radialGradient id="${id}${name}" gradientUnits="userSpaceOnUse" cx="${cx}" cy="${cy}" r="${r}">${stops(list)}</radialGradient>`;

  let defs = round('sea', -6, 2, 26, [
    [0, level ? '#5fb2e6' : '#86c2e6'],
    [0.7, level ? '#2c78c0' : '#4f93c9'],
    [1, level ? '#1b4f8f' : '#3a76ad'],
  ]);
  let art = '';
  if (level) {
    defs +=
      up('outer', 18, -62, [[0, mix('#ff8a1a', '#ffb02a', heat)], [0.5, '#f0501a'], [1, '#c42a12']]) +
      up('mid', 16, -48, [[0, mix('#ffc23a', '#ffe07a', heat)], [0.6, mix('#ff8c1a', '#ffa82a', heat)], [1, '#f2601a']]) +
      up('core', 14, -30, [[0, mix('#fff0b0', '#fffbe8', heat)], [0.6, mix('#ffd23e', '#fff0a0', heat)], [1, mix('#ffa21c', '#ffc93a', heat)]]) +
      round('glow', 0, -6, 40, [[0.3, '#ff9a1f', 0.22 + heat * 0.18], [1, '#ff7a10', 0]]);
    art +=
      `<circle class="sf-glow" cy="-6" r="40" fill="${u('glow')}"/>` +
      grow(
        k,
        0,
        16,
        `<path class="sf-back" d="${FLAME}" fill="${u('outer')}"/>` +
          grow(0.76, 2, 16, `<path class="sf-mid" d="${FLAME}" fill="${u('mid')}"/>`) +
          grow(0.5, 3, 16, `<path class="sf-core" d="${FLAME}" fill="${u('core')}"/>`),
      );
  }
  art +=
    `<circle cy="8" r="20" fill="${u('sea')}"/>` +
    `<path transform="translate(0 6)" d="${SMALL_LAND}" fill="${level ? '#3fae6a' : '#7cc792'}"/>` +
    '<ellipse cx="-8" cy="-3" rx="6.5" ry="3.6" transform="rotate(-36 -8 -3)" fill="#fff" fill-opacity="0.3"/>';
  if (level) {
    art +=
      `<path d="M-18.6 1A20 20 0 0 1 18.6 1" fill="none" stroke="${mix('#ffb43a', '#fff0a0', heat)}" stroke-width="2.2" stroke-linecap="round" stroke-opacity="0.9"/>` +
      grow(0.6 + k * 0.4, 0, 29, `<path class="sf-front" d="${TONGUES}" fill="${u('mid')}"/>`) +
      SMALL_SPARKS.slice(0, Math.max(0, level - 2))
        .map(([x, y, r], i) => twinkle(x, y, r, mix('#ffb02a', '#ffe9a0', heat), `sf-spark sf-spark-${i}`))
        .join('');
  }
  return `<defs>${defs}</defs>${art}`;
}
