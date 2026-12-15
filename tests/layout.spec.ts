// The three tabs (Play, Friends, You) and the traveller you can dress up without an account.
import type { Page } from '@playwright/test';
import { test, expect, expectNoSidewaysScroll } from './helpers';
import { flameLevel } from '../src/shared/milestones';

test('Friends, Play and Profile are one tap apart, with Play in the middle on phones', async ({ page, problems }, info) => {
  await page.goto('/');
  const phone = info.project.name === 'iphone';
  const nav = page.locator(phone ? '.tabbar' : '.site-nav');
  await expect(nav.locator('a')).toHaveText(phone ? ['Friends', 'Play', 'Profile'] : ['Play', 'Friends', 'Profile']);
  if (phone) await expect(nav.locator('a.tab-play .tab-play-disc')).toBeVisible();
  await nav.getByRole('link', { name: 'Friends' }).click();
  await expect(page).toHaveURL(/\/friends$/);
  await expect(nav.locator('a[aria-current="page"]')).toHaveText('Friends');
  await nav.getByRole('link', { name: 'Profile' }).click();
  await expect(page).toHaveURL(/\/account$/);
  // About moved to the footer.
  await expect(page.locator('.site-footer').getByRole('link', { name: 'About', exact: true })).toBeVisible();
  expect(problems).toEqual([]);
});

test('the home page lists each game once, with its grade once played', async ({ page, problems }) => {
  await page.goto('/');
  await expect(page.locator('a.route-link')).toHaveCount(9);
  await expect(page.locator('#report-list')).toHaveCount(0);
  await expect(page.locator('#report-me .traveller')).toBeVisible();
  await expectNoSidewaysScroll(page);
  expect(problems).toEqual([]);
});

test('the welcome globe stays at the top of the home page, even for a returning player', async ({ page, problems }) => {
  await page.addInitScript(() => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    localStorage.setItem('gg:acct-days', JSON.stringify([day]));
  });
  await page.goto('/');
  await expect(page.locator('#report-streak')).not.toBeEmpty();
  const order = await page.locator('#main > section').evaluateAll((els) => els.map((e) => e.id || e.className.split(' ')[0]));
  expect(order.slice(0, 2)).toEqual(['hero', 'today']);
  await expect(page.locator('#hero-title')).toBeInViewport();
  await expect(page.locator('#play-now')).toBeInViewport();
  expect(problems).toEqual([]);
});

test('a guest can change their traveller, and it stays', async ({ page, problems }) => {
  // The test server has no API: answer as the live one does for someone signed out.
  await page.route('**/api/account**', (route) => route.fulfill({ json: route.request().url().includes('a=daily') ? { accounts: true, hist: {} } : { signedIn: false } }));
  await page.goto('/account');
  const card = page.locator('.tv-card');
  await card.getByRole('button', { name: 'Change look' }).click();
  await card.getByRole('tab', { name: 'Hat', exact: true }).click();
  await card.getByRole('button', { name: 'Hat: Beanie' }).click();
  await card.getByRole('tab', { name: 'Top colour' }).click();
  await card.getByRole('button', { name: 'Top colour: Green' }).click();
  await card.getByRole('tab', { name: 'Hat', exact: true }).click();
  await expect(card.getByRole('button', { name: 'Hat: Beanie' })).toHaveAttribute('aria-pressed', 'true');
  await expectNoSidewaysScroll(page);
  const look = await card.locator('.tv-face .traveller').getAttribute('data-look');
  expect(look).toMatch(/^.{10}5..4..$/);
  await page.goto('/');
  await expect(page.locator('#report-me .traveller')).toHaveAttribute('data-look', look!);
  expect(problems).toEqual([]);
});

