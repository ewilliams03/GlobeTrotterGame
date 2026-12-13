// Moving around: back from a game always lands on home (never the last game), game-to-game links
// don't stack up in the history, a sideways swipe on Friends | Play | Profile moves one tab in the
// tab bar's order, and on a phone the keyboard is part of a game's layout.
import type { Page } from '@playwright/test';
import { test, expect } from './helpers';

/** The way home in a game's top bar: the arrow on a phone, the logo on a laptop. */
const home = (page: Page) => page.locator('.site-header a[href="/"]:visible').first();
const path = (page: Page) => new URL(page.url()).pathname.replace(/\/$/, '') || '/';

/** Clicks a same-site link the way a player would, without needing one on the page. */
const follow = (page: Page, href: string) =>
  page.evaluate((h) => {
    const a = Object.assign(document.createElement('a'), { href: h, textContent: 'go' });
    document.body.append(a);
    a.click();
  }, href);

test('back from a game reached from another game lands on home, not the last game', async ({ page, problems }) => {
  await page.goto('/');
  await follow(page, '/games/flag-dash');
  await expect.poll(() => path(page)).toBe('/games/flag-dash');
  // The game-to-game link is handled once the page's code has run; a person can't tap that fast.
  await page.waitForLoadState('load');
  await follow(page, '/games/countrygories');
  await expect.poll(() => path(page)).toBe('/games/countrygories');
  await page.goBack();
  await expect.poll(() => path(page)).toBe('/');
  expect(problems).toEqual([]);
});

test('the All games arrow steps back to home instead of stacking another home page', async ({ page, problems }) => {
  await page.goto('/');
  await follow(page, '/games/mystery-passport');
  await expect.poll(() => path(page)).toBe('/games/mystery-passport');
  await page.waitForLoadState('load');
  const before = await page.evaluate(() => history.length);
  await home(page).click();
  await expect.poll(() => path(page)).toBe('/');
  expect(await page.evaluate(() => history.length)).toBe(before);
  expect(problems).toEqual([]);
});

test('a game opened straight from a link goes home on the arrow', async ({ page, problems }) => {
  await page.goto('/games/flag-dash');
  await home(page).click();
  await expect.poll(() => path(page)).toBe('/');
  expect(problems).toEqual([]);
});

/** A one-finger sideways swipe across the middle of the screen. */
async function swipe(page: Page, dx: number) {
  await page.evaluate((dx) => {
    const x0 = window.innerWidth / 2 - dx / 2;
    // Start on page content, not on a text box (a swipe that starts in a field is left alone on
    // purpose, and the live Profile page has its email box near the middle once it loads).
    const field = (el: Element | null) => !!el?.closest('input, textarea, select');
    const y = [0.6, 0.45, 0.75, 0.3, 0.85].map((f) => Math.round(window.innerHeight * f)).find((y) => !field(document.elementFromPoint(x0, y)))!;
    const target = document.elementFromPoint(x0, y) ?? document.body;
    // WebKit won't build Touch objects from script, so these are plain events shaped like touches.
    const fire = (type: string, x: number) => {
      const t = { identifier: 1, target, clientX: x, clientY: y };
      const list = type === 'touchend' ? [] : [t];
      const ev = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperties(ev, { touches: { value: list }, targetTouches: { value: list }, changedTouches: { value: [t] } });
      target.dispatchEvent(ev);
    };
    fire('touchstart', x0);
    fire('touchmove', x0 + dx / 2);
    fire('touchend', x0 + dx);
  }, dx);
}

