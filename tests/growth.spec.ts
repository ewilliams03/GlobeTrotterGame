// Growth features: where players come from (outreach tracking).
import { test, expect, editState } from './helpers';
import type { Page, Request } from '@playwright/test';
import { fakeAccount } from './fake-account';

/** Answer /api/track like the server: views get { eu }, everything else 204. Collects every event. */
async function fakeTrack(page: Page, eu: boolean) {
  const events: Record<string, unknown>[] = [];
  await page.route('**/api/track**', async (route) => {
    const req: Request = route.request();
    let ev: Record<string, unknown> = {};
    try {
      ev = req.postDataJSON();
    } catch {
      /* beacon or empty */
    }
    if (!ev) return route.fulfill({ status: 204 });
    events.push(ev);
    if (ev.t === 'view') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ eu }) });
    return route.fulfill({ status: 204 });
  });
  return events;
}
const origin = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('gg:origin') || 'null'));

test.describe('outreach tracking', () => {
  test('a tagged link is remembered, removed from the address bar and sent with views and finished games', async ({ page, problems }) => {
    const events = await fakeTrack(page, false);
    await page.goto('/?src=reddit&c=r-geography-1215');
    await expect.poll(() => origin(page)).toMatchObject({ src: 'reddit', c: 'r-geography-1215' });
    expect(new URL(page.url()).search).toBe('');
    const first = events.find((e) => e.t === 'view');
    expect(first).toMatchObject({ src: 'reddit', c: 'r-geography-1215', first: true });

    const o = await origin(page);
    expect(o.vid).toMatch(/^[A-Za-z0-9_-]{22}$/);

    // A later visit is not a first visit, and a plain visit keeps the original source.
    await page.goto('/about');
    await expect.poll(() => events.filter((e) => e.t === 'view').length).toBe(2);
    const second = events.filter((e) => e.t === 'view')[1];
    expect(second.first).toBeUndefined();
    expect((await origin(page)).src).toBe('reddit');
    expect(problems).toEqual([]);
  });

  test('in the EU/UK nothing is saved on the device', async ({ page, problems }) => {
    const events = await fakeTrack(page, true);
    await page.goto('/?src=reddit&c=test');
    await expect.poll(() => events.length).toBeGreaterThan(0);
    await page.waitForLoadState('networkidle');
    expect(await origin(page)).toBeNull();
    expect(new URL(page.url()).search).toBe('');
    expect(problems).toEqual([]);
  });

  test('finished games carry the source and the first-play-of-the-day flag once', async ({ page, problems }) => {
    const events = await fakeTrack(page, false);
    await page.goto('/');
    await page.evaluate(() =>
      localStorage.setItem('gg:origin', JSON.stringify({ src: 'tiktok', c: 'launch', day: '2026-12-01', vid: 'AAAAAAAAAAAAAAAAAAAAAA' })),
    );
    // Flag Dash is the quickest game to finish: start it, then move its start time past 45 seconds.
    await page.goto('/games/flag-dash');
    await page.getByRole('button', { name: 'Start' }).click();
    await editState(page, 'flag-dash', (s) => (s.startedAt = Date.now() - 46_000));
    await expect(page.locator('#result')).toBeVisible();
    await expect.poll(() => events.find((e) => e.t === 'finish')).toBeTruthy();
    const fin = events.find((e) => e.t === 'finish')!;
    expect(fin).toMatchObject({ src: 'tiktok', c: 'launch', fd: '2026-12-01', vid: 'AAAAAAAAAAAAAAAAAAAAAA', dayFirst: true });
    expect(problems).toEqual([]);
  });

  test('Global Privacy Control: views carry no source and nothing is saved', async ({ page, problems }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'globalPrivacyControl', { value: true }));
    const events = await fakeTrack(page, false);
    await page.goto('/?src=reddit');
    await page.goto('/about');
    await expect.poll(() => events.filter((e) => e.t === 'view').length).toBe(2);
    for (const v of events.filter((e) => e.t === 'view')) {
      expect(v.src).toBeUndefined();
      expect(v.first).toBeUndefined();
    }
    expect(await origin(page)).toBeNull();
    // Not even this tab's session storage keeps the link's tag, but the address bar is tidied.
    expect(await page.evaluate(() => sessionStorage.getItem('gg:arrival'))).toBeNull();
    expect(new URL(page.url()).search).toBe('');
    expect(problems).toEqual([]);
  });

  test('reminder offers stay hidden while the server has no push key', async ({ page, problems }) => {
    await page.route('**/api/push?a=key', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"Reminders are not available yet."}' }));
    await page.goto('/');
    await page.evaluate(() => {
      const d = (n: number) => {
        const t = new Date();
        t.setDate(t.getDate() - n);
        return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
      };
      [1, 2].forEach((n) => localStorage.setItem(`gg:summary:${d(n)}`, JSON.stringify({ 'flag-dash': { pct: 60 } })));
    });
    await page.reload();
    await expect(page.locator('#report-streak')).toContainText('2-day streak');
    await page.waitForLoadState('networkidle');
    await expect(page.locator('#report-remind .remind')).toHaveCount(0);
    expect(problems).toEqual([]);
  });

  test("a quick tap into a game keeps the link's source", async ({ page, problems }) => {
    // The server's first reply never arrives in time: the next page must still say "reddit".
    const events: Record<string, unknown>[] = [];
    let held = true;
    await page.route('**/api/track**', async (route) => {
      const ev = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
      events.push(ev);
      if (ev.t === 'view' && held) {
        held = false;
        return route.abort();
      }
      return route.fulfill(ev.t === 'view' ? { status: 200, contentType: 'application/json', body: '{"eu":false}' } : { status: 204 });
    });
    await page.goto('/?src=reddit&c=quick');
    await page.goto('/games/flag-dash');
    await expect.poll(() => origin(page)).toMatchObject({ src: 'reddit', c: 'quick' });
    expect(problems).toEqual([]);
  });

  test('players from before this was recorded are not counted as new', async ({ page, problems }) => {
    const events = await fakeTrack(page, false);
    await page.goto('/about');
    await page.evaluate(() => {
      localStorage.removeItem('gg:origin');
      localStorage.setItem('gg:summary:2026-12-01', JSON.stringify({ 'flag-dash': { pct: 50 } }));
    });
    events.length = 0;
    await page.goto('/');
    await expect.poll(() => origin(page)).toMatchObject({ src: 'existing', old: true });
    expect(events.find((e) => e.t === 'view')?.first).toBeUndefined();
    expect(problems).toEqual([]);
  });

  test("the privacy page's switch stops measuring this device, and clearing data keeps it off", async ({ page, problems }) => {
    const events = await fakeTrack(page, false);
    await page.goto('/privacy?src=reddit');
    await expect.poll(() => origin(page)).not.toBeNull();
    await page.getByRole('button', { name: "Don't measure this device" }).click();
    await expect(page.locator('#no-measure-msg')).toContainText('anonymous totals');
    expect(await origin(page)).toBeNull();
    await page.getByRole('button', { name: 'Clear my game data on this device' }).click();
    events.length = 0;
    await page.goto('/?src=tiktok');
    await expect.poll(() => events.filter((e) => e.t === 'view').length).toBe(1);
    expect(events[0].src).toBeUndefined();
    expect(await origin(page)).toBeNull();
    await page.goto('/privacy');
    await expect(page.getByRole('button', { name: 'Measure this device again' })).toBeVisible();
    expect(problems).toEqual([]);
  });
});

