// Optional emails: the sign-in checkbox (unticked by default), the account page switch, and the
// page an unsubscribe link lands on. /api/account is a fake server here; nothing is emailed.
import type { Page } from '@playwright/test';
import { test, expect, expectNoSidewaysScroll } from './helpers';

interface Fake {
  signedIn: boolean;
  news: boolean;
  calls: { action: string; body: Record<string, unknown> | null }[];
}

async function fakeServer(page: Page, init: Partial<Fake> = {}): Promise<Fake> {
  const fake: Fake = { signedIn: false, news: false, calls: [], ...init };
  const reply = (status: number, body: unknown) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });
  // Evening reminders are off on this fake server, as on a local build, so the live site's own
  // reminder setup never adds the sign-up reminder question to a test that isn't about it.
  await page.route('**/api/push?a=key', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"Reminders are not available yet."}' }));
  await page.route('**/api/account**', async (route) => {
    const req = route.request();
    const action = new URL(req.url()).searchParams.get('a') ?? '';
    let body: Record<string, unknown> | null = null;
    try {
      body = req.postDataJSON();
    } catch {
      body = null;
    }
    fake.calls.push({ action, body });
    switch (action) {
      case 'daily':
        return route.fulfill(reply(200, { day: '2026-12-10', hist: {}, accounts: true }));
      case 'me':
        return route.fulfill(reply(200, fake.signedIn ? { signedIn: true, email: 'player@example.com', passkeys: 0, created: Date.now(), news: fake.news } : { signedIn: false }));
      case 'start':
        return route.fulfill(reply(200, { ok: true, message: 'If that email is right, a code is on its way.' }));
      case 'verify':
        fake.signedIn = true;
        if (body?.news === true) fake.news = true;
        return route.fulfill(reply(200, { ok: true, passkeys: 0, newAccount: true }));
      case 'prefs':
        fake.news = body?.news === true;
        return route.fulfill(reply(200, { ok: true, news: fake.news }));
      case 'history':
        return route.fulfill(reply(200, { scores: [] }));
      case 'friends':
        return route.fulfill(reply(200, { name: 'map_nerd', code: 'MyInvite22', friends: [] }));
      default:
        return route.fulfill(reply(200, { ok: true }));
    }
  });
  return fake;
}
const calls = (fake: Fake, action: string) => fake.calls.filter((c) => c.action === action);

async function signIn(page: Page, tick: boolean) {
  await page.goto('/account');
  const box = page.getByLabel('Email me about new games, my streak, and when a friend nudges me.');
  await expect(box).not.toBeChecked();
  if (tick) await box.check();
  await page.getByLabel('Email', { exact: true }).fill('player@example.com');
  await page.getByRole('button', { name: 'Email me a code' }).click();
  await page.getByLabel('6-digit code').fill('123456');
  await expect(page.locator('h1')).toHaveText('Your profile');
  // The email switch lives in Settings.
  await page.goto('/settings');
}

test.describe('emails', () => {
  test('the sign-in box is unticked, and unticked means no emails', async ({ page, problems }) => {
    const fake = await fakeServer(page);
    await signIn(page, false);
    const v = calls(fake, 'verify')[0].body!;
    expect(v.news).toBeUndefined();
    expect(typeof v.tz).toBe('string');
    await expect(page.locator('#acct-news')).not.toBeChecked();
    expect(problems).toEqual([]);
  });

  test('ticking the box at sign-in asks for emails, and Settings can turn them off', async ({ page, problems }) => {
    const fake = await fakeServer(page);
    await signIn(page, true);
    expect(calls(fake, 'verify')[0].body!.news).toBe(true);
    const box = page.locator('#acct-news');
    await expect(box).toBeChecked();
    await box.uncheck();
    await expect(page.locator('#acct-mail [role="status"]')).toHaveText('Done. No more emails except sign-in codes.');
    expect(calls(fake, 'prefs').map((c) => c.body)).toEqual([{ news: false }]);
    await page.reload();
    await expect(page.locator('#acct-news')).not.toBeChecked();
    await expectNoSidewaysScroll(page);
    expect(problems).toEqual([]);
  });

  test('an unsubscribe link asks for one tap, then unsubscribes without signing in', async ({ page, problems }) => {
    const fake = await fakeServer(page);
    const token = 'A'.repeat(32);
    await page.goto(`/account?emails=confirm&u=user-0001&t=${token}`);
    // The page takes the token out of the address bar as soon as it has read it.
    await expect.poll(() => new URL(page.url()).search).toBe('');
    // Opening the page alone changes nothing (mail scanners open links too).
    expect(calls(fake, 'unsub')).toEqual([]);
    await page.getByRole('button', { name: 'Stop Trotle emails' }).click();
    await expect(page.locator('.acct-notice [role="status"]')).toHaveText('You’re unsubscribed. Trotle won’t send you streak or news emails.');
    expect(calls(fake, 'unsub')).toHaveLength(1);
    await expectNoSidewaysScroll(page);
    expect(problems).toEqual([]);
  });

  test('a broken unsubscribe link says how to stop emails instead', async ({ page, problems }) => {
    await fakeServer(page);
    await page.goto('/account?emails=bad');
    await expect(page.locator('.acct-notice')).toContainText('That unsubscribe link didn’t work.');
    expect(problems).toEqual([]);
  });
});
