// A new player's first game (14 Dec 2026): the game order is fixed with Outline Drop first, and
// Flag Dash opens with well-known flags from 16 Dec so a first dash doesn't end with nothing named.
// Flag Dash and Countrygories messages sit under the guess box at every screen size.
import { test, expect, nameOf } from './helpers';
import { POPULAR } from '../src/shared/games';
import { WORLD } from '../src/data/world';
import { seededRandom, shuffle } from '../src/shared/daily';
import { dailyOrder, openersFor, OPENERS, OPENING, GENTLE_FROM } from '../src/games/flag-dash/order';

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
  // 16 Dec 2026 keeps the board it was published with (the first list, which had Australia and Italy).
  const published = ['us', 'ca', 'jp', 'br', 'fr', 'de', 'it', 'es', 'mx', 'cn', 'in', 'kr', 'ch', 'se', 'gr', 'tr', 'ar', 'jm', 'il', 'no', 'dk', 'fi', 'pt', 'za', 'np', 'lb', 'ke', 'ua', 'gb', 'au'];
  const all45 = shuffle(codes, seededRandom(GENTLE_FROM * 7919 + 17));
  const open45 = all45.filter((c) => published.includes(c)).slice(0, OPENING);
  expect(dailyOrder(GENTLE_FROM)).toEqual([...open45, ...all45.filter((c) => !open45.includes(c))]);
  expect(dailyOrder(GENTLE_FROM).slice(0, OPENING)).toEqual(['ua', 'ar', 'es', 'in', 'au']);

  for (const c of openersFor(GENTLE_FROM)) expect(WORLD[c], `opener ${c}`).toBeTruthy();
  // From 17 Dec, Australia and Italy (easily mixed up with New Zealand, Mexico and Ireland) never open.
  expect(OPENERS.has('au') || OPENERS.has('it')).toBe(false);
  for (let day = GENTLE_FROM; day < GENTLE_FROM + 400; day++) {
    const order = dailyOrder(day);
    expect(order.slice(0, OPENING).every((c) => openersFor(day).has(c)), `day ${day} opens with well-known flags`).toBe(true);
    // Still every country exactly once.
    expect([...order].sort()).toEqual(codes);
  }
  // The same for everyone on the same day.
  expect(dailyOrder(GENTLE_FROM + 3)).toEqual(dailyOrder(GENTLE_FROM + 3));
});

test('Flag Dash: the start says Skip is free, the hint is on screen, and the first flags are well-known ones', async ({ page, problems }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 20, 12));
  await page.goto('/games/flag-dash');
  await expect(page.locator('#ready')).toContainText('Skip it');
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.locator('#status')).toHaveText("Type the country's name, or Skip it.");
  // On screen, under the guess box (it once floated off the top of the page on laptops).
  await expect(page.locator('#status')).toBeInViewport();
  const [guess, status] = await Promise.all(['#guess-area', '#status'].map((sel) => page.locator(sel).boundingBox()));
  expect(status!.y, 'hint sits below the guess box').toBeGreaterThanOrEqual(guess!.y + guess!.height - 1);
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
  // Skipping replaces the hint with the name of the flag just skipped, also on screen.
  await expect(page.locator('#status')).toContainText('That was');
  await expect(page.locator('#status')).toBeInViewport();
  expect(problems).toEqual([]);
});

test('Countrygories: a wrong answer\'s message shows on screen, on laptop as on iPhone', async ({ page, problems }) => {
  const day = page.waitForResponse((r) => /\/data\/countrygories\/\d+\.json/.test(r.url()));
  await page.goto('/games/countrygories');
  const { topics } = (await (await day).json()) as { topics: { answers: Record<string, number> }[] };
  const answers = Object.keys(topics[0].answers);
  await page.getByRole('button', { name: 'Start' }).click();
  const wrong = ['fr', 'jp', 'br', 'ke', 'nz'].find((c) => !answers.includes(c))!;
  const input = page.locator('#guess-input');
  await input.fill(nameOf(wrong));
  await input.press('Enter');
  await expect(page.locator('#status')).toContainText("doesn't fit");
  await expect(page.locator('#status')).toBeInViewport();
  expect(problems).toEqual([]);
});
