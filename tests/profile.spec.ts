// Profile (/account) and Settings (/settings): the profile header, countries trotted, favourite
// country, the fun-fact bio, and every account and privacy control in Settings.
// /api/account is a fake server (tests/fake-account.ts); nothing real is touched, so this is also
// safe with `npm run test:live`.
import { readFileSync } from 'node:fs';
import { test, expect, expectNoSidewaysScroll } from './helpers';
import { fakeAccount, callsTo, localDay } from './fake-account';

const full = {
  profile: { username: 'map_nerd', display: 'Ethan W', fact: 'Bhutan measures Gross National Happiness.', fav: 'bt', countries: ['fr', 'jp'] },
  scores: [
    { day: localDay(), game: 'flag-dash', pct: 80 },
    { day: localDay(-1), game: 'flag-dash', pct: 70 },
    { day: localDay(-1), game: 'globe-links', pct: 60 },
  ],
};

test.describe('profile', () => {
  test('shows name, @username, fun fact, stats, countries and favourite', async ({ page, problems }) => {
    await fakeAccount(page, full);
    await page.goto('/account');
    await expect(page).toHaveTitle('Profile · Trotle');
    await expect(page.locator('h1')).toHaveText('Ethan W');
    await expect(page.locator('.app-bar')).toContainText('@map_nerd');
    await expect(page.locator('.pf-user')).toHaveText('@map_nerd');
    await expect(page.getByText('Bhutan measures Gross National Happiness.')).toBeVisible();
    const stats = page.locator('.pf-stats > div');
    await expect(stats.nth(1).locator('dd')).toHaveText('3');
    await expect(stats.nth(2).locator('dd')).toHaveText('2');
    await expect(page.locator('.pl-name')).toHaveText(['France', 'Japan']);
    await expect(page.getByRole('button', { name: 'Favourite country: Bhutan. Change' })).toBeVisible();
    // The gear leads to Settings.
    await expect(page.locator('.app-bar').getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/settings');
    await expectNoSidewaysScroll(page);
    expect(problems).toEqual([]);
  });

  test('overall average: the mean of every saved game, with its rank name, beside the other stats', async ({ page, problems }) => {
    // Each case: saved scores, the average shown (graded on the rounded figure) and its rank.
    // The last is the longest pair a player can have, for the layout checks below.
    const cases: [number[], string, string][] = [
      [[95, 88, 77, 60], '80%', 'Explorer'],
      [[95, 94], '95%', 'Globetrotter'], // 94.5 rounds up to 95: A+
      [[20, 31], '26%', 'Tourist'],
      [[94, 94, 93], '94%', 'Global Citizen'], // 93.67
    ];
    for (const [pcts, shown, rank] of cases) {
      await fakeAccount(page, { ...full, scores: pcts.map((pct, i) => ({ day: localDay(-i), game: i % 2 ? 'globe-links' : 'flag-dash', pct })) });
      await page.goto('/account');
      const avg = page.locator('.pf-stats > .pf-avg');
      await expect(avg.locator('dt')).toHaveText('Overall average');
      await expect(avg.locator('.pf-avg-pct')).toHaveText(shown);
      await expect(avg.locator('.pf-rank')).toHaveText(rank);
      // Read out as one phrase: "Overall average: 80% Explorer".
      await expect(avg.locator('dd')).toHaveText(`${shown} ${rank}`);
      await expect(page.locator('.pf-stats > div').nth(1).locator('dd')).toHaveText(String(pcts.length));
    }
    // The three counts stay first, in their usual order, with the average under them beside the avatar.
    await expect(page.locator('.pf-stats dt')).toHaveText(['Day streak', 'Games', 'Countries', 'Overall average']);
    const top = (await page.locator('.pf-top').boundingBox())!;
    const counts = (await page.locator('.pf-stats > div').nth(1).boundingBox())!;
    const avgBox = (await page.locator('.pf-avg').boundingBox())!;
    expect(avgBox.y).toBeGreaterThan(counts.y + counts.height - 1);
    expect(avgBox.y + avgBox.height).toBeLessThanOrEqual(top.y + top.height + 1);
    // "94%" and "Global Citizen" share one line.
    const pctBox = (await page.locator('.pf-avg-pct').boundingBox())!;
    const rankBox = (await page.locator('.pf-rank').boundingBox())!;
    expect(Math.abs(pctBox.y + pctBox.height - (rankBox.y + rankBox.height))).toBeLessThan(6);
    await expectNoSidewaysScroll(page);
    expect(problems).toEqual([]);
  });

  test('overall average: nothing moves when it arrives, even on a narrow or zoomed-in screen', async ({ page, problems }) => {
    const view = page.viewportSize()!;
    for (const width of [view.width, 320, 280]) {
      await page.setViewportSize({ width, height: view.height });
      await fakeAccount(page, { ...full, scores: [{ day: localDay(), game: 'flag-dash', pct: 94 }] });
      // The history is held back until the page has been measured without it, as on a slow connection.
      // (The newest route answers first, so each round's hold passes to that round's fake server.)
      let release = () => {};
      const held = new Promise<void>((r) => (release = r));
      await page.route(
        (url) => url.pathname === '/api/account' && url.searchParams.get('a') === 'history',
        async (route) => {
          await held;
          await route.fallback();
        },
      );
      await page.goto('/account');
      await expect(page.locator('h1')).toHaveText('Ethan W');
      const where = () => page.evaluate(() => ({ dd: document.querySelector('.pf-avg dd')!.textContent, y: document.querySelector('.pf-who')!.getBoundingClientRect().y }));
      const before = await where();
      expect(before.dd).toBe('–');
      release();
      await expect(page.locator('.pf-rank')).toHaveText('Global Citizen');
      expect((await where()).y, `the profile moved at ${width}px`).toBeCloseTo(before.y, 0);
      // Still level with the avatar.
      const top = (await page.locator('.pf-top').boundingBox())!;
      const avg = (await page.locator('.pf-avg').boundingBox())!;
      expect(avg.y + avg.height).toBeLessThanOrEqual(top.y + top.height + 1);
    }
    expect(problems).toEqual([]);
  });

  test('overall average: with no finished games, or no history, it says "–" and gives no rank', async ({ page, problems }) => {
    await fakeAccount(page, { ...full, scores: [] });
    await page.goto('/account');
    const avg = page.locator('.pf-avg');
    await expect(page.locator('.pf-stats > div').nth(1).locator('dd')).toHaveText('0');
    await expect(avg.locator('dd')).toHaveText('–');
    await expect(avg.locator('dt')).toHaveText('Overall average');
    await expect(avg.locator('.pf-rank')).toHaveCount(0);
    await expect(avg).not.toContainText('%');
    await expect(avg).not.toContainText('NaN');
    // The history can't be loaded: still a calm dash, never 0%.
    await page.route(
      (url) => url.pathname === '/api/account' && url.searchParams.get('a') === 'history',
      (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"Down"}' }),
    );
    await page.reload();
    await expect(page.locator('h1')).toHaveText('Ethan W');
    await expect(avg.locator('dd')).toHaveText('–');
    await expect(page.locator('.pf-stats > div').nth(1).locator('dd')).toHaveText('–');
    await expectNoSidewaysScroll(page);
    expect(problems).toEqual([]);
  });

  test('a new profile invites you to fill it in', async ({ page, problems }) => {
    await fakeAccount(page, { profile: { username: null, display: null, fact: null, fav: null, countries: [] } });
    await page.goto('/account');
    await expect(page.locator('h1')).toHaveText('Your profile');
    await expect(page.getByRole('button', { name: 'Choose a username' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add your favourite fun fact' })).toBeVisible();
    await expect(page.getByText('Where have you been?')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Choose your favourite country' })).toBeVisible();
    expect(problems).toEqual([]);
  });

  test('countries trotted: search, tick, untick, Done saves; Cancel saves nothing', async ({ page, problems }) => {
    const fake = await fakeAccount(page, full);
    await page.goto('/account');
    await page.getByRole('button', { name: 'Edit countries trotted' }).click();
    const sheet = page.getByRole('dialog', { name: 'Countries trotted' });
    await expect(sheet).toBeVisible();
    await expect(sheet).toContainText('2 of 193 selected');
    await expect(sheet.getByRole('button', { name: 'Japan' })).toHaveAttribute('aria-pressed', 'true');
    // Cancel throws changes away.
    await sheet.getByRole('button', { name: 'Peru' }).click();
    await sheet.getByRole('button', { name: 'Cancel' }).click();
    await expect(sheet).toBeHidden();
    expect(callsTo(fake, 'setProfile')).toHaveLength(0);

    await page.getByRole('button', { name: 'Edit countries trotted' }).click();
    const search = sheet.getByRole('searchbox', { name: 'Search countries' });
    await search.fill('ital');
    await expect(sheet.getByRole('button', { name: 'Italy' })).toBeVisible();
    await expect(sheet.getByRole('button', { name: 'Japan' })).toBeHidden();
    await sheet.getByRole('button', { name: 'Italy' }).click();
    // Other names work too.
    await search.fill('holland');
    await expect(sheet.getByRole('button', { name: 'Netherlands' })).toBeVisible();
    await search.fill('zzzz');
    await expect(sheet.getByText('No country matches that.')).toBeVisible();
    await search.fill('france');
    await sheet.getByRole('button', { name: 'France' }).click();
    await expect(sheet).toContainText('2 of 193 selected');
    await sheet.getByRole('button', { name: 'Done' }).click();
    await expect(sheet).toBeHidden();
    expect(callsTo(fake, 'setProfile').map((c) => c.body)).toEqual([{ countries: ['it', 'jp'] }]);
    await expect(page.locator('.pl-name')).toHaveText(['Italy', 'Japan']);
    await expect(page.locator('.pf-stats > div').nth(2).locator('dd')).toHaveText('2');
    expect(problems).toEqual([]);
  });

  test('favourite country: one tap picks it', async ({ page, problems }) => {
    const fake = await fakeAccount(page, full);
    await page.goto('/account');
    await page.getByRole('button', { name: 'Favourite country: Bhutan. Change' }).click();
    const sheet = page.getByRole('dialog', { name: 'Favourite country' });
    await expect(sheet.getByRole('radio', { name: 'Bhutan' })).toHaveAttribute('aria-checked', 'true');
    await sheet.getByRole('searchbox', { name: 'Search countries' }).fill('new z');
    await sheet.getByRole('radio', { name: 'New Zealand' }).click();
    await expect(sheet).toBeHidden();
    expect(callsTo(fake, 'setProfile').map((c) => c.body)).toEqual([{ fav: 'nz' }]);
    await expect(page.getByRole('button', { name: 'Favourite country: New Zealand. Change' })).toBeVisible();
    expect(problems).toEqual([]);
  });

  test('edit profile: name, username and a fun fact of at most 140 characters', async ({ page, problems }) => {
    const fake = await fakeAccount(page, full);
    await page.goto('/account');
    await page.getByRole('button', { name: 'Edit profile' }).click();
    const sheet = page.getByRole('dialog', { name: 'Edit profile' });
    const fact = sheet.getByLabel('Favourite fun fact');
    await expect(fact).toHaveAttribute('maxlength', '280');
    await expect(sheet.getByText(`${full.profile.fact.length}/140`)).toBeVisible();
    // A bad username is caught before anything is sent.
    await sheet.getByLabel('Username').fill('a b');
    await sheet.getByRole('button', { name: 'Save' }).click();
    await expect(sheet).toContainText('Use 3 to 20 letters, numbers or underscores.');
    expect(callsTo(fake, 'profile')).toHaveLength(0);
    // A word that isn't allowed: the server says so, under the fact.
    await sheet.getByLabel('Username').fill('globe_kid');
    await sheet.getByLabel('Name', { exact: true }).fill('Ethan');
    await fact.fill('This is shit');
    await sheet.getByRole('button', { name: 'Save' }).click();
    await expect(sheet).toContainText("That has a word that isn't allowed.");
    await expect(fact).toBeFocused();
    await fact.fill('Iceland has no mosquitoes.');
    await sheet.getByRole('button', { name: 'Save' }).click();
    await expect(sheet).toBeHidden();
    expect(callsTo(fake, 'profile').map((c) => c.body)).toEqual([{ name: 'globe_kid' }]);
    expect(callsTo(fake, 'setProfile').map((c) => c.body)).toEqual([{ display: 'Ethan' }, { fact: 'This is shit' }, { fact: 'Iceland has no mosquitoes.' }]);
    await expect(page.locator('h1')).toHaveText('Ethan');
    await expect(page.locator('.pf-user')).toHaveText('@globe_kid');
    await expect(page.getByText('Iceland has no mosquitoes.')).toBeVisible();
    expect(problems).toEqual([]);
  });

  test('an emoji-heavy fun fact can use all 140 characters, and the server keeps them all', async ({ page, problems }) => {
    const fake = await fakeAccount(page, full);
    await page.goto('/account');
    await page.getByRole('button', { name: 'Edit profile' }).click();
    const sheet = page.getByRole('dialog', { name: 'Edit profile' });
    const fact = sheet.getByLabel('Favourite fun fact');
    // Typed (not set), so the browser's maxlength applies. Each globe is two UTF-16 units.
    await fact.fill('');
    await fact.focus();
    await page.keyboard.insertText('\u{1F30D}'.repeat(145));
    const typed = await fact.inputValue();
    expect([...typed].length).toBe(140);
    await expect(sheet.getByText('140/140')).toBeVisible();
    // Plain letters can pass 140 (the hard stop is 280 units): the counter and Save catch it.
    await fact.fill('a'.repeat(141));
    await expect(sheet.getByText('141/140')).toBeVisible();
    await sheet.getByRole('button', { name: 'Save' }).click();
    await expect(sheet).toContainText('Keep it to 140 characters.');
    const full140 = '\u{1F30D}'.repeat(140);
    await fact.fill(full140);
    await expect(sheet.getByText('140/140')).toBeVisible();
    await sheet.getByRole('button', { name: 'Save' }).click();
    await expect(sheet).toBeHidden();
    expect(callsTo(fake, 'setProfile').map((c) => c.body)).toEqual([{ fact: full140 }]);
    const { cleanText } = await import('../api/_lib/friends.js');
    expect(cleanText(full140, 140)).toBe(full140);
    expect(problems).toEqual([]);
  });

  test('the server and the page know the same 193 countries', () => {
    const site = [...readFileSync('src/data/countries.ts', 'utf8').matchAll(/^\s{2}([a-z]{2}): \{ name:/gm)].map((m) => m[1]).sort();
    const api = [...readFileSync('api/_lib/countries.js', 'utf8').matchAll(/'([a-z]{2})'/g)].map((m) => m[1]).sort();
    expect(site).toHaveLength(193);
    expect(api).toEqual(site);
  });
});

test.describe('settings', () => {
  test('signed in: account, notifications, sound, privacy, feedback and about, all in one place', async ({ page, problems }) => {
    await fakeAccount(page, { news: true });
    await page.goto('/settings');
    await expect(page).toHaveTitle('Settings · Trotle');
    await expect(page.locator('h1')).toHaveText('Settings');
    await expect(page.locator('.app-bar').getByRole('link', { name: 'Profile' })).toHaveAttribute('href', '/account');
    await expect(page.getByText('player@example.com')).toBeVisible();
    await expect(page.locator('#acct-news')).toBeChecked();
    for (const name of ['Sign out', 'Delete account', 'Download my data', 'Clear data on this device', 'Send feedback']) {
      await expect(page.getByRole('button', { name: new RegExp(`^${name}`) })).toBeVisible();
    }
    for (const name of ['About Trotle', 'Privacy', 'Terms']) await expect(page.locator('main').getByRole('link', { name, exact: true })).toBeVisible();
    await expectNoSidewaysScroll(page);
    expect(problems).toEqual([]);
  });

  test('signed out: a Sign in row, and the device settings still work', async ({ page, problems }) => {
    await fakeAccount(page, { signedIn: false });
    await page.goto('/settings');
    await expect(page.getByRole('link', { name: /^Sign in/ })).toHaveAttribute('href', '/account');
    await expect(page.getByRole('button', { name: 'Sign out' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Delete account' })).toHaveCount(0);
    // Sound is remembered on this device.
    const sound = page.locator('#st-sound');
    const was = await sound.isChecked();
    await page.locator('label[for="st-sound"]').click();
    await expect(sound).toBeChecked({ checked: !was });
    await page.reload();
    await expect(page.locator('#st-sound')).toBeChecked({ checked: !was });
    // "Measure this device" turns the visitor ID off.
    const measure = page.locator('#st-measure');
    if (await measure.isChecked()) {
      await page.locator('label[for="st-measure"]').click();
      await expect(measure).not.toBeChecked();
    }
    expect(problems).toEqual([]);
  });

  test('feedback is sent from a sheet', async ({ page, problems }) => {
    await fakeAccount(page, { signedIn: false });
    const sent: Record<string, unknown>[] = [];
    await page.route('**/api/feedback', (route) => {
      sent.push(route.request().postDataJSON());
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
    });
    await page.goto('/settings');
    await page.getByRole('button', { name: /^Send feedback/ }).click();
    const sheet = page.getByRole('dialog', { name: 'Send feedback' });
    await sheet.locator('#ideas-message').fill('Hi');
    await sheet.getByRole('button', { name: 'Send feedback' }).click();
    await expect(sheet.locator('#ideas-status')).toHaveText('Please write a little more first.');
    await sheet.locator('#ideas-message').fill('More island flags, please!');
    await sheet.getByRole('button', { name: 'Send feedback' }).click();
    await expect(sheet.locator('#ideas-status')).toHaveText('Thank you! Your feedback is on its way.');
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ message: 'More island flags, please!', email: '', website: '' });
    expect(problems).toEqual([]);
  });

  test('clearing data on this device asks first', async ({ page, problems }) => {
    await fakeAccount(page, { signedIn: false });
    await page.goto('/settings');
    await page.evaluate(() => localStorage.setItem('gg:summary:2026-01-01', '{}'));
    await page.getByRole('button', { name: /^Clear data on this device/ }).click();
    const sheet = page.getByRole('dialog', { name: 'Clear data on this device?' });
    await expect(sheet).toBeVisible();
    await sheet.getByRole('button', { name: /^Clear/ }).first().click();
    await expect.poll(() => page.evaluate(() => localStorage.getItem('gg:summary:2026-01-01'))).toBeNull();
    expect(problems).toEqual([]);
  });

  test('the footer links to Settings on Profile, Friends and Settings', async ({ page }) => {
    await fakeAccount(page, { signedIn: false });
    for (const path of ['/account', '/friends', '/settings']) {
      await page.goto(path);
      await expect(page.locator('footer').getByRole('link', { name: 'Settings', exact: true })).toHaveAttribute('href', '/settings');
    }
  });
});
