// Small fixes from content/quality/minor-fixes.md, each kept fixed by a test here.
import { test, expect } from './helpers';

test('Flag Forge tool tabs are full tabs on phones and plain groups on laptops', async ({ page, problems }) => {
  await page.goto('/games/flag-forge');
  const tabs = page.locator('#tool-tabs [role="tab"]');
  await expect(tabs).toHaveCount(3);
  const phone = await page.locator('#tool-tabs').isVisible();
  for (const name of ['layout', 'colours', 'symbol']) {
    const tab = page.locator(`#tab-${name}`);
    const panel = page.locator(`#tool-${name}`);
    await expect(tab).toHaveAttribute('aria-controls', `tool-${name}`);
    if (phone) {
      await expect(panel).toHaveAttribute('role', 'tabpanel');
      await expect(panel).toHaveAttribute('aria-labelledby', `tab-${name}`);
    } else {
      // All three tools are on screen at once, so they are not announced as tab panels.
      await expect(panel).not.toHaveAttribute('role', 'tabpanel');
    }
  }
  if (phone) {
    // One tab stop: only the selected tab is in the Tab order, and arrows move the selection.
    await expect(page.locator('#tab-layout')).toHaveAttribute('tabindex', '0');
    await expect(page.locator('#tab-colours')).toHaveAttribute('tabindex', '-1');
    await page.locator('#tab-layout').focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#tab-colours')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#tab-colours')).toHaveAttribute('tabindex', '0');
    await expect(page.locator('#tab-colours')).toBeFocused();
    await expect(page.locator('#tool-colours')).toBeVisible();
    await expect(page.locator('#tool-layout')).toBeHidden();
  }
  expect(problems).toEqual([]);
});

test('How to play still opens and closes where dialog.showModal() is missing', async ({ page, problems }) => {
  await page.addInitScript(() => {
    // As on iPhones before iOS 15.4.
    delete (HTMLDialogElement.prototype as Partial<HTMLDialogElement>).showModal;
  });
  await page.goto('/games/flag-forge');
  const sheet = page.locator('dialog.howto-sheet');
  await expect(sheet).toBeHidden();
  await page.locator('.game-help').click();
  await expect(sheet).toBeVisible();
  await expect(sheet.locator('h2')).toHaveText('How to play');
  await sheet.locator('.gsheet-close').click();
  await expect(sheet).toBeHidden();
  // Let's play and Escape close it too.
  await page.locator('.game-help').click();
  await expect(sheet).toBeVisible();
  await sheet.locator('.gsheet-go').click();
  await expect(sheet).toBeHidden();
  // A tap outside the sheet closes it and never reaches the game underneath.
  await page.locator('.game-help').click();
  await expect(sheet).toBeVisible();
  const before = await page.locator('#tools').getAttribute('data-tab');
  // Let the sheet finish sliding up, then tap the game above it: on a laptop the Symbol tab if it
  // is clear of the sheet, otherwise the middle of the game showing above the sheet's top edge.
  await sheet.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
  const spot = await page.evaluate(() => {
    const clear = (x: number, y: number) => !document.elementFromPoint(x, y)?.closest('dialog, button, a');
    const t = document.querySelector('#tab-symbol')?.getBoundingClientRect();
    if (t && t.width && !document.elementFromPoint(t.x + t.width / 2, t.y + t.height / 2)?.closest('dialog')) return { x: t.x + t.width / 2, y: t.y + t.height / 2 };
    // Phones: the sheet covers the tabs, so tap the game showing above the sheet.
    const top = document.querySelector('dialog.howto-sheet')!.getBoundingClientRect().top;
    const head = document.querySelector('.site-header')?.getBoundingClientRect().bottom ?? 0;
    for (let y = top - 12; y > head; y -= 12) if (clear(innerWidth / 2, y)) return { x: innerWidth / 2, y };
    return { x: 5, y: top - 5 };
  });
  await page.mouse.click(spot.x, spot.y);
  await expect(sheet).toBeHidden();
  await expect(page.locator('#tools')).toHaveAttribute('data-tab', before ?? 'layout');
  // Opened from the keyboard, Escape closes it and hands focus back to the button.
  await page.locator('.game-help').focus();
  await page.keyboard.press('Enter');
  await expect(sheet).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(page.locator('.game-help')).toBeFocused();
  expect(problems).toEqual([]);
});

/**
 * A stand-in for iOS's window.visualViewport: window.__kb(h) shrinks it to h pixels as the keyboard
 * would (and fires resize), window.__kb(null) puts it back. With touch set, the page also reports a
 * coarse pointer and no webdriver, so src/shared/fit.ts takes the path real phones take.
 */
