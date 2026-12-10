// Growth features: where players come from (outreach tracking).
import { test, expect, editState } from './helpers';
import type { Page, Request } from '@playwright/test';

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
});
