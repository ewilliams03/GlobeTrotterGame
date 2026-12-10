// Trotle's streak mark: a little globe that's on fire. One connected fire rises behind the globe
// and wraps up around it from underneath, lighting its edge. At each streak milestone the fire
// grows and burns hotter: its heart turns from yellow towards white. With no streak, the globe
// is cool and unlit.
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

/** Per level: size of the fire behind, size of the fire in front, sparks. */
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
  svg.setAttribute('viewBox', '-52 -99 104 137');
  svg.setAttribute('width', String(Math.round((height * 104) / 137)));
  svg.setAttribute('height', String(height));
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'streak-flame');
  svg.dataset.level = String(level);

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
