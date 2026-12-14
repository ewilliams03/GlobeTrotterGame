import { test, expect, editState } from './helpers';

// The December redesign: one tap from home into a game, and from one game into the next.

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

test('home: Play now goes straight into the first game in the list not yet played', async ({ page, problems }) => {
  await page.goto('/');
  await expect(page.locator('#play-now')).toHaveAttribute('href', '/games/outline-sketch');
  await expect(page.locator('#play-now')).toHaveText('Play now');
  await expect(page.locator('#hero-signup')).toBeVisible();
  // Every game is listed, the best first game (Outline Drop) on top.
  await expect(page.locator('#departures .route')).toHaveCount(9);
  await expect(page.locator('#departures .route-link').first()).toHaveAttribute('href', '/games/outline-sketch');

  await page.evaluate((key) => localStorage.setItem(key, JSON.stringify({ 'outline-sketch': { pct: 80, grade: 'B' } })), `gg:summary:${today()}`);
  await page.reload();
  await expect(page.locator('#play-now')).toHaveAttribute('href', '/games/rank-the-world');
  await expect(page.locator('#play-now')).toHaveText('Play next');
  await expect(page.locator('#today-count')).toHaveText('1 of 9 played');
  await expect(page.locator('#today-strip li').first()).toHaveAttribute('data-band', 'B');
  await expect(page.locator('.routes a[href="/games/outline-sketch"] .route-grade')).toHaveText('B+');
  expect(problems).toEqual([]);
});

test('result: Up next links to games still to play; once all are done, today\'s scores share as one message', async ({ page, problems }, info) => {
  await page.goto('/');
  await page.evaluate((key) => localStorage.setItem(key, JSON.stringify({ 'globe-links': { pct: 91, grade: 'A' } })), `gg:summary:${today()}`);
  await page.goto('/games/flag-dash');
  await page.getByRole('button', { name: 'Start' }).click();
  await editState(page, 'flag-dash', (s) => (s.startedAt = Date.now() - 46_000));
  const next = page.locator('#result .up-next');
  await expect(next).toBeVisible();
  // Flag Dash and Globe Links are done, so Outline Drop (top of the list) is first.
  await expect(next.locator('.up-next-row').first()).toHaveAttribute('href', '/games/outline-sketch');
  await expect(next.locator('.up-next-row')).toHaveCount(3);
  await expect(next.locator('.up-next-head')).toContainText('7 left today');
  // Games still to play: no extra share button, just the next games.
  await expect(next.getByRole('button', { name: /Share today's/ })).toHaveCount(0);
  if (info.project.name === 'laptop') {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.locator('#share').click();
    const one = await page.evaluate(() => navigator.clipboard.readText());
    expect(one.startsWith('🌍 Trotle · Flag Dash #')).toBe(true);
    expect(one).toMatch(/\n🟥|\n🟩|\n🟦|\n🟨/);
  }
  await next.locator('.up-next-row').first().click();
  await expect(page).toHaveURL(/\/games\/outline-sketch$/);

  // Every other game played: the last result offers the whole day as one message.
  const others = ['globe-links', 'fact-or-fib', 'rank-the-world', 'mystery-passport', 'outline-sketch', 'flag-forge', 'country-craft', 'countrygories'];
  await page.evaluate(
    ([key, ids]) => localStorage.setItem(key as string, JSON.stringify(Object.fromEntries((ids as string[]).map((id) => [id, { pct: 91, grade: 'A' }])))),
    [`gg:summary:${today()}`, others] as const,
  );
  await page.goto('/games/flag-dash');
  await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('gg:flag-dash:day')).forEach((k) => localStorage.removeItem(k)));
  await page.reload();
  await page.getByRole('button', { name: 'Start' }).click();
  await editState(page, 'flag-dash', (s) => (s.startedAt = Date.now() - 46_000));
  await expect(page.locator('#result .up-next-head')).toContainText('All done for today');
  const day = page.locator('#result .up-next').getByRole('button', { name: /Share today's 9 scores/ });
  await expect(day).toBeVisible();
  if (info.project.name === 'laptop') {
    await day.click();
    await expect(page.locator('#result-msg')).toContainText("Today's scores copied");
    const all = await page.evaluate(() => navigator.clipboard.readText());
    expect(all).toContain('9 of 9 games');
    expect(all).toContain('Globe Links · A');
    expect(all).toContain('Flag Dash · ');
    expect(all).toMatch(/\/\?src=share-day$/);
  }
  expect(problems).toEqual([]);
});