/* ---------- Streaks and reminders ---------- */
const localDay = (offset: number) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
/**
 * Headless Chrome always reports notifications as blocked. Behave like a normal browser that
 * hasn't been asked yet, and grants permission when asked.
 */
async function normalNotifications(page: Page) {
  await page.addInitScript(() => {
    if (!('Notification' in window)) return;
    let perm: NotificationPermission = 'default';
    Object.defineProperty(Notification, 'permission', { get: () => perm });
    Notification.requestPermission = async () => (perm = 'granted');
  });
  // ...on a site whose server has reminders set up.
  await page.route('**/api/push?a=key', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ key: `B${'A'.repeat(86)}` }) }));
}
/** Pretend this device finished a game on each of the given days (0 = today, -1 = yesterday...). */
async function playedOn(page: Page, offsets: number[]) {
  const days = offsets.map(localDay);
  await page.evaluate((list) => list.forEach((d) => localStorage.setItem(`gg:summary:${d}`, JSON.stringify({ 'flag-dash': { pct: 60, grade: 'C+' } }))), days);
}

test.describe('streaks', () => {
  test('home shows a live streak, warns before it breaks, and offers a reminder', async ({ page, problems }, info) => {
    await normalNotifications(page);
    await page.goto('/');
    await playedOn(page, [-1, -2, -3]);
    await page.reload();
    const streak = page.locator('#report-streak');
    await expect(streak).toContainText('3-day streak');
    await expect(page.locator('#report-note')).toHaveText('Play any game today to keep it going.');
    await expect(page.locator('#report-note')).toBeVisible();
    if (info.project.name === 'iphone') {
      // A phone in a Safari tab: the app comes first (reminders only work from there on iPhone).
      const card = page.locator('#report-remind .install');
      await expect(card).toBeVisible();
      await expect(page.locator('#report-remind .remind')).toHaveCount(0);
      await card.getByRole('button', { name: 'Add to Home Screen' }).click();
      await expect(card.locator('.install-steps li')).toHaveCount(3);
      await expect(card.locator('.install-steps')).toContainText('Add to Home Screen');
    } else {
      await expect(page.locator('#report-remind .remind')).toBeVisible();
      await expect(page.locator('#report-remind .remind-btn')).toHaveText('Turn on reminders');
      // Not interested: the X puts it away, and it stays away.
      await page.locator('#report-remind .remind-close').click();
      await expect(page.locator('#report-remind .remind')).toHaveCount(0);
      await page.reload();
      await expect(streak).toContainText('3-day streak');
      await expect(page.locator('#report-remind .remind')).toHaveCount(0);
    }
    expect(problems).toEqual([]);
  });

  test('a broken streak shows the best one instead', async ({ page, problems }) => {
    await page.goto('/');
    await playedOn(page, [-3, -4, -5, -6]);
    await page.reload();
    await expect(page.locator('#report-streak')).toBeEmpty();
    await expect(page.locator('#report-note')).toHaveText('Best streak: 4 days. Play any game to start a new one.');
    await expect(page.locator('#report-note')).toBeVisible();
    await expect(page.locator('#report-remind .remind')).toHaveCount(0);
    expect(problems).toEqual([]);
  });

  test('finishing a game shows a simple results card and extends the streak in the shared text', async ({ page, context, problems }, info) => {
    await normalNotifications(page);
    await page.goto('/');
    await playedOn(page, [-1]);
    await page.goto('/games/flag-dash');
    await page.getByRole('button', { name: 'Start' }).click();
    await editState(page, 'flag-dash', (s) => (s.startedAt = Date.now() - 46_000));
    // The card stays simple: grade, its name, the score and today's standing; no streak or reminder clutter.
    await expect(page.locator('#result .grade-name')).toHaveText(/Globetrotter|Global Citizen|Explorer|Backpacker|Day Tripper|Tourist/);
    await expect(page.locator('#result .grade-rank')).toContainText(/^Top \d+% of players today$/);
    await expect(page.locator('#result .remind')).toHaveCount(0);
    if (info.project.name === 'laptop') {
      await context.grantPermissions(['clipboard-read', 'clipboard-write']);
      await page.locator('#share').click();
      await expect(page.locator('#result-msg')).toContainText('copied');
      const text = await page.evaluate(() => navigator.clipboard.readText());
      const origin = await page.evaluate(() => location.origin);
      expect(text.endsWith(`2-day streak\n${origin}/games/flag-dash?src=share`)).toBe(true);
    }
    expect(problems).toEqual([]);
  });

  test('turning on reminders subscribes this device (laptop browser)', async ({ page, context, problems }, info) => {
    test.skip(info.project.name !== 'laptop', 'iPhone needs the Home Screen app; covered above');
    await normalNotifications(page);
    // Headless browsers have no push service: stand in for it.
    await page.addInitScript(() => {
      const json = { endpoint: 'https://fcm.googleapis.com/fcm/send/test', keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } };
      const fake = { endpoint: json.endpoint, toJSON: () => json, unsubscribe: async () => true };
      PushManager.prototype.subscribe = async () => fake as unknown as PushSubscription;
      PushManager.prototype.getSubscription = async () => null;
    });
    const calls: { action: string; body: Record<string, unknown> | null }[] = [];
    await page.route('**/api/push**', async (route) => {
      const action = new URL(route.request().url()).searchParams.get('a') ?? '';
      let body = null;
      try {
        body = route.request().postDataJSON();
      } catch {
        /* GET */
      }
      calls.push({ action, body });
      if (action === 'key') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ key: `B${'A'.repeat(86)}` }) });
      if (action === 'test') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ sent: true, status: 201 }) });
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, id: 'a'.repeat(32) }) });
    });
    await page.goto('/');
    await playedOn(page, [-1, -2]);
    await page.reload();
    await page.locator('#report-remind .remind-btn').click();
    await expect(page.locator('#report-remind .remind-text')).toContainText('Reminders are on');
    // A test notification goes out at once, so you see reminders work.
    await expect(page.locator('#report-remind .remind-status')).toHaveText('Done. A test notification is on its way.');
    expect(calls.filter((c) => c.action === 'test').map((c) => c.body)).toEqual([{ id: 'a'.repeat(32) }]);
    expect(calls.findIndex((c) => c.action === 'test')).toBeGreaterThan(calls.findIndex((c) => c.action === 'subscribe'));
    const sub = calls.find((c) => c.action === 'subscribe');
    expect(sub?.body).toMatchObject({ streak: 2, last: localDay(-1) });
    expect(typeof sub?.body?.tz).toBe('string');
    // The key it signed up with is kept, so a new key on the server later means signing up again.
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('gg:push') || 'null'))).toEqual({ id: 'a'.repeat(32), key: `B${'A'.repeat(86)}` });
    expect(problems).toEqual([]);
  });
});

