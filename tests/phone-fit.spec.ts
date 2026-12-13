// On a phone, every game fits one screen while playing: the options and the main button are all
// on screen below the top bar, with nothing to scroll. Also checks that typing in a guess box
// never moves the page. iPhone only (the laptop layout is not squeezed).
import { test, expect, type Page } from './helpers';

/** Every visible element matching each selector sits on screen, between the top bar and the bottom edge. */
async function expectOnScreen(page: Page, selectors: string[]) {
  const off = await page.evaluate((sels) => {
    const top = document.querySelector('.site-header')?.getBoundingClientRect().bottom ?? 0;
    const bad: string[] = [];
    for (const s of sels) {
      const els = [...document.querySelectorAll<HTMLElement>(s)].filter((e) => e.getClientRects().length > 0);
      if (!els.length) bad.push(`${s}: nothing visible`);
      els.forEach((e, i) => {
        const b = e.getBoundingClientRect();
        if (b.top < top - 1 || b.bottom > window.innerHeight + 1) bad.push(`${s} #${i + 1} at ${Math.round(b.top)} to ${Math.round(b.bottom)}`);
      });
    }
    return bad;
  }, selectors);
  expect(off, `off screen (top bar to ${page.viewportSize()?.height}px)`).toEqual([]);
  expect(await page.evaluate(() => window.scrollY), 'the page scrolled').toBe(0);
}

const START: Record<string, { open?: (page: Page) => Promise<void>; on: string[] }> = {
  'globe-links': { on: ['#grid .tile', '#shuffle', '#clear', '#submit', '#hint', '#hard-toggle'] },
  'fact-or-fib': { on: ['.card-head h2', '.claim', '#hint'] },
  'rank-the-world': { on: ['.card-head h2', '.order-chip', '.rank', '.rank-move', '#lock', '#hint'] },
  'mystery-passport': { on: ['.stamp-slot', '#guess-input', '#guess-btn', '#hint'] },
  'outline-sketch': { on: ['.card-head h2', '.od-option', '#hint'] },
  'flag-forge': { on: ['.card-head h2', '.flag-art', '.tool-tabs [role="tab"]', '#layouts button', '#reset', '#submit', '#hint'] },
  'flag-dash': {
    open: (page) => page.getByRole('button', { name: 'Start' }).click(),
    on: ['#fd-flag', '#guess-input', '#skip', '#clock'],
  },
  'country-craft': { on: ['.card-head h2', '#cats .cc-cat'] },
  countrygories: {
    open: (page) => page.getByRole('button', { name: 'Start' }).click(),
    on: ['#topic', '#clock', '#guess-input'],
  },
};

test.describe('phones', () => {
  test.beforeEach(({ isMobile }) => test.skip(!isMobile, 'phone layout only'));

  for (const [game, { open, on }] of Object.entries(START)) {
    test(`${game}: the whole game fits the screen at the start`, async ({ page, problems }) => {
      await page.goto(`/games/${game}`);
      await open?.(page);
      // Every piece is up (the heading shows "Loading" before the day's puzzle arrives).
      for (const s of on) await expect(page.locator(s).first()).toBeVisible();
      await expectOnScreen(page, on);
      expect(problems).toEqual([]);
    });
  }

  test('country-craft: a day with the new categories (14 Dec) fits the screen too', async ({ page, problems }) => {
    await page.clock.setFixedTime(new Date(2026, 11, 14, 12));
    await page.goto('/games/country-craft');
    await expect(page.locator('#cats .cc-cat').first()).toBeVisible();
    await expect(page.locator('#cats .cc-cat-title')).toContainText(['Nature', 'Fresh air', 'Coastline']);
    await expectOnScreen(page, ['.card-head h2', '#cats .cc-cat']);
    expect(problems).toEqual([]);
  });

  test('fact-or-fib: picking a statement shows the bet without moving the page', async ({ page }) => {
    await page.goto('/games/fact-or-fib');
    await page.locator('.claim').first().click();
    await expect(page.locator('.bet-btn').first()).toBeVisible();
    await expectOnScreen(page, ['.claim', '.bet-btn']);
  });

  test('flag-forge: each tool tab fits in the same place', async ({ page }) => {
    await page.goto('/games/flag-forge');
    await expect(page.locator('#layouts button').first()).toBeVisible();
    const submit = await page.locator('#submit').boundingBox();
    for (const [tab, chips] of [['colours', '#slots button'], ['symbol', '#symbols button'], ['layout', '#layouts button']] as const) {
      await page.locator(`.tool-tabs [data-tab="${tab}"]`).click();
      await expect(page.locator(chips).first()).toBeVisible();
      await expectOnScreen(page, [chips, '.flag-art', '#submit']);
      expect(await page.locator('#submit').boundingBox(), 'Forge flag stays put').toEqual(submit);
    }
  });

  test('mystery-passport: typing a guess opens suggestions on screen and never moves the board', async ({ page }) => {
    await page.goto('/games/mystery-passport');
    const input = page.locator('#guess-input');
    await expect(input).toHaveCSS('font-size', /^(1[6-9]|[2-9]\d)/); // 16px or more, so iOS never zooms
    const before = await page.locator('#card').boundingBox();
    await input.click();
    await input.pressSequentially('Ma');
    await expect(page.locator('#guess-list')).toBeVisible();
    await expectOnScreen(page, ['#guess-input', '#guess-list li:first-child']);
    expect(await page.locator('#card').boundingBox(), 'the card stayed put').toEqual(before);
  });

  test('countrygories: the box stays put while typing', async ({ page }) => {
    await page.goto('/games/countrygories');
    await page.getByRole('button', { name: 'Start' }).click();
    const input = page.locator('#guess-input');
    await expect(input).toBeFocused();
    await expect(input).toHaveCSS('font-size', /^(1[6-9]|[2-9]\d)/);
    const before = await input.boundingBox();
    await input.pressSequentially('S');
    await expect(page.locator('#guess-list')).toBeVisible();
    await expectOnScreen(page, ['#guess-input', '#clock', '#guess-list li:first-child']);
    expect(await input.boundingBox()).toEqual(before);
  });
});
