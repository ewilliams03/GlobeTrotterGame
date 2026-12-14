// The results card after a game: the grade with its name, the score, today's standing as
// "Top X%", one big Home button beside Share, a few numbers for signed-in players, and the
// next games. Nothing else competes for attention.
import { test, expect, editState, expectNoSidewaysScroll } from './helpers';
import { fakeAccount as fakeServer } from './fake-account';

const NAMES = /^(Globetrotter|Global Citizen|Explorer|Backpacker|Day Tripper|Tourist)$/;

async function finishFlagDash(page: import('@playwright/test').Page) {
  await page.goto('/games/flag-dash');
  await page.getByRole('button', { name: 'Start' }).click();
  await editState(page, 'flag-dash', (s) => (s.startedAt = Date.now() - 46_000));
  await expect(page.locator('#result')).toBeVisible();
}

test('the results card: grade, its name, the score and Top X% of players', async ({ page, problems }) => {
  await fakeServer(page, { signedIn: false });
  await finishFlagDash(page);
  const card = page.locator('#result');
  await expect(card.locator('.grade-letter')).toHaveText(/^[A-F][+-]?$/);
  await expect(card.locator('.grade-name')).toHaveText(NAMES);
  await expect(card.locator('.grade-pct')).toHaveText(/^\d+% of a perfect game$/);
  await expect(card.locator('.grade-rank')).toHaveText(/^Top \d+% of players today$/);
  // The long explanations are gone from view, but screen readers still get them.
  for (const id of ['#result-sub', '#stats']) {
    const r = await card.locator(id).boundingBox();
    expect(r, `${id} is still in the page`).not.toBeNull();
    expect(r!.width * r!.height, `${id} takes no visible room`).toBeLessThanOrEqual(1);
  }
  await expect(card.locator('.grade-streak, .grade-replay, .remind')).toHaveCount(0);
  // Home is the big, clear way out, the same size as Share beside it.
  const home = card.getByRole('link', { name: 'Home' });
  const share = card.locator('#share');
  await expect(home).toBeVisible();
  const [h, s] = [await home.boundingBox(), await share.boundingBox()];
  expect(h && s).toBeTruthy();
  expect(Math.abs(h!.width - s!.width)).toBeLessThanOrEqual(1);
  expect(Math.abs(h!.height - s!.height)).toBeLessThanOrEqual(1);
  expect(h!.height).toBeGreaterThanOrEqual(56);
  expect(Math.abs(h!.y - s!.y)).toBeLessThanOrEqual(1);
  // Guests get one line offering to save scores, and the next games below it.
  await expect(card.locator('.save-offer')).toBeVisible();
  await expect(card.locator('.up-next-row').first()).toBeVisible();
  await expectNoSidewaysScroll(page);
  await home.click();
  await expect(page).toHaveURL(/\/$/);
  expect(problems).toEqual([]);
});

test('home names the overall grade: Globetrotter for a perfect day, Tourist for a rough one', async ({ page, problems }) => {
  const today = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  await page.goto('/');
  const set = (pct: number, grade: string) =>
    page.evaluate(([key, pct, grade]) => localStorage.setItem(key as string, JSON.stringify({ 'flag-dash': { pct, grade } })), [`gg:summary:${today()}`, pct, grade] as const);
  await set(100, 'A+');
  await page.reload();
  await expect(page.locator('#report-letter')).toHaveText('A+');
  await expect(page.locator('#report-sub .report-name')).toHaveText('Globetrotter');
  await expect(page.locator('#report-pct')).toContainText('100%');
  await set(30, 'F');
  await page.reload();
  await expect(page.locator('#report-sub .report-name')).toHaveText('Tourist');
  // Standing reads as "Top X%", never "Better than".
  await expect(page.locator('#report-compare')).toContainText(/Top \d+% of players/);
  await expect(page.locator('#report-compare')).toBeVisible();
  await expect(page.locator('#report-compare')).not.toContainText('Better than');
  expect(problems).toEqual([]);
});

test('signed in: the card shows your average, best and day streak for this game', async ({ page, problems }) => {
  const fake = await fakeServer(page, { signedIn: true });
  await page.goto('/about');
  await page.evaluate(() => localStorage.setItem('gg:acct', 'true'));
  fake.scores.push({ day: '2026-01-02', game: 'flag-dash', pct: 50 }, { day: '2026-01-03', game: 'flag-dash', pct: 90 });
  await finishFlagDash(page);
  const tiles = page.locator('#result .result-history');
  await expect(tiles.locator('dt')).toHaveText(['Your average', /^(Your best|New best)$/, 'Day streak']);
  await expect(tiles.locator('dd').nth(2)).toHaveText(/^\d+$/);
  await expect(page.locator('#result .save-offer')).toHaveCount(0);
  expect(problems).toEqual([]);
});
