// The landing magnet (scroll snap at the edge of the first screen only), the countries-trotted
// section on Profile, and your own places drawn on the home globe.
// /api/account is a fake server (tests/fake-account.ts); nothing real is touched.
import type { Page } from '@playwright/test';
import { test, expect, expectNoSidewaysScroll } from './helpers';
import { fakeAccount, callsTo } from './fake-account';

const signedOut = (page: Page) =>
  page.route('**/api/account**', (route) => route.fulfill({ json: route.request().url().includes('a=daily') ? { accounts: true, hist: {} } : { signedIn: false } }));
const scrollTo = (page: Page, top: number) => page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' as ScrollBehavior }), top);
const scrollY = (page: Page) => page.evaluate(() => Math.round(window.scrollY));
/** Where Today comes to rest: its top just under the sticky header. */
const todayRest = (page: Page) =>
  page.evaluate(() => Math.round(document.getElementById('today')!.getBoundingClientRect().top + window.scrollY - document.querySelector('.site-header')!.getBoundingClientRect().height));

test.describe('landing magnet', () => {
  test('only the top of the page and the start of Today are snap points', async ({ page, problems }) => {
    await signedOut(page);
    await page.goto('/');
    await expect(page.locator('#globe .globe-land')).toHaveAttribute('d', /M/);
    // "y" alone is "y proximity" (proximity is the default strictness).
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollSnapType)).toMatch(/^y( proximity)?$/);
    const snapping = await page.evaluate(() =>
      [...document.querySelectorAll('body *')].filter((e) => !['none', ''].includes(getComputedStyle(e).scrollSnapAlign)).map((e) => e.id || e.className),
    );
    expect(snapping).toEqual(['hero wrap', 'today']);
    expect(problems).toEqual([]);
  });

  test('a small nudge settles back on the globe; the game list below scrolls freely', async ({ page, problems }) => {
    await signedOut(page);
    await page.goto('/');
    await expect(page.locator('#departures .route')).toHaveCount(9);
    const rest = await todayRest(page);
    await scrollTo(page, 60);
    await expect.poll(() => scrollY(page)).toBe(0);
    // Once on Today and below: nothing pulls the page anywhere, not back up and not toward the footer.
    const max = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
    // (The last few pixels above the very end may settle onto the end; that's the browser, not the magnet.)
    for (const target of [rest + 60, rest + 360, Math.round((rest + 360 + max) / 2)].filter((t) => t <= max - 120)) {
      await scrollTo(page, target);
      await page.waitForTimeout(400);
      expect(Math.abs((await scrollY(page)) - target)).toBeLessThanOrEqual(2);
    }
    expect(problems).toEqual([]);
  });

  test('a deliberate scroll glides on to the start of Today', async ({ page, problems }) => {
    await signedOut(page);
    await page.goto('/');
    await expect(page.locator('#departures .route')).toHaveCount(9);
    const rest = await todayRest(page);
    await scrollTo(page, rest - 100);
    await expect.poll(() => scrollY(page)).toBe(rest);
    expect(problems).toEqual([]);
  });

  test('the Today link lands under the header, and reduced motion turns the magnet off', async ({ page, problems }) => {
    await signedOut(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/#today');
    await expect(page.locator('#departures .route')).toHaveCount(9);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollSnapType)).toBe('none');
    await page.evaluate(() => document.getElementById('today')!.scrollIntoView());
    const header = await page.locator('.site-header').boundingBox();
    const today = await page.locator('#today').boundingBox();
    expect(Math.abs(today!.y - header!.height)).toBeLessThanOrEqual(2);
    expect(problems).toEqual([]);
  });
});