test.describe('tab swipes', () => {
  test.skip(({ isMobile }) => !isMobile, 'touch only');

  test('swipe left goes Friends to Play to Profile; swipe right comes back', async ({ page }) => {
    await page.goto('/friends');
    await swipe(page, -160);
    await expect.poll(() => path(page)).toBe('/');
    await page.waitForLoadState();
    await swipe(page, -160);
    await expect.poll(() => path(page)).toBe('/account');
    await page.waitForLoadState();
    await swipe(page, -160); // Profile is the last tab: nothing further
    await page.waitForTimeout(400);
    expect(path(page)).toBe('/account');
    await swipe(page, 160);
    await expect.poll(() => path(page)).toBe('/');
  });

  test('the page follows the finger, springs back on a short drag, and tab taps remember the direction', async ({ page, problems }) => {
    await page.goto('/');
    const transform = () => page.evaluate(() => document.querySelector('main')!.style.transform);
    // Start a drag and hold it: the page moves with the finger.
    await page.evaluate(() => {
      const y = Math.round(window.innerHeight * 0.6);
      const x0 = window.innerWidth / 2;
      const target = document.elementFromPoint(x0, y) ?? document.body;
      const fire = (type: string, x: number) => {
        const t = { identifier: 1, target, clientX: x, clientY: y };
        const list = type === 'touchend' ? [] : [t];
        const ev = new Event(type, { bubbles: true, cancelable: true });
        Object.defineProperties(ev, { touches: { value: list }, targetTouches: { value: list }, changedTouches: { value: [t] } });
        target.dispatchEvent(ev);
      };
      fire('touchstart', x0);
      fire('touchmove', x0 - 20);
      fire('touchmove', x0 - 50);
      (window as unknown as { endDrag: () => void }).endDrag = () => fire('touchend', x0 - 50);
    });
    expect(await transform()).toMatch(/^translateX\(-50(\.0)?px\)$/);
    // Let go before a third of the screen, slowly: it settles back and stays on this tab.
    await page.waitForTimeout(950);
    await page.evaluate(() => (window as unknown as { endDrag: () => void }).endDrag());
    expect(await transform()).toBe('');
    await page.waitForTimeout(300);
    expect(path(page)).toBe('/');
    // A tap on the tab bar marks which side the next tab slides in from.
    const dir = await page.evaluate(() => {
      let seen: string | null = null;
      document.addEventListener('click', (e) => {
        seen = sessionStorage.getItem('gg-tab-in');
        e.preventDefault();
      });
      document.querySelector<HTMLAnchorElement>('.tabbar a[href="/account"]')!.click();
      const right = seen;
      document.querySelector<HTMLAnchorElement>('.tabbar a[href="/friends"]')!.click();
      return [right, seen];
    });
    expect(dir).toEqual(['next', 'prev']);
    expect(problems).toEqual([]);
  });

  test('a swipe inside a game does nothing', async ({ page }) => {
    await page.goto('/games/fact-or-fib');
    await swipe(page, -160);
    await page.waitForTimeout(400);
    expect(path(page)).toBe('/games/fact-or-fib');
  });
});

test.describe('keyboard in the layout', () => {
  test.skip(({ isMobile }) => !isMobile, 'phones only');

  for (const game of ['mystery-passport', 'countrygories', 'flag-dash']) {
    test(`${game}: with the keyboard up, the box and its button stay above it`, async ({ page, problems }) => {
      await page.goto(`/games/${game}`);
      const start = page.getByRole('button', { name: /^(Start|Play|Begin)/ });
      const box = page.locator('#guess-input');
      // Start does nothing until the day's puzzle has loaded (slower on the live site): tap again until the box shows.
      await expect(async () => {
        if (await start.first().isVisible()) await start.first().click();
        await expect(box).toBeVisible({ timeout: 1000 });
      }).toPass({ timeout: 15_000 });
      // What fit.ts does when iOS reports a keyboard covering the lower 45% of the screen.
      const visible = await page.evaluate(() => {
        const h = Math.round(window.innerHeight * 0.55);
        document.documentElement.classList.add('kb-open');
        document.documentElement.style.setProperty('--vvh', `${h}px`);
        document.documentElement.style.setProperty('--vvt', '0px');
        return h;
      });
      const btn = page.locator('.guess .btn:visible').first();
      for (const el of (await btn.count()) ? [box, btn] : [box]) {
        const r = await el.boundingBox();
        expect(r, 'on screen').not.toBeNull();
        expect(r!.y).toBeGreaterThan(0);
        expect(r!.y + r!.height).toBeLessThanOrEqual(visible + 1);
      }
      expect(await page.locator('#guess-input').getAttribute('placeholder')).not.toMatch(/country/i);
      // iPhone offers contacts for a field labelled like a name or a country, and drops its word
      // suggestions with autocorrect off: the label says "Your guess" and suggestions stay on.
      await expect(page.getByLabel('Your guess', { exact: true })).toHaveCount(1);
      await expect(box).toHaveAttribute('autocorrect', 'on');
      await expect(box).toHaveAttribute('autocomplete', 'off');
      expect(problems).toEqual([]);
    });
  }
});
