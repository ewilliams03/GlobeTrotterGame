// Accounts, client side: the account page, the two-step sign-in form, the header / tab-bar label,
// sign out, delete, and the "save your scores" offer under a finished game.
// /api/account is answered by a small fake server in the test (no real account, email or cookie is
// ever touched, so this is also safe with `npm run test:live`). The fake keeps "signed in" in memory,
// standing in for the session cookie, so reloads behave like the real site.
import type { Page, Request, TestInfo } from '@playwright/test';
import { test, expect, editState, expectNoSidewaysScroll } from './helpers';

const EMAIL = 'player@example.com';
const GOOD_CODE = '123456';

interface Fake {
  signedIn: boolean;
  passkeys: number;
  scores: { day: string; game: string; pct: number }[];
  /** Force `me` to fail with this HTTP status (simulates a server or database hiccup). */
  meStatus?: number;
  calls: { action: string; method: string; body: Record<string, unknown> | null }[];
}

async function fakeServer(page: Page, init: Partial<Fake> = {}): Promise<Fake> {
  const fake: Fake = { signedIn: false, passkeys: 0, scores: [], calls: [], ...init };
  const reply = (status: number, body: unknown) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });
  // Evening reminders are off on this fake server, as on a local build, so the live site's own
  // reminder setup never adds the sign-up reminder question to a test that isn't about it.
  await page.route('**/api/push?a=key', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"Reminders are not available yet."}' }));
  await page.route('**/api/account**', async (route) => {
    const req: Request = route.request();
    const action = new URL(req.url()).searchParams.get('a') ?? '';
    let body: Record<string, unknown> | null = null;
    try {
      body = req.postDataJSON();
    } catch {
      body = null;
    }
    fake.calls.push({ action, method: req.method(), body });
    const today = new Date().toISOString().slice(0, 10);
    switch (action) {
      case 'daily':
        return route.fulfill(reply(200, { day: today, hist: {}, accounts: true }));
      case 'me':
        if (fake.meStatus) return route.fulfill(reply(fake.meStatus, { error: 'Something went wrong. Please try again.' }));
        return route.fulfill(reply(200, fake.signedIn ? { signedIn: true, email: EMAIL, passkeys: fake.passkeys, created: Date.now() } : { signedIn: false }));
      case 'start':
        return route.fulfill(reply(200, { ok: true, message: 'If that email is right, a code is on its way.' }));
      case 'verify':
        if (body?.code !== GOOD_CODE) return route.fulfill(reply(400, { error: "That code doesn't match. Check the email and try again." }));
        fake.signedIn = true;
        return route.fulfill(reply(200, { ok: true, signedIn: true, passkeys: 0, newAccount: true }));
      case 'history':
        if (!fake.signedIn) return route.fulfill(reply(401, { error: 'Not signed in.' }));
        return route.fulfill(reply(200, { scores: fake.scores }));
      case 'save':
        if (!fake.signedIn) return route.fulfill(reply(401, { error: 'Not signed in.' }));
        fake.scores.push(...((body?.scores as Fake['scores']) ?? []));
        return route.fulfill(reply(200, { ok: true, saved: (body?.scores as unknown[] | undefined)?.length ?? 0 }));
      case 'logout':
        fake.signedIn = false;
        return route.fulfill(reply(200, { ok: true }));
      case 'delete':
        if (!fake.signedIn) return route.fulfill(reply(401, { error: 'Not signed in.' }));
        if (body?.confirm !== 'DELETE') return route.fulfill(reply(400, { error: 'Confirmation missing.' }));
        fake.signedIn = false;
        return route.fulfill(reply(200, { ok: true }));
      default:
        // Passkeys and anything else: not part of these tests.
        return route.fulfill(reply(400, { error: 'Not available in tests.' }));
    }
  });
  return fake;
}

const calls = (fake: Fake, action: string) => fake.calls.filter((c) => c.action === action);

/** The visible "Sign in" / "Account" link: in the header on a laptop, in the bottom tab bar on a phone. */
const accountLabel = (page: Page, info: TestInfo) =>
  info.project.name === 'iphone' ? page.locator('.tabbar a[href="/account"]') : page.locator('.site-nav .nav-account');

/** Sets the browser's "signed in" hint, then reloads so pages start from it. */
async function setHint(page: Page, on: boolean) {
  await page.evaluate((v) => (v ? localStorage.setItem('gg:acct', 'true') : localStorage.removeItem('gg:acct')), on);
}
const hint = (page: Page) => page.evaluate(() => localStorage.getItem('gg:acct'));

