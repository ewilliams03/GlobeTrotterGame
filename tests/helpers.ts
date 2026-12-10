import { test as base, expect, type Page } from '@playwright/test';
import { WORLD } from '../src/data/world';

export { expect };

export const GAMES = [
  'globe-links',
  'fact-or-fib',
  'rank-the-world',
  'mystery-passport',
  'outline-sketch',
  'flag-forge',
  'flag-dash',
  'country-craft',
  'countrygories',
] as const;

export const PAGES = ['/', '/about', '/account', '/friends', '/privacy', '/terms', ...GAMES.map((g) => `/games/${g}`)];

/** A country's display name, e.g. "ad" -> "Andorra". */
export const nameOf = (code: string) => (WORLD as Record<string, { name: string }>)[code].name;

/**
 * Every test gets `problems`: page crashes, console errors and failed files collected while it runs.
 * Test visits are never counted in the site's analytics and never send feedback, so tests are
 * safe to run against the live site.
 */
export const test = base.extend<{ problems: string[] }>({
  problems: async ({ page }, use) => {
    const problems: string[] = [];
    await page.route('**/api/track**', (r) => r.fulfill({ status: 204 }));
    await page.route('**/api/feedback**', (r) => r.fulfill({ status: 204, body: '' }));
    page.on('pageerror', (e) => problems.push(`crash: ${e.message}`));
    page.on('console', (m) => {
      // "Failed to load resource" repeats the response check below with less detail.
      if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) problems.push(`console error: ${m.text()}`);
    });
    page.on('response', (r) => {
      // The local preview has no /api functions, so those 404 there and are ignored.
      if (r.status() >= 400 && !new URL(r.url()).pathname.startsWith('/api/')) problems.push(`${r.status()} ${r.url()}`);
    });
    await use(problems);
  },
});

/** The page is no wider than the screen (nothing to scroll sideways on a phone). */
export async function expectNoSidewaysScroll(page: Page) {
  const { scroll, view } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, view: window.innerWidth }));
  expect(scroll, 'page is wider than the screen').toBeLessThanOrEqual(view + 1);
}

/** No image on the page failed to load. */
export async function expectNoBrokenImages(page: Page) {
  const broken = await page.evaluate(() =>
    [...document.images].filter((i) => i.complete && i.naturalWidth === 0 && i.getAttribute('src')).map((i) => i.getAttribute('src')),
  );
  expect(broken, 'broken images').toEqual([]);
}

/** The localStorage key holding today's state for a game, e.g. "gg:flag-dash:day:2026-12-09". */
export async function stateKey(page: Page, game: string) {
  const key = await page.evaluate((g) => Object.keys(localStorage).find((k) => k.startsWith(`gg:${g}:day:`)) ?? null, game);
  expect(key, `saved state for ${game}`).not.toBeNull();
  return key!;
}

/** Changes a game's saved state in place, then reloads the page (used to skip ahead on timers). */
export async function editState(page: Page, game: string, edit: (s: Record<string, unknown>) => void) {
  const key = await stateKey(page, game);
  const s = JSON.parse((await page.evaluate((k) => localStorage.getItem(k), key)) ?? '{}');
  edit(s);
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [key, JSON.stringify(s)] as const);
  await page.reload();
}