test.describe('countries trotted', () => {
  const thirty = ['fr', 'jp', 'it', 'es', 'de', 'gb', 'us', 'ca', 'mx', 'br', 'ar', 'pe', 'cl', 'za', 'ke', 'eg', 'ma', 'in', 'th', 'vn', 'id', 'au', 'nz', 'cn', 'kr', 'tr', 'gr', 'pt', 'ie', 'is'];

  test('a centred count and flags with names, favourite first and starred, no pills', async ({ page, problems }) => {
    await fakeAccount(page, { profile: { username: 'map_nerd', display: null, fact: null, fav: 'jp', countries: ['it', 'jp', 'fr'] } });
    await page.goto('/account');
    const sec = page.locator('.pf-places');
    await expect(sec.locator('.pl-count')).toHaveText('3 countries');
    await expect(sec.locator('.pl-cap')).toHaveText('2% of the world');
    await expect(sec.getByRole('list', { name: 'Countries trotted' }).locator('.pl-name')).toHaveText(['Japan', 'France', 'Italy']);
    await expect(sec.locator('.pl-item').first()).toHaveClass(/is-fav/);
    await expect(sec.locator('.pl-item').first()).toContainText('Japan, favourite');
    await expect(page.locator('.chip, .chips')).toHaveCount(0);
    // Centred: the count, the row of flags and the edit button share the section's middle.
    const mid = async (sel: string) => {
      const b = (await page.locator(sel).first().boundingBox())!;
      return b.x + b.width / 2;
    };
    const centre = await mid('.pf-places');
    for (const sel of ['.pl-count', '.pf-places-edit', '.pf-eyebrow']) expect(Math.abs((await mid(sel)) - centre)).toBeLessThanOrEqual(2);
    const items = await sec.locator('.pl-item').evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ l: r.left, r: r.right })));
    const box = (await sec.boundingBox())!;
    expect(Math.abs(items[0].l - box.x - (box.x + box.width - items[items.length - 1].r))).toBeLessThanOrEqual(2);
    await expectNoSidewaysScroll(page);
    expect(problems).toEqual([]);
  });

  test('long lists show the first rows and a Show all button', async ({ page, problems }) => {
    await fakeAccount(page, { profile: { username: 'map_nerd', display: null, fact: null, fav: 'pt', countries: thirty } });
    await page.goto('/account');
    const items = page.locator('.pl-item');
    await expect(items).toHaveCount(30);
    await expect(page.locator('.pl-item:visible')).toHaveCount(12);
    const more = page.getByRole('button', { name: 'Show all 30' });
    await expect(more).toHaveAttribute('aria-expanded', 'false');
    await more.click();
    await expect(page.locator('.pl-item:visible')).toHaveCount(30);
    await page.getByRole('button', { name: 'Show fewer' }).click();
    await expect(page.locator('.pl-item:visible')).toHaveCount(12);
    await expect(items.first()).toContainText('Portugal');
    await expectNoSidewaysScroll(page);
    expect(problems).toEqual([]);
  });

  test('editing still works from the keyboard', async ({ page, problems }, info) => {
    test.skip(info.project.name !== 'laptop', 'keyboard test');
    const fake = await fakeAccount(page, { profile: { username: 'map_nerd', display: null, fact: null, fav: null, countries: ['fr'] } });
    await page.goto('/account');
    const edit = page.getByRole('button', { name: 'Edit countries trotted' });
    await expect(edit).toHaveText('Edit countries');
    await edit.focus();
    await page.keyboard.press('Enter');
    const sheet = page.getByRole('dialog', { name: 'Countries trotted' });
    await expect(sheet).toBeVisible();
    await sheet.getByRole('searchbox', { name: 'Search countries' }).fill('kenya');
    await page.keyboard.press('Enter'); // the only match is ticked
    await expect(sheet.getByRole('button', { name: 'Kenya' })).toHaveAttribute('aria-pressed', 'true');
    await sheet.getByRole('button', { name: 'Done' }).focus();
    await page.keyboard.press('Enter');
    await expect(sheet).toBeHidden();
    expect(callsTo(fake, 'setProfile').map((c) => c.body)).toEqual([{ countries: ['fr', 'ke'] }]);
    await expect(page.locator('.pl-name')).toHaveText(['France', 'Kenya']);
    await expect(page.locator('.pl-count')).toHaveText('2 countries');
    expect(problems).toEqual([]);
  });
});

test.describe('your places on the globe', () => {
  test('signed in with places: visited shading, station dots, route lines and a pin on the favourite', async ({ page, problems }) => {
    await fakeAccount(page, { profile: { username: 'map_nerd', display: null, fact: null, fav: 'jp', countries: ['fr', 'it', 'br', 'jp', 'mt'] } });
    await page.goto('/');
    const globe = page.locator('#globe');
    await expect(globe).toHaveAttribute('data-mine-visited', '5');
    await expect(globe).toHaveAttribute('data-mine-fav', 'jp');
    await expect(globe).toHaveAttribute('data-mine-routes', '4');
    await expect(globe.locator('.globe-pin')).toHaveCount(1);
    await expect(globe.locator('.globe-me-arc')).toHaveCount(4);
    // France, Italy, Brazil on the route, plus Malta (too small to shade) as a dot.
    await expect(globe.locator('.globe-station')).toHaveCount(4);
    await expect(globe.locator('.globe-mine')).toHaveAttribute('d', /M/, { timeout: 5000 });
    // The decorative routes step aside for yours.
    await expect(globe.locator('.globe-arc:not(.globe-me-arc)').first()).toHaveAttribute('display', 'none');
    expect(problems).toEqual([]);
  });

  test('only a favourite: a pin, and the usual decorative routes stay', async ({ page, problems }) => {
    await fakeAccount(page, { profile: { username: 'map_nerd', display: null, fact: null, fav: 'nz', countries: [] } });
    await page.goto('/');
    const globe = page.locator('#globe');
    await expect(globe).toHaveAttribute('data-mine-fav', 'nz');
    await expect(globe).toHaveAttribute('data-mine-routes', '0');
    await expect(globe.locator('.globe-pin')).toHaveCount(1);
    await expect(globe.locator('.globe-arc:not(.globe-me-arc)').first()).not.toHaveAttribute('display', 'none');
    expect(problems).toEqual([]);
  });

  test('signed out: the globe is unchanged', async ({ page, problems }) => {
    await signedOut(page);
    await page.goto('/');
    const globe = page.locator('#globe');
    await expect(globe.locator('.globe-land')).toHaveAttribute('d', /M/);
    await page.waitForTimeout(500);
    await expect(globe).not.toHaveAttribute('data-mine-visited');
    await expect(globe).not.toHaveAttribute('data-mine-fav');
    await expect(globe.locator('.globe-me > *')).toHaveCount(0);
    await expect(globe.locator('.globe-mine')).not.toHaveAttribute('d');
    await expect(globe.locator('.globe-arc')).toHaveCount(7);
    expect(problems).toEqual([]);
  });

  test('signed in with an empty profile: the globe is unchanged', async ({ page, problems }) => {
    const fake = await fakeAccount(page, { profile: { username: 'map_nerd', display: null, fact: null, fav: null, countries: [] } });
    await page.goto('/');
    const globe = page.locator('#globe');
    await expect.poll(() => callsTo(fake, 'me').length).toBeGreaterThan(0);
    await page.waitForTimeout(500);
    await expect(globe).not.toHaveAttribute('data-mine-visited');
    await expect(globe.locator('.globe-me > *')).toHaveCount(0);
    expect(problems).toEqual([]);
  });
});
