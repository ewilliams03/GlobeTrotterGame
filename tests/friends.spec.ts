// Friends: usernames, invite links, today's scores and streaks, nudges, removing a friend.
// /api/account is answered by a fake server in the test (no real account is touched), so this is
// also safe with `npm run test:live`.
import type { Page } from '@playwright/test';
import { test, expect, expectNoSidewaysScroll } from './helpers';

const CODE = 'SamInvite1';
const MY_CODE = 'MyInvite22';

interface FakeFriend {
  id: string;
  name: string;
  streak: number;
  sday: string | null;
  today: Record<string, number>;
  nudgeable: boolean;
  nudged: boolean;
}
interface Fake {
  signedIn: boolean;
  name: string | null;
  friends: FakeFriend[];
  calls: { action: string; body: Record<string, unknown> | null; url: string }[];
}

const localDay = (offset = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

async function fakeServer(page: Page, init: Partial<Fake> = {}): Promise<Fake> {
  const fake: Fake = { signedIn: true, name: 'map_nerd', friends: [], calls: [], ...init };
  const reply = (status: number, body: unknown) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });
  await page.route('**/api/account**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const action = url.searchParams.get('a') ?? '';
    let body: Record<string, unknown> | null = null;
    try {
      body = req.postDataJSON();
    } catch {
      body = null;
    }
    fake.calls.push({ action, body, url: req.url() });
    const auth = () => (fake.signedIn ? null : route.fulfill(reply(401, { error: 'Not signed in.' })));
    switch (action) {
      case 'daily':
        return route.fulfill(reply(200, { day: localDay(), hist: {}, accounts: true }));
      case 'me':
        return route.fulfill(reply(200, fake.signedIn ? { signedIn: true, email: 'player@example.com', passkeys: 0, created: Date.now() } : { signedIn: false }));
      case 'start':
        return route.fulfill(reply(200, { ok: true, message: 'If that email is right, a code is on its way.' }));
      case 'verify':
        fake.signedIn = true;
        return route.fulfill(reply(200, { ok: true, passkeys: 0, newAccount: true }));
      case 'history':
        return auth() ?? route.fulfill(reply(200, { scores: [] }));
      case 'save':
        return auth() ?? route.fulfill(reply(200, { ok: true, saved: 0 }));
      case 'friends':
        return auth() ?? route.fulfill(reply(200, { name: fake.name, code: fake.name ? MY_CODE : null, friends: fake.friends }));
      case 'avatar':
        return auth() ?? route.fulfill(reply(200, { ok: true }));
      case 'invite':
        return auth() ?? route.fulfill(reply(200, { code: MY_CODE }));
      case 'profile':
        if (auth()) return;
        if (body?.name === 'taken_name') return route.fulfill(reply(409, { error: 'That name is taken. Try another.' }));
        fake.name = String(body?.name);
        return route.fulfill(reply(200, { ok: true, name: fake.name }));
      case 'invitePreview':
        return route.fulfill(body?.code === CODE ? reply(200, { name: 'Sam', self: false }) : reply(404, { error: 'That invite link has expired or is wrong.' }));
      case 'addFriend':
        if (auth()) return;
        if (!fake.name) return route.fulfill(reply(409, { error: 'Choose a username first.', needName: true }));
        fake.friends.push({ id: 'sam-uid-0001', name: 'Sam', streak: 4, sday: localDay(-1), today: {}, nudgeable: true, nudged: false });
        return route.fulfill(reply(200, { ok: true, name: 'Sam' }));
      case 'removeFriend':
        if (auth()) return;
        fake.friends = fake.friends.filter((f) => f.id !== body?.id);
        return route.fulfill(reply(200, { ok: true }));
      case 'nudge': {
        if (auth()) return;
        const f = fake.friends.find((x) => x.id === body?.id);
        if (f) f.nudged = true;
        return route.fulfill(reply(200, { ok: true, delivered: true }));
      }
      default:
        return route.fulfill(reply(400, { error: 'Not available in tests.' }));
    }
  });
  await page.addInitScript(() => localStorage.setItem('gg:acct', 'true'));
  return fake;
}
const callsTo = (fake: Fake, action: string) => fake.calls.filter((c) => c.action === action);

