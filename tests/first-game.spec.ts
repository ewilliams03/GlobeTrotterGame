// A new player's first game (14 Dec 2026): the game order is fixed with Outline Drop first, and
// Flag Dash opens with well-known flags from 16 Dec so a first dash doesn't end with nothing named.
import { test, expect } from './helpers';
import { POPULAR } from '../src/shared/games';
import { WORLD } from '../src/data/world';
import { seededRandom, shuffle } from '../src/shared/daily';
import { dailyOrder, OPENERS, OPENING, GENTLE_FROM } from '../src/games/flag-dash/order';

test('home: the game list follows the fixed order, Outline Drop first, and Play now opens it', async ({ page, problems }) => {
  expect(POPULAR[0].id).toBe('outline-sketch');
  await page.goto('/');
  const hrefs = await page.locator('#departures .route-link').evaluateAll((els) => els.map((a) => a.getAttribute('href')));
  // The static list in index.html and POPULAR (Play now, Up next) must agree.
  expect(hrefs).toEqual(POPULAR.map((g) => `/games/${g.id}`));
  await expect(page.locator('#play-now')).toHaveAttribute('href', '/games/outline-sketch');
  await page.locator('#play-now').click();
  await expect(page).toHaveURL(/\/games\/outline-sketch$/);
  expect(problems).toEqual([]);
});

test('Flag Dash order: days before 16 Dec are unchanged; from then on the first flags are well known', async ({}, info) => {
  test.skip(info.project.name !== 'laptop', 'pure logic, no browser needed');
  const codes = Object.keys(WORLD).sort();
  for (let day = 0; day < GENTLE_FROM; day++) {
    expect(dailyOrder(day), `day ${day}`).toEqual(shuffle(codes, seededRandom(day * 7919 + 17)));
  }
  for (const c of OPENERS) expect(WORLD[c], `opener ${c}`).toBeTruthy();
  for (let day = GENTLE_FROM; day < GENTLE_FROM + 400; day++) {
    const order = dailyOrder(day);
    expect(order.slice(0, OPENING).every((c) => OPENERS.has(c)), `day ${day} opens with well-known flags`).toBe(true);
    // Still every country exactly once.
    expect([...order].sort()).toEqual(codes);
  }
  // The same for everyone on the same day.
  expect(dailyOrder(GENTLE_FROM + 3)).toEqual(dailyOrder(GENTLE_FROM + 3));
});

test('Flag Dash: the start says Skip is free, and the first flags are well-known ones', async ({ page, problems }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 20, 12));
  await page.goto('/games/flag-dash');
  await expect(page.locator('#ready')).toContainText('Skip it');
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.locator('#status')).toHaveText("Type the country's name, or tap Skip.");
  const current = async () => {
    const src = (await page.locator('#fd-flag').getAttribute('src')) ?? '';
    return /\/([a-z]{2})(?:-[\w-]+)?\.svg/.exec(src)?.[1] ?? '';
  };
  const seen: string[] = [];
  for (let i = 0; i < OPENING; i++) {
    const code = await current();
    seen.push(code);
    await page.getByRole('button', { name: 'Skip' }).click();
    await expect.poll(current).not.toBe(code);
  }
  expect(seen.every((c) => OPENERS.has(c)), seen.join()).toBe(true);
  // Skipping replaces the hint with the name of the flag just skipped.
  await expect(page.locator('#status')).toContainText('That was');
  expect(problems).toEqual([]);
});
