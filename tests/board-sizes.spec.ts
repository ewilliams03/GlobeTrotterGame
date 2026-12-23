// Boxes that mean the same thing are the same size (the owner's rule for the whole site), and
// boards keep their size as a game goes on. Also: on a phone, Rank the World rows are picked up by
// pressing and holding them, while a quick swipe still scrolls the page.
import type { Page } from '@playwright/test';
import { test, expect } from './helpers';

/** offsetHeight / offsetWidth of every visible match (layout size, so tilts and animations don't count). */
const sizes = (page: Page, sel: string) =>
  page.locator(sel).evaluateAll((els) =>
    els.filter((e) => e.getClientRects().length > 0).map((e) => ({ w: (e as HTMLElement).offsetWidth, h: (e as HTMLElement).offsetHeight })),
  );

/** All the numbers are within `tol` of each other. */
function expectSame(values: number[], what: string, tol = 1) {
  expect(values.length, `${what}: something to compare`).toBeGreaterThan(1);
  expect(Math.max(...values) - Math.min(...values), `${what}: ${values.join(', ')}`).toBeLessThanOrEqual(tol);
}

test.describe('Globe Links', () => {
  test('a solved group is one row of tiles tall and the board keeps its height', async ({ page, problems }) => {
    const data = page.waitForResponse((r) => /\/data\/globe-links\/\d+\.json$/.test(new URL(r.url()).pathname));
    await page.goto('/games/globe-links');
    const puzzle = (await (await data).json()) as { groups: { difficulty: number; countries: string[] }[] };
    const groups = [...puzzle.groups].sort((a, b) => a.difficulty - b.difficulty);
    await expect(page.locator('#grid .tile')).toHaveCount(16);
    const tileRow = (await sizes(page, '#grid .tile'))[0].h;
    const board = async () => (await sizes(page, '#board'))[0].h;
    const before = await board();

    for (const [n, g] of groups.slice(0, 2).entries()) {
      for (const c of g.countries) await page.locator(`#grid .tile[data-code="${c}"]`).click();
      await page.locator('#submit').click();
      await expect(page.locator('#solved .group')).toHaveCount(n + 1);
      await expect(page.locator('#grid .tile')).toHaveCount(16 - 4 * (n + 1));
      await expect.poll(board, 'board height after solving').toBeGreaterThanOrEqual(before - 2);
      expect(Math.abs((await board()) - before), 'the board kept its height').toBeLessThanOrEqual(2);
      for (const { h } of await sizes(page, '#solved .group')) expect(Math.abs(h - tileRow), `bar ${h} vs tile row ${tileRow}`).toBeLessThanOrEqual(2);
      expect(Math.abs((await sizes(page, '#grid .tile'))[0].h - tileRow), 'tile rows kept their height').toBeLessThanOrEqual(2);
      // Four flags and names fit in the bar: nothing is cut off.
      const clipped = await page.locator('#solved .group').evaluateAll((els) => els.filter((e) => e.scrollHeight > e.clientHeight + 1).length);
      expect(clipped, 'bars with their names cut off').toBe(0);
    }
    expect(problems).toEqual([]);
  });
});