test.describe('reminder test notifications', () => {
  test.skip(({ isMobile }) => isMobile, 'iPhone needs the Home Screen app; the laptop browser covers the controls');

  /** A laptop whose reminders are already on, with a server that answers a test as `test` says. */
  async function remindersOn(page: Page, test: { sent: boolean; status: number } | { error: string }, code = 200) {
    await fakeAccount(page, { signedIn: false });
    await page.addInitScript(() => {
      Object.defineProperty(Notification, 'permission', { get: () => 'granted' });
      localStorage.setItem('gg:push', JSON.stringify({ id: 'b'.repeat(32) }));
    });
    const calls: { action: string; body: unknown }[] = [];
    // After fakeAccount, so this wins over its "reminders off" reply.
    await page.route('**/api/push**', async (route) => {
      const action = new URL(route.request().url()).searchParams.get('a') ?? '';
      calls.push({ action, body: route.request().method() === 'POST' ? route.request().postDataJSON() : null });
      if (action === 'key') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ key: `B${'A'.repeat(86)}` }) });
      if (action === 'test') return route.fulfill({ status: code, contentType: 'application/json', body: JSON.stringify(test) });
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
    });
    return calls;
  }

  test('Settings: send a test notification to this device', async ({ page, problems }) => {
    const calls = await remindersOn(page, { sent: true, status: 201 });
    await page.goto('/settings');
    await expect(page.locator('#st-remind')).toBeChecked();
    const row = page.getByRole('button', { name: /^Send a test notification/ });
    await row.click();
    await expect(row).toContainText('Sent. It should arrive in a few seconds.');
    expect(calls.filter((c) => c.action === 'test').map((c) => c.body)).toEqual([{ id: 'b'.repeat(32) }]);
    // Turned off: the test row goes away with them.
    await page.locator('#st-remind').uncheck();
    await expect(row).toBeHidden();
    expect(problems).toEqual([]);
  });

  test('Settings: a phone signed up under old server keys signs up again before the test, so it arrives', async ({ page, problems }) => {
    const calls = await remindersOn(page, { sent: true, status: 201 });
    // This phone signed up before the server's keys were replaced: its subscription carries the old key.
    await page.addInitScript(() => {
      const w = window as unknown as { unsubscribed: number };
      w.unsubscribed = 0;
      const sub = (endpoint: string, firstByte: number) => {
        const json = { endpoint, keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } };
        const applicationServerKey = new Uint8Array(65).fill(firstByte === 4 ? 0 : 7);
        applicationServerKey[0] = 4;
        return { endpoint, options: { applicationServerKey: applicationServerKey.buffer }, toJSON: () => json, unsubscribe: async () => ((w.unsubscribed += 1), true) };
      };
      PushManager.prototype.getSubscription = async () => sub('https://web.push.apple.com/old', 7) as unknown as PushSubscription;
      PushManager.prototype.subscribe = async () => sub('https://web.push.apple.com/new', 4) as unknown as PushSubscription;
    });
    await page.route('**/api/push?a=subscribe', (route) => {
      calls.push({ action: 'subscribe', body: route.request().postDataJSON() });
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, id: 'c'.repeat(32) }) });
    });
    await page.goto('/settings');
    await page.evaluate(async () => {
      await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      await navigator.serviceWorker.ready;
    });
    const row = page.getByRole('button', { name: /^Send a test notification/ });
    await row.click();
    await expect(row).toContainText('Sent. It should arrive in a few seconds.');
    // The old subscription is dropped, a new one is made with the server's key, and the test goes to it.
    expect(await page.evaluate(() => (window as unknown as { unsubscribed: number }).unsubscribed)).toBe(1);
    expect(calls.find((c) => c.action === 'subscribe')?.body).toMatchObject({ sub: { endpoint: 'https://web.push.apple.com/new' } });
    expect(calls.filter((c) => c.action === 'unsubscribe').map((c) => c.body)).toEqual([{ id: 'b'.repeat(32) }]);
    expect(calls.filter((c) => c.action === 'test').map((c) => c.body)).toEqual([{ id: 'c'.repeat(32) }]);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('gg:push') || 'null'))).toEqual({ id: 'c'.repeat(32), key: `B${'A'.repeat(86)}` });
    // Next time nothing changes: the stored key matches, so the test goes straight out.
    await row.click();
    await expect.poll(() => calls.filter((c) => c.action === 'test').length).toBe(2);
    expect(calls.filter((c) => c.action === 'subscribe')).toHaveLength(1);
    expect(calls.filter((c) => c.action === 'test').map((c) => c.body)).toEqual([{ id: 'c'.repeat(32) }, { id: 'c'.repeat(32) }]);
    expect(problems).toEqual([]);
  });

  test('Settings: a sign-up that never reached the server is finished on the next tap, not stuck on the old record', async ({ page }) => {
    const calls = await remindersOn(page, { sent: true, status: 201 });
    // The browser keeps whatever subscription was made last, as a real one does.
    await page.addInitScript(() => {
      const w = window as unknown as { current: unknown };
      const sub = (endpoint: string, fill: number) => {
        const json = { endpoint, keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } };
        const applicationServerKey = new Uint8Array(65).fill(fill);
        applicationServerKey[0] = 4;
        return { endpoint, options: { applicationServerKey: applicationServerKey.buffer }, toJSON: () => json, unsubscribe: async () => ((w.current = null), true) };
      };
      w.current = sub('https://web.push.apple.com/old', 7);
      PushManager.prototype.getSubscription = async () => w.current as PushSubscription;
      PushManager.prototype.subscribe = async () => ((w.current = sub('https://web.push.apple.com/new', 0)), w.current as PushSubscription);
    });
    // The first sign-up is lost on the way (phone asleep, network gone, a server hiccup).
    let tries = 0;
    await page.route('**/api/push?a=subscribe', (route) => {
      tries += 1;
      calls.push({ action: 'subscribe', body: route.request().postDataJSON() });
      return tries === 1
        ? route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'Something went wrong. Please try again.' }) })
        : route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, id: 'c'.repeat(32) }) });
    });
    await page.goto('/settings');
    await page.evaluate(async () => {
      await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      await navigator.serviceWorker.ready;
    });
    const row = page.getByRole('button', { name: /^Send a test notification/ });
    for (let i = 1; i <= 2; i++) {
      await row.click();
      await expect.poll(() => calls.filter((c) => c.action === 'test').length).toBe(i);
    }
    // The second tap registers the new address (already on the new key) and the test goes to it.
    expect(calls.filter((c) => c.action === 'subscribe').map((c) => (c.body as { sub: { endpoint: string }; renew?: boolean }).sub.endpoint)).toEqual(['https://web.push.apple.com/new', 'https://web.push.apple.com/new']);
    expect(calls.filter((c) => c.action === 'subscribe').every((c) => (c.body as { renew?: boolean }).renew === true)).toBe(true);
    expect(calls.filter((c) => c.action === 'test').map((c) => c.body)).toEqual([{ id: 'b'.repeat(32) }, { id: 'c'.repeat(32) }]);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('gg:push') || 'null'))).toEqual({ id: 'c'.repeat(32), key: `B${'A'.repeat(86)}` });
  });

  test('Settings: a device that refuses the test says so, with the code', async ({ page, problems }) => {
    await remindersOn(page, { sent: false, status: 403 });
    await page.goto('/settings');
    const row = page.getByRole('button', { name: /^Send a test notification/ });
    await row.click();
    await expect(row).toContainText('this device didn’t accept a test notification (error 403)');
    expect(problems).toEqual([]);
  });

  test('Settings: a device the server has forgotten shows reminders off, not on with an error', async ({ page, problems }) => {
    const calls = await remindersOn(page, { error: 'Reminders are off on this device.' }, 404);
    await page.goto('/settings');
    await page.getByRole('button', { name: /^Send a test notification/ }).click();
    await expect(page.locator('#st-remind')).not.toBeChecked();
    await expect(page.getByRole('button', { name: /^Send a test notification/ })).toBeHidden();
    await expect(page.locator('label[for="st-remind"] .lg-sub')).toHaveText('Reminders were off on this device. Turn them on again to get them.');
    expect(await page.evaluate(() => localStorage.getItem('gg:push'))).toBeNull();
    expect(calls.map((c) => c.action)).toContain('unsubscribe');
    // The 404 reply is expected here; anything else would be a problem.
    expect(problems.filter((p) => !/404/.test(p))).toEqual([]);
  });
});
