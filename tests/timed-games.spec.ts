// Full play-throughs of Flag Dash, Country Craft and Countrygories, ending on the results card.
// Timers are skipped by moving the saved start time back, the same as reopening the page later.
import { test, expect, nameOf, editState, expectNoSidewaysScroll } from './helpers';

test('Flag Dash: name, skip, wrong guess, time up, results', async ({ page, problems }) => {
  await page.goto('/games/flag-dash');
  await page.getByRole('button', { name: 'Start' }).click();
  const input = page.locator('#guess-input');
  await expect(input).toBeFocused();

  const current = async () => {
    const src = (await page.locator('#fd-flag').getAttribute('src')) ?? '';
    return /\/([a-z]{2})(?:-[\w-]+)?\.svg/.exec(src)?.[1] ?? '';
  };
  // Name two flags in full (they count without pressing Enter).
  for (let i = 0; i < 2; i++) {
    const code = await current();
    expect(code, 'flag code from image').toMatch(/^[a-z]{2}$/);
    await input.pressSequentially(nameOf(code));
    await expect(page.locator('#score')).toHaveText(String(i + 1));
  }
  // A wrong answer is refused and keeps the text so it can be fixed.
  const before = await current();
  await input.fill(before === 'fr' ? 'Chad' : 'France');
  await input.press('Enter');
  await expect(page.locator('#status')).toContainText('Not');
  await page.getByRole('button', { name: 'Skip' }).click();
  expect(await current()).not.toBe(before);

  await editState(page, 'flag-dash', (s) => (s.startedAt = Date.now() - 46_000));
  await expect(page.locator('#result')).toBeVisible();
  await expect(page.locator('#result-sub')).toContainText('named 2 flags');
  await expect(page.locator('.grade-letter')).toBeVisible();
  await expect(page.locator('.grade-rank')).toHaveCount(1);
  await expect(page.locator('.fd-recap li')).toHaveCount(3);
  await expectNoSidewaysScroll(page);
  expect(problems).toEqual([]);
});

test('Country Craft: place all eight countries, results', async ({ page, problems }) => {
  await page.goto('/games/country-craft');
  for (let i = 0; i < 8; i++) {
    await expect(page.locator('#card-step')).toContainText(`${i + 1} of 8`);
    await page.locator('#cats button:not([disabled]):not([aria-disabled="true"])').first().click();
    await expect(page.locator('#verdict')).toBeVisible();
    // A tap that lands while the card is still scrolling can miss Next: tap again until the next country is up.
    if (i < 7) {
      await expect(async () => {
        // On a slow machine the last tap can land late: Next is then rightly hidden, so don't tap again.
        const step = await page.locator('#card-step').textContent();
        if (!step?.includes(`${i + 2} of 8`)) await page.locator('#next').click({ timeout: 2000 });
        await expect(page.locator('#card-step')).toContainText(`${i + 2} of 8`, { timeout: 1000 });
      }).toPass({ timeout: 10_000 });
    } else {
      // The last tap can miss mid-scroll too: tap again until the result is up.
      await expect(async () => {
        if (!(await page.locator('#result').isVisible())) await page.locator('#next').click({ timeout: 2000 });
        await expect(page.locator('#result')).toBeVisible({ timeout: 1000 });
      }).toPass({ timeout: 10_000 });
    }
  }
  await expect(page.locator('#result')).toBeVisible();
  await expect(page.locator('.grade-letter')).toBeVisible();
  await expect(page.locator('.cc-recap > li')).toHaveCount(8);
  await expectNoSidewaysScroll(page);
  expect(problems).toEqual([]);
});

test('Countrygories: right, wrong and repeated answers, then results', async ({ page, problems }) => {
  const day = page.waitForResponse((r) => /\/data\/countrygories\/\d+\.json/.test(r.url()));
  await page.goto('/games/countrygories');
  const { topics } = (await (await day).json()) as { topics: { answers: Record<string, number> }[] };
  const answers = Object.keys(topics[0].answers);

  await page.getByRole('button', { name: 'Start' }).click();
  const input = page.locator('#guess-input');
  await input.pressSequentially(nameOf(answers[0]));
  await expect(page.locator('#found li')).toHaveCount(1);

  await input.fill(nameOf(answers[0]));
  await input.press('Enter');
  await expect(page.locator('#status')).toContainText('already');

  const wrong = ['fr', 'jp', 'br', 'ke', 'nz'].find((c) => !answers.includes(c))!;
  await input.fill(nameOf(wrong));
  await input.press('Enter');
  await expect(page.locator('#status')).toContainText("doesn't fit");

  // Time runs out on topic 1, then skip the other two topics.
  await editState(page, 'countrygories', (s) => (s.startedAt = Date.now() - 31_000));
  await expect(page.locator('#missed')).toBeVisible();
  await page.locator('#next').click();
  await editState(page, 'countrygories', (s) => {
    s.round = 2;
    s.over = [true, true, true];
  });
  await page.getByRole('button', { name: 'See your results' }).click();
  await expect(page.locator('#result')).toBeVisible();
  await expect(page.locator('.cg-recap')).toHaveCount(3);
  await expectNoSidewaysScroll(page);
  expect(problems).toEqual([]);
});

test('Countrygories: text half-typed when the clock runs out does not carry into the next topic', async ({ page, problems }) => {
  await page.clock.install();
  await page.goto('/games/countrygories');
  await page.getByRole('button', { name: 'Start' }).click();
  const input = page.locator('#guess-input');
  await input.pressSequentially('Qz');
  await expect(input).toHaveValue('Qz');
  // The 30-second clock runs out mid-word.
  await page.clock.runFor(31_000);
  await expect(page.locator('#next')).toBeVisible();
  await expect(input).toHaveValue('');
  await page.locator('#next').click();
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(input).toHaveValue('');
  await expect(input).toBeEditable();
  expect(problems).toEqual([]);
});

test('Countrygories: Start waits for the day\'s topic, so an early tap is never lost', async ({ page, problems }) => {
  // Hold the day's topics back, as on a slow connection.
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  await page.route(/\/data\/countrygories\/\d+\.json/, async (route) => {
    await held;
    await route.continue();
  });
  await page.goto('/games/countrygories');
  const startBtn = page.getByRole('button', { name: 'Start' });
  await expect(startBtn).toBeVisible();
  await expect(startBtn).toBeDisabled();
  await expect(page.locator('#topic')).toHaveText('Loading');
  release();
  await expect(startBtn).toBeEnabled();
  await expect(page.locator('#topic')).not.toHaveText('Loading');
  await startBtn.click();
  await expect(page.locator('#guess-input')).toBeVisible();
  expect(problems).toEqual([]);
});