test('the traveller builder: short ginger hair, eyes, glasses and a background, one tab at a time', async ({ page, problems }) => {
  await page.route('**/api/account**', (route) => route.fulfill({ json: route.request().url().includes('a=daily') ? { accounts: true, hist: {} } : { signedIn: false } }));
  await page.goto('/account');
  const card = page.locator('.tv-card');
  await card.getByRole('button', { name: 'Change look' }).click();
  // Hair is open first, and its choices are drawn without a hat so you can see them.
  await expect(card.getByRole('tab', { name: 'Hair', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(card.getByRole('button', { name: 'Hat: Explorer' })).toBeHidden();
  expect(await card.locator('.tv-thumb .traveller').first().getAttribute('data-look')).toMatch(/^.{10}0/);
  // Over a hundred drawings on one page, each with its own clip paths.
  const audit = await flameAudit(page);
  expect(audit.dupes).toBe(0);
  expect(audit.broken).toBe(0);
  await card.getByRole('button', { name: 'Hair: Short' }).click();
  await card.getByRole('tab', { name: 'Hair colour' }).click();
  await card.getByRole('button', { name: 'Hair colour: Ginger' }).click();
  // Arrow keys move between tabs.
  await card.getByRole('tab', { name: 'Hair colour' }).press('ArrowRight');
  await expect(card.getByRole('tab', { name: 'Eyes' })).toBeFocused();
  await card.getByRole('button', { name: 'Eyes: Wink' }).click();
  await card.getByRole('tab', { name: 'Glasses' }).click();
  await card.getByRole('button', { name: 'Glasses: Round' }).click();
  await card.getByRole('tab', { name: 'Background' }).click();
  await card.getByRole('button', { name: 'Background: Mint' }).click();
  await expect(card.locator('.tv-face .traveller')).toHaveAttribute('data-look', /^.242.{3}1.{7}3$/);
  for (const w of [375, 1280]) {
    await page.setViewportSize({ width: w, height: 800 });
    await expectNoSidewaysScroll(page);
  }
  await page.goto('/');
  await expect(page.locator('#report-me .traveller')).toHaveAttribute('data-look', /^.242.{3}1.{7}3$/);
  expect(problems).toEqual([]);
});

test('an old invite link lands on the Friends tab', async ({ page }) => {
  await page.goto('/account?add=AbCdEf1234');
  await expect(page).toHaveURL(/\/friends$/);
});

test("report card: today's grade is the average of today's games, graded on the rounded figure", async ({ page, problems }) => {
  await page.addInitScript(() => {
    const d = new Date();
    const key = `gg:summary:${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    localStorage.setItem(key, JSON.stringify({ 'flag-dash': { pct: 95, grade: 'A+' }, 'globe-links': { pct: 94, grade: 'A' } }));
  });
  await page.goto('/');
  // 94.5 shows as 95%, so it's an A+ (Globetrotter), never "95%" with an A.
  await expect(page.locator('#report-pct')).toContainText('95%');
  await expect(page.locator('#report-letter')).toHaveText('A+');
  await expect(page.locator('#report-overall .report-name')).toHaveText('Globetrotter');
  expect(problems).toEqual([]);
});

test('report card: a big grade name, the score beside the letter, and a big flame with just the number', async ({ page, problems }) => {
  await page.addInitScript(() => {
    const key = (n: number) => {
      const d = new Date();
      d.setDate(d.getDate() - n);
      return `gg:summary:${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };
    for (const n of [1, 2, 3]) localStorage.setItem(key(n), JSON.stringify({ 'flag-dash': { pct: 60, grade: 'C+' } }));
    // Every game done today, Globetrotter (the longest one-word grade name).
    const ids = ['flag-dash', 'globe-links', 'mystery-passport', 'rank-the-world', 'outline-sketch', 'country-craft', 'fact-or-fib', 'countrygories', 'flag-forge'];
    localStorage.setItem(key(0), JSON.stringify(Object.fromEntries(ids.map((id) => [id, { pct: 100, grade: 'A+' }]))));
  });
  await page.goto('/');
  const card = page.locator('#report-overall');
  await expect(card.locator('.report-name')).toHaveText('Globetrotter');
  // No "new games at midnight" and no "4-day streak" in sight: the words are for screen readers only.
  await expect(card).not.toContainText('midnight');
  await expect(page.locator('#report-streak .report-streak-n')).toHaveText('4');
  await expect(page.locator('#report-streak .visually-hidden')).toHaveText('4-day streak');
  await expect(page.locator('.report-streak-n')).toHaveAttribute('aria-hidden', 'true');
  await expect(page.locator('#report-pct')).toContainText('100%');

  const box = async (sel: string) => (await page.locator(sel).first().boundingBox())!;
  const [name, pct, letter, flame, num] = await Promise.all(['.report-name', '#report-pct', '#report-letter', '#report-streak .streak-flame', '.report-streak-n'].map(box));
  // The name is big and stays on one line.
  expect(await page.locator('.report-name').evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(16);
  expect(name.height).toBeLessThan(36);
  // The percent sits right beside the letter, on the same line.
  expect(letter.x - (pct.x + pct.width)).toBeLessThan(14);
  expect(Math.abs(pct.y + pct.height / 2 - (letter.y + letter.height / 2))).toBeLessThan(4);
  // A big flame (twice the old one) with the number next to it.
  expect(flame.height).toBeGreaterThanOrEqual(50);
  expect(num.x).toBeGreaterThan(flame.x + flame.width - 4);
  expect(Math.abs(num.y + num.height / 2 - (flame.y + flame.height / 2))).toBeLessThan(10);
  // The ranking under it shows (it arrives later, after a network call).
  await expect(page.locator('#report-compare')).toBeVisible();
  await expect(page.locator('#report-compare')).toContainText(/Top \d+% of players/);
  expect(problems).toEqual([]);
});

test('report card on the narrowest phone: a long grade name and a long streak never run into the score', async ({ page, problems }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(() => {
    const key = (n: number) => {
      const d = new Date();
      d.setDate(d.getDate() - n);
      return `gg:summary:${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };
    for (let n = 1; n <= 120; n++) localStorage.setItem(key(n), JSON.stringify({ 'flag-dash': { pct: 60, grade: 'C+' } }));
    localStorage.setItem(key(0), JSON.stringify({ 'flag-dash': { pct: 100, grade: 'A+' } }));
  });
  await page.goto('/');
  await expect(page.locator('.report-name')).toHaveText('Globetrotter');
  await expect(page.locator('.report-streak-n')).toHaveText('121');
  const name = (await page.locator('.report-name').boundingBox())!;
  const pct = (await page.locator('#report-pct').boundingBox())!;
  const card = (await page.locator('#report-overall').boundingBox())!;
  const letter = (await page.locator('#report-letter').boundingBox())!;
  // The name ends before the score starts, stays on one line, and nothing spills out of the card.
  const nameWidth = await page.locator('.report-name').evaluate((e) => {
    const r = document.createRange();
    r.selectNodeContents(e);
    return r.getBoundingClientRect().right;
  });
  expect(nameWidth).toBeLessThanOrEqual(pct.x);
  expect(name.height).toBeLessThan(30);
  expect(letter.x + letter.width).toBeLessThanOrEqual(card.x + card.width);
  await expect(page.locator('#report-compare')).toBeVisible();
  expect(problems).toEqual([]);
});

test('the streak flame grows at each milestone', async ({ page }) => {
  expect([0, 1, 2, 3, 7, 14, 30, 100, 500].map(flameLevel)).toEqual([0, 1, 1, 2, 3, 4, 5, 6, 6]);
  await page.addInitScript(() => {
    const days = Array.from({ length: 7 }, (_, i) => {
      const d = new Date();
      d.setDate(d.getDate() - i - 1);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    });
    localStorage.setItem('gg:acct-days', JSON.stringify(days));
  });
  await page.goto('/');
  await expect(page.locator('#report-streak')).toContainText('7-day streak');
  await expect(page.locator('#report-streak .streak-flame')).toHaveAttribute('data-level', '3');
});

/** A signed-in account API that records what gets uploaded. */
async function account(page: Page, state: { signedIn: boolean; avatar: string | null; saved: string[]; failSave?: boolean }) {
  await page.route('**/api/account**', async (route) => {
    const a = new URL(route.request().url()).searchParams.get('a');
    if (a === 'daily') return route.fulfill({ json: { accounts: true, hist: {} } });
    if (a === 'me') return route.fulfill({ json: state.signedIn ? { signedIn: true, email: 'player@example.com', passkeys: 0, avatar: state.avatar } : { signedIn: false } });
    if (a === 'logout') state.signedIn = false;
    if (a === 'avatar') {
      if (state.failSave) return route.fulfill({ status: 500, json: { error: 'no' } });
      state.avatar = String(route.request().postDataJSON().avatar);
      state.saved.push(state.avatar);
    }
    return route.fulfill({ json: a === 'history' ? { scores: [] } : { ok: true } });
  });
}

test('signing out takes your traveller with you, so the next account does not get it', async ({ page }) => {
  const state = { signedIn: true, avatar: '1013' as string | null, saved: [] as string[] };
  await account(page, state);
  await page.goto('/account');
  // An old four-digit look (light skin, short dark hair, explorer hat, pink jacket) still shows.
  await expect(page.locator('.tv-face .traveller')).toHaveAttribute('data-look', '2210000000103770');
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('link', { name: /^Sign in/ })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('gg:avatar'))).toBeNull();
  // Someone with no traveller yet signs in on the same device.
  Object.assign(state, { signedIn: true, avatar: null });
  await page.goto('/account');
  await expect(page.locator('h1')).toHaveText('Your profile');
  expect(state.saved).toEqual([]);
});

test('a look saved before the redraw still shows, as the nearest new look', async ({ page }) => {
  // Eight characters, as saved in early December 2026: short dark hair, explorer hat, orange jacket.
  const state = { signedIn: true, avatar: '22100100' as string | null, saved: [] as string[] };
  await account(page, state);
  await page.goto('/account');
  await expect(page.locator('.tv-face .traveller')).toHaveAttribute('data-look', '2210000000103270');
  expect(state.saved).toEqual([]);
});

test("a new look that couldn't upload is kept, and uploads next time", async ({ page }) => {
  const state = { signedIn: true, avatar: '1013' as string | null, saved: [] as string[], failSave: true };
  await account(page, state);
  await page.goto('/account');
  await page.getByRole('button', { name: 'Change look' }).click();
  await page.getByRole('tab', { name: 'Hat', exact: true }).click();
  await page.getByRole('button', { name: 'Hat: Beanie' }).click();
  await expect(page.locator('.tv-error')).toContainText("Couldn't save");
  state.failSave = false;
  await page.reload();
  await expect(page.locator('.tv-face .traveller')).toHaveAttribute('data-look', '2210000000503770');
  expect(state.saved).toEqual(['2210000000503770']);
});

/** Six friends at every flame size, and a 30-day streak of your own. */
async function flameServer(page: Page) {
  const day = (o: number) => {
    const d = new Date();
    d.setDate(d.getDate() + o);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const friends = [1, 3, 7, 14, 30, 100].map((s, i) => ({ id: `f-uid-00${i}`, name: `F${s}`, streak: s, sday: day(-1), today: {}, nudgeable: true, nudged: false }));
  await page.route('**/api/account**', (route) => {
    const a = new URL(route.request().url()).searchParams.get('a');
    if (a === 'daily') return route.fulfill({ json: { day: day(0), hist: {}, accounts: true } });
    if (a === 'me') return route.fulfill({ json: { signedIn: true, email: 'p@example.com', passkeys: 0, avatar: '1013' } });
    if (a === 'friends') return route.fulfill({ json: { name: 'me_me', code: 'ABCDEFGH', friends } });
    if (a === 'history') return route.fulfill({ json: { scores: [] } });
    return route.fulfill({ json: { ok: true } });
  });
  await page.addInitScript((days) => localStorage.setItem('gg:acct-days', JSON.stringify(days)), Array.from({ length: 30 }, (_, i) => day(-i - 1)));
}
const flameAudit = (page: Page) =>
  page.evaluate(() => {
    const ids = [...document.querySelectorAll('.streak-flame [id], .traveller [id]')].map((e) => e.id);
    // Every fill or clip that points at a gradient or clip path finds it inside its own drawing.
    const refs = [...document.querySelectorAll('.streak-flame *, .traveller *')].flatMap((e) =>
      ['fill', 'clip-path'].map((a) => e.getAttribute(a)).filter((v): v is string => !!v && v.startsWith('url(')).map((v) => [e, v.slice(5, -1)] as const),
    );
    const broken = refs.filter(([e, id]) => {
      const target = document.getElementById(id);
      return !target || !e.closest('svg')!.contains(target);
    }).length;
    const moving = [...document.querySelectorAll('.streak-flame *')].filter((e) => getComputedStyle(e).animationName !== 'none').length;
    return { marks: document.querySelectorAll('.streak-flame').length, dupes: ids.length - new Set(ids).size, broken, moving };
  });

test('many flames on one page each keep their own colours, and they hold still for reduced motion', async ({ page }) => {
  await flameServer(page);
  await page.goto('/friends');
  await expect(page.locator('.fr-streak .streak-flame')).toHaveCount(7); // six friends and your own row
  const r = await flameAudit(page);
  expect(r.dupes).toBe(0);
  expect(r.broken).toBe(0);
  expect(r.moving).toBeGreaterThan(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect((await flameAudit(page)).moving).toBe(0);
});