test.describe('friends', () => {
  test('a new player picks a username, then gets an invite link', async ({ page, context, problems }, info) => {
    const fake = await fakeServer(page, { name: null });
    await page.goto('/friends');
    const section = page.locator('#friends');
    await expect(section).toBeVisible();
    await expect(section.getByLabel('Pick a username your friends will see')).toBeVisible();
    await section.getByLabel('Pick a username your friends will see').fill('ab');
    await section.getByRole('button', { name: 'Save name' }).click();
    await expect(section.locator('.si-status')).toHaveText('Use 3 to 20 letters, numbers or underscores.');
    expect(callsTo(fake, 'profile')).toHaveLength(0);
    await section.getByLabel('Pick a username your friends will see').fill('taken_name');
    await section.getByRole('button', { name: 'Save name' }).click();
    await expect(section.locator('.si-status')).toHaveText('That name is taken. Try another.');
    await section.getByLabel('Pick a username your friends will see').fill('Globe_Kid');
    await section.getByRole('button', { name: 'Save name' }).click();
    await expect(section).toContainText('No friends yet');
    if (info.project.name === 'laptop') {
      await context.grantPermissions(['clipboard-read', 'clipboard-write']);
      await section.getByRole('button', { name: 'Invite a friend' }).click();
      await expect(section.locator('.si-status')).toHaveText('Invite link copied. Send it to a friend.');
      expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(new RegExp(`/account\\?add=${MY_CODE}$`));
    } else {
      await expect(section.getByRole('button', { name: 'Invite a friend' })).toBeVisible();
    }
    await expectNoSidewaysScroll(page);
    expect(problems).toEqual([]);
  });

  test('signed-out players see an example and a sign-in form, and nothing is asked of the server', async ({ page, problems }) => {
    const fake = await fakeServer(page, { signedIn: false });
    await page.addInitScript(() => localStorage.removeItem('gg:acct'));
    await page.goto('/');
    await expect(page.locator('#friends-line')).toContainText('Play with friends');
    await page.locator('#friends-line').click();
    await expect(page).toHaveURL(/\/friends$/);
    await expect(page.locator('.fr-example')).toContainText('Example');
    await expect(page.getByLabel('Email', { exact: true })).toBeVisible();
    expect(callsTo(fake, 'friends')).toHaveLength(0);
    await expectNoSidewaysScroll(page);
    expect(problems).toEqual([]);
  });

  test('an invite link survives signing in, asks for a username, and adds the friend', async ({ page, problems }) => {
    const fake = await fakeServer(page, { signedIn: false, name: null });
    await page.addInitScript(() => localStorage.removeItem('gg:acct'));
    await page.goto(`/account?add=${CODE}`);
    await expect(page.locator('h1')).toHaveText('Add Sam on Trotle');
    expect(new URL(page.url()).search).toBe('');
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
    await expect(page.locator('#friends .fr-row')).toHaveCount(1);
    await expect(page.locator('#friends .fr-row')).toContainText('Sam');
    await expect(card).toHaveCount(0);
    // The pending invite is used up: a reload doesn't ask again.
    await page.reload();
    await expect(page.locator('#friends .fr-row')).toContainText('Sam');
    await expect(page.locator('.fr-invite')).toHaveCount(0);
    expect(problems).toEqual([]);
  });

  test("the Friends tab shows scores and streaks, and a nudge works once", async ({ page, problems }) => {
    const today = localDay();
    const fake = await fakeServer(page, {
      friends: [
        { id: 'idle-uid-001', name: 'Priya', streak: 6, sday: localDay(-1), today: {}, nudgeable: true, nudged: false },
        { id: 'done-uid-001', name: 'Tom', streak: 3, sday: today, today: { 'flag-dash': 80, 'globe-links': 60 }, nudgeable: true, nudged: false },
        { id: 'gone-uid-001', name: 'Lee', streak: 9, sday: localDay(-5), today: {}, nudgeable: false, nudged: false },
      ],
    });
    await page.goto('/');
    await expect(page.locator('#friends-text')).toHaveText('Tom played today');
    await page.goto('/friends');
    const rows = page.locator('#friends .fr-row');
    await expect(rows).toHaveCount(3);
    // Played today first, then live streaks, then everyone else.
    await expect(rows.nth(0)).toContainText('Tom');
    await expect(rows.nth(0).locator('.fr-streak')).toHaveText('3-day streak');
    await expect(rows.nth(0)).toContainText('2 games today · 70% average');
    // Each game's score is a tap away (phones have no hover tooltips).
    await rows.nth(0).locator('summary').click();
    await expect(rows.nth(0).locator('.fr-games li')).toHaveText([/: 80%$/, /: 60%$/]);
    await expect(rows.nth(1)).toContainText('Priya');
    await expect(rows.nth(1)).toContainText("Hasn't played yet. Streak at risk.");
    await expect(rows.nth(2)).toContainText('Lee');
    await expect(rows.nth(2).locator('.fr-streak')).toHaveCount(0); // broken streak isn't shown
    await expect(rows.nth(2)).toContainText('Reminders off');
    await expect(rows.nth(0).getByRole('button', { name: /Nudge/ })).toHaveCount(0);

    const nudge = rows.nth(1).getByRole('button', { name: 'Nudge Priya to play today' });
    await nudge.click();
    await expect(nudge).toHaveText('Nudged');
    await expect(nudge).toBeDisabled();
    await expect(rows.nth(1).locator('.fr-status')).toHaveText('Sent.');
    expect(callsTo(fake, 'nudge').map((c) => c.body)).toEqual([{ id: 'idle-uid-001', day: today }]);
    expect(new URL(callsTo(fake, 'friends')[0].url).searchParams.get('day')).toBe(today);
    // After a reload the server remembers it.
    await page.reload();
    await expect(page.locator('#friends .fr-row').nth(1).getByRole('button', { name: 'Nudged' })).toBeDisabled();
    await expectNoSidewaysScroll(page);
    expect(problems).toEqual([]);
  });

  test('the Friends tab can remove a friend', async ({ page, problems }) => {
    const fake = await fakeServer(page, {
      friends: [{ id: 'sam-uid-0001', name: 'Sam', streak: 2, sday: localDay(), today: { 'flag-dash': 50 }, nudgeable: true, nudged: false }],
    });
    await page.goto('/friends');
    const sec = page.locator('#friends');
    await expect(page.locator('h1')).toHaveText('Friends');
    await expect(sec).toContainText('Friends see you as map_nerd.');
    page.once('dialog', (d) => void d.accept());
    await sec.getByRole('button', { name: 'Remove Sam from your friends' }).click();
    await expect(sec).toContainText('No friends yet');
    expect(callsTo(fake, 'removeFriend').map((c) => c.body)).toEqual([{ id: 'sam-uid-0001' }]);
    await expectNoSidewaysScroll(page);
    expect(problems).toEqual([]);
  });

  test('a very long username fits the invite pages on a phone', async ({ page, problems }) => {
    const long = 'W'.repeat(20);
    await fakeServer(page, { signedIn: false, name: null });
    await page.route('**/api/account?a=invitePreview', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ name: long, self: false }) }));
    await page.addInitScript(() => localStorage.removeItem('gg:acct'));
    await page.goto(`/account?add=${CODE}`);
    await expect(page.locator('h1')).toHaveText(`Add ${long} on Trotle`);
    await expectNoSidewaysScroll(page);
    expect(problems).toEqual([]);
  });
});