test.describe('Rank the World', () => {
  test('rows keep their height when the round is revealed', async ({ page, problems }) => {
    await page.goto('/games/rank-the-world');
    await expect(page.locator('#ranks .rank')).toHaveCount(5);
    const before = (await sizes(page, '#ranks .rank')).map((s) => s.h);
    expectSame(before, 'rows in play');
    await page.locator('#lock').click();
    await expect(page.locator('#ranks .rank.is-revealed')).toHaveCount(5);
    const after = (await sizes(page, '#ranks .rank')).map((s) => s.h);
    expectSame([...before, ...after], 'rows before and after the reveal');
    await expect(page.locator('#next')).toBeInViewport();
    expect(problems).toEqual([]);
  });

  test.describe('touch', () => {
    test.skip(({ isMobile }) => !isMobile, 'touch only');

    /** Touch pointer events (and touch-shaped plain events, as WebKit can't build Touch objects) on a row. */
    const touch = (page: Page) => {
      /** Fire several events back to back inside the page, so no slow round trip can come between them. */
      const fireAll = (steps: [type: string, x: number, y: number][]) =>
        page.evaluate(
          (steps) =>
            steps.map(([type, x, y]) => {
              const target = document.elementFromPoint(x, y) ?? document.body;
              if (type.startsWith('touch')) {
                const t = { identifier: 7, target, clientX: x, clientY: y };
                const ev = new Event(type, { bubbles: true, cancelable: true });
                const list = type === 'touchend' ? [] : [t];
                Object.defineProperties(ev, { touches: { value: list }, targetTouches: { value: list }, changedTouches: { value: [t] } });
                target.dispatchEvent(ev);
                return ev.defaultPrevented;
              }
              const ev = new PointerEvent(type, {
                bubbles: true,
                cancelable: true,
                pointerId: 7,
                pointerType: 'touch',
                isPrimary: true,
                button: type === 'pointermove' ? -1 : 0,
                buttons: type === 'pointerup' || type === 'pointercancel' ? 0 : 1,
                clientX: x,
                clientY: y,
              });
              target.dispatchEvent(ev);
              return ev.defaultPrevented;
            }),
          steps,
        );
      return { fireAll, fire: async (type: string, x: number, y: number) => (await fireAll([[type, x, y]]))[0] };
    };
    const order = (page: Page) => page.locator('#ranks .rank').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.code));
    /** The middle of a row's name, where a thumb would press. */
    const nameAt = async (page: Page, i: number) => {
      const b = (await page.locator('#ranks .rank .rank-name').nth(i).boundingBox())!;
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    };

    test('press and hold a row, then drag it down: it moves, and the page holds still', async ({ page, problems }) => {
      await page.goto('/games/rank-the-world');
      await expect(page.locator('#status')).toHaveText('Press and hold a country to drag it, or use the arrows.');
      await expect(page.locator('#ranks .rank')).toHaveCount(5);
      // Pinned rows can't move; hints aren't used here, so every row is free.
      const start = await order(page);
      const { x, y } = await nameAt(page, 0);
      const rowH = (await sizes(page, '#ranks .rank'))[0].h;
      const t = touch(page);
      await t.fire('pointerdown', x, y);
      await t.fire('touchstart', x, y);
      await page.waitForTimeout(400);
      await expect(page.locator('#ranks .rank.is-dragging')).toHaveCount(1);
      for (let k = 1; k <= 6; k++) {
        const yy = y + (k * (rowH + 6) * 2.2) / 6;
        expect(await t.fire('touchmove', x, yy), 'the page does not scroll while a row is held').toBe(true);
        await t.fire('pointermove', x, yy);
      }
      await t.fire('pointerup', x, y + (rowH + 6) * 2.2);
      await t.fire('touchend', x, y + (rowH + 6) * 2.2);
      await expect(page.locator('#ranks .rank.is-dragging')).toHaveCount(0);
      const end = await order(page);
      expect(end, 'the order changed').not.toEqual(start);
      expect(end.indexOf(start[0]), 'the held row moved down two places').toBe(2);
      expect(problems).toEqual([]);
    });

    test('a quick swipe on a row scrolls instead of picking it up', async ({ page, problems }) => {
      await page.goto('/games/rank-the-world');
      await expect(page.locator('#ranks .rank')).toHaveCount(5);
      const start = await order(page);
      const { x, y } = await nameAt(page, 1);
      const t = touch(page);
      // In one go: on a slow machine, separate steps can take longer than the press-and-hold time.
      const [, , touchmove] = await t.fireAll([
        ['pointerdown', x, y],
        ['touchstart', x, y],
        ['touchmove', x, y - 40],
        ['pointermove', x, y - 40],
      ]);
      expect(touchmove, 'a swipe is left to the browser to scroll').toBe(false);
      // Well past the press-and-hold time, the row is still not picked up.
      await page.waitForTimeout(400);
      await expect(page.locator('#ranks .rank.is-dragging')).toHaveCount(0);
      // The browser takes the swipe over for scrolling.
      await t.fire('pointercancel', x, y - 40);
      await expect(page.locator('#ranks .rank.is-dragging')).toHaveCount(0);
      expect(await order(page)).toEqual(start);
      expect(problems).toEqual([]);
    });
  });
});

