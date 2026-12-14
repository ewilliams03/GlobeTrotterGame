// Friends: usernames, invite links, today's leaderboard and streaks, nudges, search and friend
// requests, a friend's profile, removing a friend. /api/account is answered by a fake server
// (tests/fake-account.ts; no real account is touched), so this is also safe with `npm run test:live`.
import { test, expect, expectNoSidewaysScroll } from './helpers';
import { fakeAccount, callsTo, localDay } from './fake-account';

const CODE = 'SamInvite1';
const MY_CODE = 'MyInvite22';
const noName = { username: null, display: null, fact: null, fav: null, countries: [] };

test.describe('friends', () => {
  test('a new player picks a username, then can invite friends', async ({ page, context, problems }, info) => {
    const fake = await fakeAccount(page, { profile: { ...noName } });
    // Laptops without a share sheet copy the link instead.
    await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'share', { value: undefined, configurable: true }));
    await page.goto('/friends');
    const section = page.locator('#friends');
    await expect(section).toBeVisible();
    // No username yet: search is hidden until there is one.
    await expect(page.getByRole('searchbox', { name: 'Search by username' })).toBeHidden();
    const field = section.getByLabel('Pick a username your friends will see');
    await field.fill('ab');
    await section.getByRole('button', { name: 'Save name' }).click();
    await expect(section.locator('.si-status')).toHaveText('Use 3 to 20 letters, numbers or underscores.');
    expect(callsTo(fake, 'profile')).toHaveLength(0);
    await field.fill('taken_name');
    await section.getByRole('button', { name: 'Save name' }).click();
    await expect(section.locator('.si-status')).toHaveText('That name is taken. Try another.');
    await field.fill('Globe_Kid');
    await section.getByRole('button', { name: 'Save name' }).click();
    await expect(section).toContainText('No friends yet');
    await expect(page.getByRole('searchbox', { name: 'Search by username' })).toBeVisible();
    if (info.project.name === 'laptop') {
      await context.grantPermissions(['clipboard-read', 'clipboard-write']);
      await section.getByRole('button', { name: 'Invite friends' }).first().click();
      await expect(section.getByText('Invite link copied. Send it to a friend.')).toBeVisible();
      expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(new RegExp(`/friends\\?add=${MY_CODE}$`));
    } else {
      await expect(section.getByRole('button', { name: 'Invite friends' }).first()).toBeVisible();
    }
    await expectNoSidewaysScroll(page);
    expect(problems).toEqual([]);
  });

  test('Invite friends opens the share sheet with the invite link', async ({ page, problems }) => {
    await fakeAccount(page);
    await page.addInitScript(() => {
      (window as unknown as { shared: unknown[] }).shared = [];
      Object.defineProperty(Navigator.prototype, 'share', {
        configurable: true,
        value: (data: unknown) => {
          (window as unknown as { shared: unknown[] }).shared.push(data);
          return Promise.resolve();
        },
      });
    });
    await page.goto('/friends');
    await page.locator('.app-bar').getByRole('button', { name: 'Invite friends' }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { shared: { url: string }[] }).shared.length)).toBe(1);
    const shared = await page.evaluate(() => (window as unknown as { shared: { url?: string; text?: string }[] }).shared[0]);
    expect(`${shared.url ?? ''} ${shared.text ?? ''}`).toContain(`/friends?add=${MY_CODE}`);
    expect(problems).toEqual([]);
  });

  test('signed-out players see an example and a sign-in form, and nothing is asked of the server', async ({ page, problems }) => {
    const fake = await fakeAccount(page, { signedIn: false });
    await page.goto('/friends');
    await expect(page.locator('h1')).toHaveText('Play with friends');
    await expect(page.locator('.fr-example')).toContainText('Example');
    await expect(page.getByLabel('Email', { exact: true })).toBeVisible();
    expect(callsTo(fake, 'friends')).toHaveLength(0);
    await expectNoSidewaysScroll(page);
    expect(problems).toEqual([]);
  });

  test('an invite link survives signing in, asks for a username, and adds the friend', async ({ page, problems }) => {
    const fake = await fakeAccount(page, { signedIn: false, profile: { ...noName } });
    // Old links (/account?add=) still work and land on Friends.
    await page.goto(`/account?add=${CODE}`);
    await expect(page.locator('h1')).toHaveText('Add Sam on Trotle');
    await expect(page).toHaveURL(/\/friends$/);
    await page.getByLabel('Email', { exact: true }).fill('player@example.com');
    await page.getByRole('button', { name: 'Email me a code' }).click();
    await page.getByLabel('6-digit code').fill('123456');
    const card = page.locator('.fr-invite');
    await expect(card.locator('h2')).toHaveText('Add Sam as a friend?');
    await card.getByRole('button', { name: 'Add friend' }).click();
    // No username yet: pick one, and the add goes through.
    await card.getByLabel('Pick a username your friends will see').fill('Globe_Kid');
    await card.getByRole('button', { name: 'Save name' }).click();
    await expect(card.locator('h2')).toHaveText('You and Sam are now friends');
    expect(callsTo(fake, 'addFriend').map((c) => c.body)).toEqual([{ code: CODE }, { code: CODE }]);
    await expect(page.locator('#fr-today .fr-li', { hasText: 'Sam' })).toHaveCount(1);
    // The pending invite is used up: a reload doesn't ask again.
    await page.reload();
    await expect(page.locator('#fr-today .fr-li', { hasText: 'Sam' })).toHaveCount(1);
    await expect(page.locator('.fr-invite')).toHaveCount(0);
    expect(problems).toEqual([]);
  });

  test("today's leaderboard ranks friends by score, shows streaks, and a nudge works once", async ({ page, problems }) => {
    const today = localDay();
    const fake = await fakeAccount(page, {
      friends: [
        { id: 'idle-uid-001', name: 'priya_maps', display: 'Priya', streak: 6, sday: localDay(-1), today: {}, nudgeable: true, nudged: false },
        { id: 'done-uid-001', name: 'tom_trek', display: 'Tom', streak: 3, sday: today, today: { 'flag-dash': 80, 'globe-links': 60 }, nudgeable: true, nudged: false },
        { id: 'gone-uid-001', name: 'lee', streak: 9, sday: localDay(-5), today: {}, nudgeable: false, nudged: false },
      ],
    });
    await page.goto('/friends');
    const rows = page.locator('#fr-today .fr-li');
    await expect(rows).toHaveCount(4); // three friends and you
    // Played today first, ranked; then everyone else.
    await expect(rows.nth(0)).toContainText('Tom');
    await expect(rows.nth(0).locator('.fr-rank')).toHaveText('1');
    await expect(rows.nth(0)).toContainText('2 games · 70% average');
    await expect(rows.nth(0).locator('.fr-streak')).toContainText('3');
    await expect(rows.nth(0).getByRole('button', { name: /Nudge/ })).toHaveCount(0);
    const priya = rows.filter({ hasText: 'Priya' });
    await expect(priya).toContainText('Hasn’t played yet. Streak at risk.');
    const lee = rows.filter({ hasText: 'lee' });
    await expect(lee.locator('.fr-streak')).toHaveCount(0); // a broken streak isn't shown
    // Reminders off: the nudge goes out from your own phone instead (share sheet, else clipboard).
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => {} }, configurable: true });
    });
    await lee.getByRole('button', { name: 'Nudge lee to play today' }).click();
    await expect(lee.locator('.fr-status')).toContainText('hasn’t turned on reminders');
    expect(callsTo(fake, 'nudge')).toHaveLength(0);
    await expect(rows.filter({ hasText: 'You' })).toHaveCount(1);

    const nudge = priya.getByRole('button', { name: 'Nudge Priya to play today' });
    await nudge.click();
    await expect(nudge).toHaveText('Nudged');
    await expect(nudge).toBeDisabled();
    await expect(priya.locator('.fr-status')).toHaveText('Sent.');
    expect(callsTo(fake, 'nudge').map((c) => c.body)).toEqual([{ id: 'idle-uid-001', day: today }]);
    expect(new URL(callsTo(fake, 'friends')[0].url).searchParams.get('day')).toBe(today);
    // After a reload the server remembers it.
    await page.reload();
    await expect(page.getByRole('button', { name: 'Nudged Priya' })).toBeDisabled();
    await expectNoSidewaysScroll(page);
    expect(problems).toEqual([]);
  });

  test("a nudge that didn't reach their phone says why, and Send a message goes from your own phone", async ({ page, context, problems }, info) => {
    const fake = await fakeAccount(page, {
      friends: [{ id: 'idle-uid-002', name: 'priya_maps', display: 'Priya', streak: 6, sday: localDay(-1), today: {}, nudgeable: true, nudged: false, nudgeReply: { delivered: false, why: 'phone' } }],
    });
    if (info.project.name === 'iphone') {
      await page.addInitScript(() => {
        (window as unknown as { shared: unknown[] }).shared = [];
        Object.defineProperty(Navigator.prototype, 'share', { configurable: true, value: (d: unknown) => ((window as unknown as { shared: unknown[] }).shared.push(d), Promise.resolve()) });
      });
    } else await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto('/friends');
    const priya = page.locator('#fr-today .fr-li').filter({ hasText: 'Priya' });
    await priya.getByRole('button', { name: 'Nudge Priya to play today' }).click();
    const status = priya.locator('.fr-status');
    await expect(status).toContainText('Priya’s phone didn’t take the nudge.');
    await status.getByRole('button', { name: 'Send a message' }).click();
    if (info.project.name === 'iphone') {
      await expect(status).toHaveText('Sent from your phone.');
      expect(await page.evaluate(() => (window as unknown as { shared: { text: string }[] }).shared.map((s) => s.text))).toEqual([expect.stringContaining('?src=nudge&c=share')]);
    } else {
      await expect(status).toHaveText('A message is copied. Paste it to them.');
      expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('?src=nudge&c=share');
    }
    expect(callsTo(fake, 'nudge')).toHaveLength(1);
    expect(problems).toEqual([]);
  });

  test("tapping a friend opens their profile, and it can remove them after asking", async ({ page, problems }) => {
    const fake = await fakeAccount(page, {
      friends: [
        { id: 'sam-uid-0001', name: 'sam_atlas', display: 'Sam', streak: 2, sday: localDay(), today: { 'flag-dash': 50 }, nudgeable: true, nudged: false, countries: ['fr', 'jp'], fav: 'jp', fact: 'Japan has over 6,800 islands.' },
      ],
    });
    await page.goto('/friends');
    await expect(page.locator('h1')).toHaveText('Friends');
    await page.locator('#fr-today .fr-open', { hasText: 'Sam' }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet).toContainText('@sam_atlas');
    await expect(sheet).toContainText('Japan has over 6,800 islands.');
    await expect(sheet).toContainText('Flag Dash');
    await expect(sheet.locator('.pl-name')).toHaveText(['Japan', 'France']); // favourite first
    await expect(sheet.locator('.pl-item.is-fav')).toContainText('Japan, favourite');
    await expect(sheet).toContainText('Favourite country');
    expect(callsTo(fake, 'friendProfile').map((c) => c.body)).toEqual([{ id: 'sam-uid-0001' }]);
    await expectNoSidewaysScroll(page);

    await sheet.getByRole('button', { name: 'Remove Sam from your friends' }).click();
    const confirmBox = sheet.getByRole('group', { name: 'Confirm removing Sam' });
    await expect(confirmBox).toBeVisible();
    await confirmBox.getByRole('button', { name: 'Keep' }).click();
    await expect(confirmBox).toHaveCount(0);
    expect(callsTo(fake, 'removeFriend')).toHaveLength(0);
    await sheet.getByRole('button', { name: 'Remove Sam from your friends' }).click();
    await sheet.getByRole('group', { name: 'Confirm removing Sam' }).getByRole('button', { name: 'Remove', exact: true }).click();
    await expect(page.locator('#friends')).toContainText('No friends yet');
    expect(callsTo(fake, 'removeFriend').map((c) => c.body)).toEqual([{ id: 'sam-uid-0001' }]);
    expect(problems).toEqual([]);
  });

  test('search finds players by username, sends a request, and can take it back', async ({ page, problems }) => {
    const fake = await fakeAccount(page, {
      players: [
        { id: 'sam-uid-0001', name: 'Sam', username: 'sam_atlas', avatar: null },
        { id: 'sal-uid-0001', name: 'Sally', username: 'sam_ally', avatar: null },
        { id: 'me-uid-00001', name: 'map_nerd', username: 'map_nerd', avatar: null },
      ],
    });
    await page.goto('/friends');
    const box = page.getByRole('searchbox', { name: 'Search by username' });
    await box.fill('sa');
    await expect(page.getByText('Type at least 3 letters of a username.')).toBeVisible();
    await box.fill('sam');
    const found = page.locator('#fr-found');
    await expect(found.locator('li')).toHaveCount(2);
    expect(callsTo(fake, 'search').at(-1)?.body).toEqual({ q: 'sam' });
    await found.getByRole('button', { name: 'Add Sam as a friend' }).click();
    await expect(found.getByRole('button', { name: 'Cancel request to Sam' })).toHaveText('Requested');
    expect(callsTo(fake, 'requestFriend').map((c) => c.body)).toEqual([{ username: 'sam_atlas' }]);
    await found.getByRole('button', { name: 'Cancel request to Sam' }).click();
    await expect(found.getByRole('button', { name: 'Add Sam as a friend' })).toBeVisible();
    expect(callsTo(fake, 'cancelRequest').map((c) => c.body)).toEqual([{ id: 'sam-uid-0001' }]);
    // Your own name shows as you, with nothing to tap.
    await box.fill('map_n');
    await expect(found).toContainText('You');
    await expect(found.getByRole('button')).toHaveCount(0);
    await box.fill('zzz');
    await expect(page.getByText('No one found with a username starting “zzz”.')).toBeVisible();
    await page.getByRole('button', { name: 'Clear search' }).click();
    await expect(box).toHaveValue('');
    await expect(found).toHaveCount(0);
    await expectNoSidewaysScroll(page);
    expect(problems).toEqual([]);
  });

  test('friend requests can be accepted or declined', async ({ page, problems }) => {
    const fake = await fakeAccount(page, {
      requests: [
        { id: 'kai-uid-0001', name: 'Kai', username: 'kai_travels', avatar: null },
        { id: 'zed-uid-0001', name: 'Zed', username: 'zed', avatar: null },
      ],
    });
    await page.goto('/friends');
    const reqs = page.locator('#fr-requests');
    await expect(reqs.locator('li')).toHaveCount(2);
    await reqs.getByRole('button', { name: 'Decline Zed' }).click();
    await expect(reqs.locator('li')).toHaveCount(1);
    expect(callsTo(fake, 'declineFriend').map((c) => c.body)).toEqual([{ id: 'zed-uid-0001' }]);
    await reqs.getByRole('button', { name: 'Accept Kai' }).click();
    await expect(page.locator('#fr-requests')).toHaveCount(0);
    await expect(page.locator('#fr-today .fr-li', { hasText: 'Kai' })).toHaveCount(1);
    expect(callsTo(fake, 'acceptFriend').map((c) => c.body)).toEqual([{ id: 'kai-uid-0001' }]);
    expect(problems).toEqual([]);
  });

  test('a very long username fits the invite pages on a phone', async ({ page, problems }) => {
    const long = 'W'.repeat(20);
    await fakeAccount(page, { signedIn: false, profile: { ...noName } });
    await page.route('**/api/account?a=invitePreview', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ name: long, self: false }) }));
    await page.goto(`/friends?add=${CODE}`);
    await expect(page.locator('h1')).toHaveText(`Add ${long} on Trotle`);
    await expectNoSidewaysScroll(page);
    expect(problems).toEqual([]);
  });
});