async function fakeKeyboard(page: import('@playwright/test').Page, touch = false) {
  await page.addInitScript((touch) => {
    const vv = new EventTarget() as EventTarget & Record<string, number>;
    let h: number | null = null;
    Object.defineProperties(vv, {
      height: { get: () => h ?? window.innerHeight },
      width: { get: () => window.innerWidth },
      offsetTop: { value: 0 },
      offsetLeft: { value: 0 },
      pageTop: { get: () => window.scrollY },
      pageLeft: { value: 0 },
      scale: { value: 1 },
    });
    Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => vv });
    (window as unknown as { __kb: (px: number | null) => void }).__kb = (px) => {
      h = px;
      vv.dispatchEvent(new Event('resize'));
    };
    if (touch) {
      Object.defineProperty(Navigator.prototype, 'webdriver', { configurable: true, get: () => false });
      const real = window.matchMedia.bind(window);
      window.matchMedia = (q: string) => {
        if (q.replace(/\s/g, '') !== '(pointer:coarse)') return real(q);
        const mql = real('all');
        Object.defineProperty(mql, 'matches', { value: true });
        Object.defineProperty(mql, 'media', { value: q });
        return mql;
      };
    }
  }, touch);
}

async function startCountrygories(page: import('@playwright/test').Page) {
  await page.goto('/games/countrygories?nohowto');
  const start = page.getByRole('button', { name: /^(Start|Play|Begin)/ });
  const box = page.locator('#guess-input');
  await expect(async () => {
    if (await start.first().isVisible()) await start.first().click();
    await expect(box).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  return box;
}

test.describe('phones with the keyboard up', () => {
  test.skip(({ isMobile }) => !isMobile, 'phones only');

  test('Countrygories on an iPhone SE: suggestions open below the box, under the topic and clock', async ({ page, problems }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await fakeKeyboard(page);
    const box = await startCountrygories(page);
    await box.focus();
    // A 300px strip above the keyboard, as on an iPhone SE: too little room below for three rows.
    const strip = await page.evaluate(() => {
      const h = Math.round(window.innerHeight * 0.45);
      (window as unknown as { __kb: (px: number) => void }).__kb(h);
      return h;
    });
    await expect(page.locator('html')).toHaveClass(/\bkb-open\b/);
    await box.pressSequentially('a');
    const list = page.locator('#guess-list');
    await expect(list).toBeVisible();
    await expect(list).toHaveAttribute('data-side', 'below');
    const b = (await box.boundingBox())!;
    const l = (await list.boundingBox())!;
    expect(l.y).toBeGreaterThanOrEqual(b.y + b.height);
    expect(l.y + l.height).toBeLessThanOrEqual(strip + 1);
    for (const sel of ['#topic', '#clock']) {
      const r = (await page.locator(sel).boundingBox())!;
      expect(r.y + r.height, `${sel} clear of the suggestions`).toBeLessThanOrEqual(l.y);
      expect(r.y, `${sel} on screen`).toBeGreaterThanOrEqual(0);
    }
    expect(problems).toEqual([]);
  });

  test('fit.ts turns kb-open on when the guess box has focus and off when it loses it', async ({ page, problems }) => {
    await fakeKeyboard(page, true);
    const box = await startCountrygories(page);
    const html = page.locator('html');
    // Start focuses the box itself; with no keyboard reported, fit.ts undoes the compact layout.
    await box.blur();
    await expect(html).not.toHaveClass(/\bkb-open\b/);
    // A touch phone: compact at once on focus, before the keyboard has reported its height. Then the
    // keyboard arrives (within fit.ts's 900ms wait) and --vvh follows the visible strip.
    const seen = await page.evaluate(() => {
      const root = document.documentElement;
      (document.getElementById('guess-input') as HTMLInputElement).focus();
      const onFocus = { open: root.classList.contains('kb-open'), vvh: root.style.getPropertyValue('--vvh') };
      const h = Math.round(window.innerHeight * 0.55);
      (window as unknown as { __kb: (px: number) => void }).__kb(h);
      return { ...onFocus, h };
    });
    expect(seen.open, 'kb-open on focus').toBe(true);
    expect(seen.vvh).toMatch(/^\d+px$/);
    await expect.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--vvh'))).toBe(`${seen.h}px`);
    // Still open after the 900ms check, because the keyboard is up.
    await page.waitForTimeout(1100);
    await expect(html).toHaveClass(/\bkb-open\b/);
    // Focus leaves the box: the layout goes back.
    await box.blur();
    await expect(html).not.toHaveClass(/\bkb-open\b/);
    await expect.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--vvh'))).toBe('');
    expect(problems).toEqual([]);
  });
});

// Each game's buttons wait in the page, disabled, until the day's puzzle is in, so an early tap is never lost.
const waitingButtons: Record<string, string[]> = {
  'fact-or-fib': ['#hint'],
  'flag-forge': ['#hint', '#reset', '#submit', '#tab-layout', '#tab-colours', '#tab-symbol'],
  'globe-links': ['#hint', '#shuffle', '#hard-toggle'],
  'mystery-passport': ['#hint', '#guess-input', '#guess-btn'],
  'outline-sketch': ['#hint'],
  'rank-the-world': ['#hint', '#lock'],
};
for (const [game, ids] of Object.entries(waitingButtons)) {
  test(`${game}: buttons wait for the day's puzzle, then turn on`, async ({ page, problems }) => {
    // Hold the day's puzzle back, as on a slow connection.
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    await page.route(new RegExp(`/data/${game}/\\d+\\.json`), async (route) => {
      await held;
      await route.continue();
    });
    await page.goto(`/games/${game}`);
    for (const id of ids) await expect(page.locator(id)).toBeDisabled();
    release();
    for (const id of ids) await expect(page.locator(id)).toBeEnabled();
    expect(problems).toEqual([]);
  });
}