test.describe('Flag Forge', () => {
  test('after forging, every check is the same size and the review has no gap above Next flag', async ({ page, problems }, info) => {
    await page.goto('/games/flag-forge');
    // Count the flag's colour slots only once today's flag has loaded.
    await expect(page.locator('#slots [data-key^="slot-"]').first()).toBeAttached();
    const tab = page.locator('#tool-tabs [data-tab="colours"]');
    if (await tab.isVisible()) await tab.click();
    const slots = await page.locator('#slots [data-key^="slot-"]').count();
    for (let i = 0; i < slots; i++) {
      await page.locator(`[data-key="slot-${i}"]`).click();
      await page.locator('[data-key^="colour-"]').nth(i % 3).click();
    }
    await page.locator('#submit').click();
    await expect(page.locator('#checklist li').first()).toBeVisible();
    const checks = await sizes(page, '#checklist li');
    expectSame(checks.map((c) => c.h), 'check heights');
    expectSame(checks.map((c) => c.w), 'check widths');
    if (info.project.name === 'iphone') {
      const gap = await page.evaluate(() => {
        const last = [...document.querySelectorAll('#checklist li')].pop()!.getBoundingClientRect().bottom;
        return document.querySelector('#after .after-row')!.getBoundingClientRect().top - last;
      });
      expect(gap, 'space between the last check and Next flag').toBeLessThanOrEqual(16);
      await expect(page.locator('#next')).toBeInViewport();
    }
    expect(problems).toEqual([]);
  });
});

test.describe('equal boxes in the other games', () => {
  test('Fact or Fib: the three statements are one size', async ({ page, problems }) => {
    await page.goto('/games/fact-or-fib');
    await expect(page.locator('.claim')).toHaveCount(3);
    const s = await sizes(page, '.claim');
    expectSame(s.map((c) => c.h), 'statement heights');
    expectSame(s.map((c) => c.w), 'statement widths');
    expect(problems).toEqual([]);
  });

  test('Country Craft: the eight categories are one size, before and after a pick', async ({ page, problems }) => {
    await page.goto('/games/country-craft');
    await expect(page.locator('#cats .cc-cat')).toHaveCount(8);
    expectSame((await sizes(page, '#cats .cc-cat')).map((c) => c.h), 'category heights');
    await page.locator('#cats .cc-cat').first().click();
    await expect(page.locator('#cats .cc-cat.is-mine')).toHaveCount(1);
    const s = await sizes(page, '#cats .cc-cat');
    expectSame(s.map((c) => c.h), 'category heights after a pick');
    expectSame(s.map((c) => c.w), 'category widths after a pick');
    expect(problems).toEqual([]);
  });

  test('Mystery Passport: the six stamps stay one size as clues open', async ({ page, problems }) => {
    await page.goto('/games/mystery-passport');
    await expect(page.locator('.stamp-slot')).toHaveCount(6);
    for (let k = 0; k < 2; k++) {
      await page.locator('.stamp-slot.is-locked').first().click();
      await page.waitForTimeout(150);
    }
    await page.locator('#guess-input').blur();
    const s = await sizes(page, '.stamp-slot');
    expectSame(s.map((c) => c.h), 'stamp heights');
    expectSame(s.map((c) => c.w), 'stamp widths');
    expect(problems).toEqual([]);
  });

  test('Outline Drop: the four outlines are one size', async ({ page, problems }) => {
    await page.goto('/games/outline-sketch');
    await expect(page.locator('.od-option')).toHaveCount(4);
    const s = await sizes(page, '.od-option');
    expectSame(s.map((c) => c.h), 'outline heights');
    expectSame(s.map((c) => c.w), 'outline widths');
    expect(problems).toEqual([]);
  });

  test('Countrygories: the countries you name sit in equal boxes', async ({ page, problems }) => {
    // The round's 30-second clock stands still, so a slow page can't run it out mid-test.
    await page.clock.install();
    await page.goto('/games/countrygories');
    await expect(page.locator('#topic')).not.toHaveText('Loading');
    // Any answer the round accepts will do: try names until three are in the list.
    await page.getByRole('button', { name: 'Start' }).click();
    const input = page.locator('#guess-input');
    await expect(input).toBeEditable();
    for (const n of ['Egypt', 'France', 'Brazil', 'India', 'China', 'United States', 'Germany', 'Nigeria', 'Saudi Arabia', 'Spain', 'Japan', 'Mexico', 'Russia', 'Kenya', 'Peru', 'Chile', 'Italy', 'Canada', 'Australia', 'Argentina']) {
      if ((await page.locator('#found li').count()) >= 3) break;
      await input.fill(n);
      await input.press('Enter');
      await page.waitForTimeout(80);
    }
    const s = await sizes(page, '#found li');
    test.skip(s.length < 2, "today's topic took none of the test names");
    expectSame(s.map((c) => c.h), 'answer heights');
    expectSame(s.map((c) => c.w), 'answer widths');
    expect(problems).toEqual([]);
  });
});