test.describe('account page', () => {
  test('signed out: shows the sign-in form and a "Sign in" label', async ({ page, problems }, info) => {
    await fakeServer(page);
    await page.goto('/account');
    await expect(page.locator('h1')).toHaveText('Sign in');
    await expect(page.getByLabel('Email', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Email me a code' })).toBeVisible();
    await expect(accountLabel(page, info)).toHaveAttribute('data-signed', 'no');
    await expect(accountLabel(page, info)).toBeVisible();
    await expect(page).toHaveTitle('Sign in · Trotle');
    await page.waitForLoadState('networkidle');
    await expectNoSidewaysScroll(page);
    expect(problems).toEqual([]);
  });

  test('sign in: email step, wrong code, right code, then still signed in after a reload', async ({ page, problems }, info) => {
    const fake = await fakeServer(page);
    await page.goto('/account');
    // A score from an earlier day on this device, which should be uploaded after signing in.
    await page.evaluate(() => localStorage.setItem('gg:summary:2026-12-01', JSON.stringify({ 'flag-dash': { pct: 72 } })));

    // Step 1: a malformed address is caught before anything is sent.
    const emailInput = page.getByLabel('Email', { exact: true });
    await emailInput.fill('not-an-email');
    await page.getByRole('button', { name: 'Email me a code' }).click();
    await expect(page.locator('.si-status')).toContainText('Enter your email address');
    expect(calls(fake, 'start')).toHaveLength(0);

    await emailInput.fill(EMAIL);
    await page.getByRole('button', { name: 'Email me a code' }).click();
    // Step 2: the code form, naming the address.
    await expect(page.locator('.si-sent')).toContainText(EMAIL);
    const codeInput = page.getByLabel('6-digit code');
    await expect(codeInput).toBeVisible();
    await expect(codeInput).toBeFocused();
    expect(calls(fake, 'start')[0].body).toEqual({ email: EMAIL });

    // A wrong code (sent automatically once six digits are typed) shows the server's message.
    await codeInput.fill('111111');
    await expect(page.locator('.si-status')).toContainText("doesn't match");
    await expect(page.locator('h1')).toHaveText('Sign in');

    // The right code signs in; the page switches to the account view and the label follows at once.
    await codeInput.fill(GOOD_CODE);
    await expect(page.locator('h1')).toHaveText('Your profile');
    await expect(page.getByRole('link', { name: 'Settings' }).first()).toBeVisible();
    await expect(accountLabel(page, info)).toHaveAttribute('data-signed', 'yes');
    expect(await hint(page)).toBe('true');
    expect(calls(fake, 'verify').at(-1)?.body).toMatchObject({ email: EMAIL, code: GOOD_CODE });
    // This device's earlier score went up with it.
    expect(calls(fake, 'save').at(-1)?.body).toMatchObject({ scores: [{ day: '2026-12-01', game: 'flag-dash', pct: 72 }] });
    // The profile counts it: one game played.
    await expect(page.locator('.pf-stats > div').nth(1).locator('dd')).toHaveText('1');

    // Reload: the "server" still has the session, and the label says Account before it answers.
    await page.reload();
    await expect(accountLabel(page, info)).toHaveAttribute('data-signed', 'yes');
    await expect(page.locator('h1')).toHaveText('Your profile');
    await expect(page).toHaveTitle('Profile · Trotle');
    await page.waitForLoadState('networkidle');
    await expectNoSidewaysScroll(page);
    expect(problems).toEqual([]);
  });

  test('sign in: "Use a different email" goes back to the email step', async ({ page, problems }) => {
    await fakeServer(page);
    await page.goto('/account');
    await page.getByLabel('Email', { exact: true }).fill(EMAIL);
    await page.getByRole('button', { name: 'Email me a code' }).click();
    await expect(page.getByLabel('6-digit code')).toBeVisible();
    await page.getByRole('button', { name: 'Use a different email' }).click();
    await expect(page.getByLabel('Email', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Email', { exact: true })).toBeFocused();
    await expect(page.getByLabel('6-digit code')).toBeHidden();
    expect(problems).toEqual([]);
  });

  test('a stale "signed in" hint is corrected when the server says signed out', async ({ page, problems }, info) => {
    await fakeServer(page, { signedIn: false });
    await page.goto('/about');
    await setHint(page, true);
    await page.goto('/account');
    await expect(page.locator('h1')).toHaveText('Sign in');
    await expect(accountLabel(page, info)).toHaveAttribute('data-signed', 'no');
    expect(await hint(page)).toBeNull();
    expect(problems).toEqual([]);
  });

  test('sign out (in Settings) offers sign-in again and clears the label', async ({ page, problems }, info) => {
    const fake = await fakeServer(page, { signedIn: true });
    await page.goto('/settings');
    await expect(page.locator('h1')).toHaveText('Settings');
    await expect(accountLabel(page, info)).toHaveAttribute('data-signed', 'yes');
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByRole('link', { name: /^Sign in/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sign out' })).toHaveCount(0);
    await expect(accountLabel(page, info)).toHaveAttribute('data-signed', 'no');
    expect(calls(fake, 'logout')).toHaveLength(1);
    expect(calls(fake, 'logout')[0].method).toBe('POST');
    expect(await hint(page)).toBeNull();
    // Still signed out after a reload, and the Profile tab shows the sign-in form.
    await page.goto('/account');
    await expect(page.locator('h1')).toHaveText('Sign in');
    expect(problems).toEqual([]);
  });

  test('delete account (in Settings) asks first, "Keep my account" backs out, "Delete everything" deletes', async ({ page, problems }, info) => {
    const fake = await fakeServer(page, { signedIn: true, scores: [{ day: '2026-12-01', game: 'flag-dash', pct: 80 }] });
    await page.goto('/settings');
    await expect(page.locator('h1')).toHaveText('Settings');
    const del = page.getByRole('button', { name: 'Delete account' });

    await del.click();
    const confirmBox = page.getByRole('group', { name: 'Confirm deleting your account' });
    await expect(confirmBox).toBeVisible();
    await expect(confirmBox).toContainText('for good');
    await expect(page.getByRole('button', { name: 'Keep my account' })).toBeFocused();
    await expectNoSidewaysScroll(page);

    await page.getByRole('button', { name: 'Keep my account' }).click();
    await expect(confirmBox).toHaveCount(0);
    await expect(del).toBeVisible();
    await expect(del).toBeFocused();
    expect(calls(fake, 'delete')).toHaveLength(0);

    await del.click();
    await page.getByRole('button', { name: 'Delete everything' }).click();
    await expect(page.locator('h1')).toHaveText('Account deleted');
    await expect(page.getByRole('link', { name: 'Back to the games' })).toHaveAttribute('href', '/');
    expect(calls(fake, 'delete')).toHaveLength(1);
    expect(calls(fake, 'delete')[0].body).toEqual({ confirm: 'DELETE' });
    await expect(accountLabel(page, info)).toHaveAttribute('data-signed', 'no');
    expect(await hint(page)).toBeNull();
    expect(problems).toEqual([]);
  });
});

test.describe('header label and saved scores on other pages', () => {
  test('home page: a stale hint is cleared when the server answers 401', async ({ page, problems }, info) => {
    const fake = await fakeServer(page, { signedIn: false });
    await page.goto('/about');
    await setHint(page, true);
    await page.goto('/');
    // The hint makes the hub ask for history; the 401 flips the label back.
    await expect(accountLabel(page, info)).toHaveAttribute('data-signed', 'no');
    expect(calls(fake, 'history').length).toBeGreaterThan(0);
    expect(await hint(page)).toBeNull();
    expect(problems).toEqual([]);
  });

  test('finished game, signed in: the score is saved to the account', async ({ page, problems }) => {
    const fake = await fakeServer(page, { signedIn: true });
    await page.goto('/about');
    await setHint(page, true);
    await page.goto('/games/flag-dash');
    await page.getByRole('button', { name: 'Start' }).click();
    await editState(page, 'flag-dash', (s) => (s.startedAt = Date.now() - 46_000));
    await expect(page.locator('#result')).toBeVisible();
    // Signed in: a few numbers from the account's history, under Home and Share.
    await expect(page.locator('.result-history dt')).toHaveText(['Your average', 'Your best', 'Day streak']);
    expect(calls(fake, 'save').at(-1)?.body).toMatchObject({ scores: [{ game: 'flag-dash' }] });
    await expect(page.locator('.save-offer')).toHaveCount(0);
    expect(problems).toEqual([]);
  });

  test('finished game, session gone (401): offers sign-in and clears the hint', async ({ page, problems }, info) => {
    await fakeServer(page, { signedIn: false });
    await page.goto('/about');
    await setHint(page, true);
    await page.goto('/games/flag-dash');
    await page.getByRole('button', { name: 'Start' }).click();
    await editState(page, 'flag-dash', (s) => (s.startedAt = Date.now() - 46_000));
    await expect(page.locator('#result')).toBeVisible();
    await expect(page.locator('.save-offer')).toBeVisible();
    await expect(accountLabel(page, info)).toHaveAttribute('data-signed', 'no');
    expect(await hint(page)).toBeNull();
    await expectNoSidewaysScroll(page);
    expect(problems).toEqual([]);
  });
});

test.describe('signing up asks about reminders (2026-12-12)', () => {
  test('a new account gets one question about evening reminders; Not now carries on', async ({ page, problems }, info) => {
    // A browser that hasn't been asked about notifications yet, on a site with reminders set up.
    await page.addInitScript(() => {
      if (!('Notification' in window)) return;
      Object.defineProperty(Notification, 'permission', { get: () => 'default' });
    });
    await fakeServer(page);
    await page.route('**/api/push?a=key', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ key: `B${'A'.repeat(86)}` }) }));
    await page.goto('/account');
    await page.getByLabel('Email', { exact: true }).fill(EMAIL);
    await page.getByRole('button', { name: 'Email me a code' }).click();
    await page.getByLabel('6-digit code').fill(GOOD_CODE);
    const step = page.locator('.si-remind');
    await expect(step).toBeVisible({ timeout: 5000 });
    await expect(step).toContainText("Want a reminder in the evening if you haven't played yet?");
    await expect(step.getByRole('button', { name: 'Turn on reminders' })).toBeVisible();
    if (info.project.name === 'iphone') {
      // In a Safari tab the steps to add the app come first.
      await step.getByRole('button', { name: 'Turn on reminders' }).click();
      await expect(step.locator('.remind-steps li')).toHaveCount(3);
      await expect(step.getByRole('button', { name: 'Continue' })).toBeVisible();
      await step.getByRole('button', { name: 'Continue' }).click();
    } else {
      await step.getByRole('button', { name: 'Not now' }).click();
    }
    await expect(page.locator('h1')).toHaveText('Your profile');
    await expectNoSidewaysScroll(page);
    expect(problems).toEqual([]);
  });
});

// Regression tests for the bugs found in the first QA audit (2026-12-09), fixed the same day.
test.describe('account bugs fixed 2026-12-09', () => {
  test('a server hiccup on "me" does not show a signed-in player the sign-in form', async ({ page }) => {
    await fakeServer(page, { signedIn: true, meStatus: 500 });
    await page.goto('/about');
    await setHint(page, true);
    await page.goto('/account');
    await expect(page.locator('.account-loading')).toHaveCount(0);
    await expect(page.locator('h1')).not.toHaveText('Sign in', { timeout: 2000 });
  });

  test('with a valid session but no hint, other pages learn the player is signed in', async ({ page }, info) => {
    await fakeServer(page, { signedIn: true });
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await expect(accountLabel(page, info)).toHaveAttribute('data-signed', 'yes', { timeout: 2000 });
  });

  test('with a valid session but no hint, a finished game is saved, not offered sign-in', async ({ page }) => {
    const fake = await fakeServer(page, { signedIn: true });
    await page.goto('/games/flag-dash');
    await page.getByRole('button', { name: 'Start' }).click();
    await editState(page, 'flag-dash', (s) => (s.startedAt = Date.now() - 46_000));
    await expect(page.locator('#result')).toBeVisible();
    await expect(page.locator('.save-offer')).toHaveCount(0, { timeout: 2000 });
    expect(calls(fake, 'save')).toHaveLength(1);
  });
});

test.describe('stay signed in across devices (2026-12-10)', () => {
  /** Today's date as the site sees it (the player's local calendar). */
  const localDay = (page: Page) =>
    page.evaluate(() => {
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    });

  test('a game played today on another device shows as played on the home page, with no hint saved here', async ({ page }) => {
    const fake = await fakeServer(page, { signedIn: true });
    await page.goto('/about');
    fake.scores.push({ day: await localDay(page), game: 'flag-dash', pct: 85 });
    await page.goto('/');
    await expect(page.locator('.routes a[href="/games/flag-dash"] .route-status-text')).toHaveText('Grade A-', { timeout: 3000 });
    await expect(page.locator('.routes a[href="/games/fact-or-fib"] .route-status-text')).toHaveText('Not played today');
    expect(await hint(page)).toBe('true');
  });

  test('one play a day: a game played on another device shows its grade, not the board', async ({ page, problems }) => {
    const fake = await fakeServer(page, { signedIn: true });
    await page.goto('/about');
    fake.scores.push({ day: await localDay(page), game: 'flag-dash', pct: 85 });
    await page.goto('/games/flag-dash');
    const card = page.locator('#played-card');
    await expect(card).toBeVisible({ timeout: 3000 });
    await expect(card.locator('.grade-letter')).toHaveText('A-');
    await expect(card.locator('.grade-name')).toHaveText('Global Citizen');
    await expect(card.locator('.grade-pct')).toHaveText('85% of a perfect game');
    await expect(card.locator('.played-note')).toContainText('One play a day');
    await expect(card.locator('.result-home')).toBeVisible();
    // No way to play it again here.
    await expect(page.locator('#board')).toBeHidden();
    await expect(page.getByRole('button', { name: 'Start' })).toBeHidden();
    await expect(card.locator('.up-next-row').first()).toBeVisible();
    expect(calls(fake, 'save')).toHaveLength(0);
    await expectNoSidewaysScroll(page);
    await page.goto('/');
    await expect(page.locator('.routes a[href="/games/flag-dash"] .route-status-text')).toHaveText('Grade A-');
    expect(problems).toEqual([]);
  });

  test('a game started just before the account score arrives is locked, and its hidden replay is never saved', async ({ page, problems }) => {
    const fake = await fakeServer(page, { signedIn: true });
    await page.goto('/about');
    fake.scores.push({ day: await localDay(page), game: 'flag-dash', pct: 90 });
    await setHint(page, true);
    // The account's history is slow to arrive on this device.
    await page.route('**/api/account?a=history*', async (route) => {
      await new Promise((r) => setTimeout(r, 1500));
      await route.fallback();
    });
    await page.goto('/games/flag-dash');
    await page.getByRole('button', { name: 'Start' }).click();
    await expect(page.locator('#played-card')).toBeVisible({ timeout: 5000 });
    // The timer runs out on the hidden board.
    await editState(page, 'flag-dash', (s) => (s.startedAt = Date.now() - 46_000));
    await expect(page.locator('#played-card .grade-pct')).toHaveText('90% of a perfect game', { timeout: 5000 });
    await page.waitForTimeout(1500);
    expect(calls(fake, 'save')).toHaveLength(0);
    await page.goto('/');
    await expect(page.locator('.routes a[href="/games/flag-dash"] .route-status-text')).toHaveText(/^Grade A/);
    expect(problems).toEqual([]);
  });

  test('on a shared device, signing out removes the copied scores and they never reach the next account', async ({ page }) => {
    const fake = await fakeServer(page, { signedIn: true });
    await page.goto('/about');
    const day = await localDay(page);
    fake.scores.push({ day, game: 'flag-dash', pct: 85 });
    await page.goto('/');
    await expect(page.locator('.routes a[href="/games/flag-dash"] .route-status-text')).toHaveText('Grade A-', { timeout: 3000 });
    await page.goto('/settings');
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByRole('link', { name: /^Sign in/ })).toBeVisible();
    await page.goto('/');
    await expect(page.locator('.routes a[href="/games/flag-dash"] .route-status-text')).toHaveText('Not played today');
    await page.goto('/games/flag-dash');
    await expect(page.locator('#played-card')).toHaveCount(0);
    // Someone else signs in here: the first person's score is not uploaded into their account.
    // (An older copied score left by a version before this fix must not be uploaded either.)
    fake.scores = [];
    await page.evaluate(() => localStorage.setItem('gg:summary:2026-01-01', JSON.stringify({ 'flag-dash': { pct: 70, grade: 'B-', from: 'account' } })));
    await page.goto('/account');
    await page.getByLabel('Email', { exact: true }).fill(EMAIL);
    await page.getByRole('button', { name: 'Email me a code' }).click();
    await page.getByLabel('6-digit code').fill(GOOD_CODE);
    // Signing in uploads this device's scores before the page switches, so they are all sent by now.
    await expect(page.locator('h1')).toHaveText('Your profile', { timeout: 5000 });
    expect(calls(fake, 'save').flatMap((c) => (c.body?.scores as unknown[]) ?? [])).toEqual([]);
  });

  test('signed out players are asked once per visit, and nothing is pulled', async ({ page }) => {
    const fake = await fakeServer(page, { signedIn: false });
    await page.goto('/');
    await expect.poll(() => calls(fake, 'me').length).toBe(1);
    await page.goto('/games/flag-dash');
    await expect(page.getByRole('button', { name: 'Start' })).toBeVisible();
    // Give any extra account call time to show up (none should).
    await page.waitForTimeout(1000);
    expect(calls(fake, 'me')).toHaveLength(1);
    expect(calls(fake, 'history')).toHaveLength(0);
    await expect(page.locator('#played-card')).toHaveCount(0);
  });
});

test.describe('Home Screen app sign-in note (2026-12-10)', () => {
  /** Pretend this page was opened from the Home Screen of an iPhone. */
  const asHomeScreenApp = (page: Page) =>
    page.addInitScript(() => {
      Object.defineProperty(navigator, 'standalone', { value: true, configurable: true });
      Object.defineProperty(navigator, 'platform', { value: 'MacIntel', configurable: true });
      Object.defineProperty(navigator, 'maxTouchPoints', { value: 5, configurable: true });
    });

  test('signed out in the app: the home page says to sign in once here, and it can be waved off', async ({ page }) => {
    await asHomeScreenApp(page);
    await fakeServer(page, { signedIn: false });
    await page.goto('/');
    const note = page.locator('.app-signin');
    await expect(note).toContainText('keeps its own sign-in, separate from Safari', { timeout: 3000 });
    await expect(note.getByRole('link')).toHaveAttribute('href', '/account');
    await expectNoSidewaysScroll(page);
    await note.getByRole('button', { name: 'Not now' }).click();
    await expect(note).toHaveCount(0);
    await page.reload();
    await page.waitForTimeout(800);
    await expect(page.locator('.app-signin')).toHaveCount(0);
  });

  test('the sign-in page in the app explains the separate sign-in', async ({ page }) => {
    await asHomeScreenApp(page);
    await fakeServer(page, { signedIn: false });
    await page.goto('/account');
    await expect(page.locator('.account-lede')).toContainText('This Home Screen app keeps its own sign-in');
  });

  test('no note in an app installed from a laptop browser (it shares the browser sign-in)', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'standalone', { value: true, configurable: true });
      Object.defineProperty(navigator, 'userAgent', { value: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0', configurable: true });
      Object.defineProperty(navigator, 'platform', { value: 'Win32', configurable: true });
      Object.defineProperty(navigator, 'maxTouchPoints', { value: 0, configurable: true });
    });
    await fakeServer(page, { signedIn: false });
    await page.goto('/');
    await expect(page.locator('.routes a[href="/games/flag-dash"] .route-status-text')).toBeVisible();
    await page.waitForTimeout(800);
    await expect(page.locator('.app-signin')).toHaveCount(0);
  });

  test('no note in the app when the account check fails (it might be a signed-in player)', async ({ page }) => {
    await asHomeScreenApp(page);
    await fakeServer(page, { signedIn: true, meStatus: 500 });
    await page.goto('/');
    await expect(page.locator('.routes a[href="/games/flag-dash"] .route-status-text')).toBeVisible();
    await page.waitForTimeout(800);
    await expect(page.locator('.app-signin')).toHaveCount(0);
  });

  test('no note in a normal browser tab, or when signed in', async ({ page, browser }) => {
    await fakeServer(page, { signedIn: false });
    await page.goto('/');
    await expect(page.locator('.routes a[href="/games/flag-dash"] .route-status-text')).toBeVisible();
    await page.waitForTimeout(800);
    await expect(page.locator('.app-signin')).toHaveCount(0);

    const ctx = await browser.newContext();
    const app = await ctx.newPage();
    await asHomeScreenApp(app);
    await fakeServer(app, { signedIn: true });
    await app.goto(page.url());
    await expect(app.locator('.routes a[href="/games/flag-dash"] .route-status-text')).toBeVisible();
    await app.waitForTimeout(800);
    await expect(app.locator('.app-signin')).toHaveCount(0);
    await ctx.close();
  });
});
