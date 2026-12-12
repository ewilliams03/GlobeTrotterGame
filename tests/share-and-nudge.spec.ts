// TEMPORARY qa-reviewer checks; not part of the change.
import { test, expect } from './helpers';
import { fakeAccount, callsTo, localDay } from './fake-account';
import { dayKey } from '../src/shared/daily';

const captureShare = () => {
  (window as unknown as { shared: unknown[] }).shared = [];
  Object.defineProperty(Navigator.prototype, 'share', {
    configurable: true,
    value: (data: unknown) => {
      (window as unknown as { shared: unknown[] }).shared.push(data);
      return Promise.resolve();
    },
  });
};

async function sharedText(page: import('@playwright/test').Page, project: string): Promise<string> {
  if (project === 'laptop') {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.locator('#share').click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain('Trotle');
    return page.evaluate(() => navigator.clipboard.readText());
  }
  await page.locator('#share').click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { shared: unknown[] }).shared.length)).toBe(1);
  return page.evaluate(() => ((window as unknown as { shared: { text: string }[] }).shared[0]).text);
}

for (const game of ['flag-forge', 'outline-sketch'] as const) {
  test(`${game}: shared text has round scores and never names today's countries`, async ({ page, problems }, info) => {
    await page.addInitScript(captureShare);
    const resp = page.waitForResponse((r) => new RegExp(`/data/${game}/\\d+\\.json$`).test(r.url()));
    await page.goto(`/games/${game}`);
    const day = await (await resp).json();
    const items: { code: string; name: string; spec?: unknown }[] = game === 'flag-forge' ? day.flags : day.countries;
    const scores = [100, 65, 30, 85, 55, 10].slice(0, items.length - 1).concat(0);
    const state =
      game === 'flag-forge'
        ? { attempts: items.map((f, i) => ({ spec: f.spec, score: scores[i], hinted: false })), cursor: items.length - 1, done: true, counted: true, fp: items.map((f) => f.code).join() }
        : {
            attempts: items.map((r, i) => ({ picks: [r.code], pickScore: Math.min(50, scores[i]), pin: [0, 0], placeScore: Math.max(0, scores[i] - 50), km: 10, hintPick: false, hintPlace: false })),
            cursor: items.length - 1,
            done: true,
            counted: true,
            fp: `drop:${items.map((r) => r.code).join()}`,
          };
    const key = `gg:${game}:day:${dayKey(new Date(await page.evaluate(() => Date.now())))}`;
    await page.evaluate(([k, v]) => localStorage.setItem(k, v), [key, JSON.stringify(state)] as const);
    await page.reload();
    await expect(page.locator('#share')).toBeVisible();
    const text = await sharedText(page, info.project.name);
    console.log(`--- ${game} [${info.project.name}]\n${text}`);
    for (const it of items) expect(text, `names ${it.name}`).not.toContain(it.name);
    expect(text).toContain('🟩 100');
    expect(text).toContain('⬛ 0');
    expect(problems).toEqual([]);
  });
}

const friends = [
  { id: 'gone-uid-001', name: 'lee', streak: 9, sday: localDay(-5), today: {}, nudgeable: false, nudged: false },
];

test('nudge for a friend with no reminders: share sheet on iPhone, clipboard on laptop; no server call', async ({ page, problems }, info) => {
  const fake = await fakeAccount(page, { friends });
  if (info.project.name === 'iphone') await page.addInitScript(captureShare);
  else await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/friends');
  const lee = page.locator('#fr-today .fr-li').filter({ hasText: 'lee' });
  await lee.getByRole('button', { name: 'Nudge lee to play today' }).click();
  if (info.project.name === 'iphone') {
    await expect(lee.locator('.fr-status')).toHaveText('Sent from your phone.');
    const s = await page.evaluate(() => (window as unknown as { shared: { text: string }[] }).shared);
    expect(s).toHaveLength(1);
    expect(s[0].text).toMatch(/^Your move on Trotle today\. https?:\/\/[^ ]+\/\?src=nudge&c=share$/);
  } else {
    await expect(lee.locator('.fr-status')).toContainText('so a message is copied');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('/?src=nudge&c=share');
  }
  // Still tappable: a second tap shares again rather than claiming "Nudged".
  await expect(lee.getByRole('button', { name: 'Nudge lee to play today' })).toBeEnabled();
  expect(callsTo(fake, 'nudge')).toHaveLength(0);
  expect(problems).toEqual([]);
});

test('nudge share sheet cancelled on iPhone: no message, no server call', async ({ page, problems }, info) => {
  test.skip(info.project.name !== 'iphone', 'share sheet is phone-only');
  const fake = await fakeAccount(page, { friends });
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'share', { configurable: true, value: () => Promise.reject(new DOMException('x', 'AbortError')) });
  });
  await page.goto('/friends');
  const lee = page.locator('#fr-today .fr-li').filter({ hasText: 'lee' });
  await lee.getByRole('button', { name: 'Nudge lee to play today' }).click();
  await expect(lee.locator('.fr-status')).toHaveText('');
  expect(callsTo(fake, 'nudge')).toHaveLength(0);
  expect(problems).toEqual([]);
});

test('friend profile sheet: Nudge for a friend with no reminders shares instead', async ({ page, problems }, info) => {
  const fake = await fakeAccount(page, { friends });
  if (info.project.name === 'iphone') await page.addInitScript(captureShare);
  else await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/friends');
  await page.locator('#fr-today .fr-li').filter({ hasText: 'lee' }).locator('.fr-open').click();
  const sheet = page.getByRole('dialog');
  const b = sheet.getByRole('button', { name: /^Nudge/ });
  await expect(b).toBeVisible();
  await b.click();
  await expect(sheet.locator('.fr-status')).toHaveText(info.project.name === 'iphone' ? 'Sent from your phone.' : /so a message is copied/);
  expect(callsTo(fake, 'nudge')).toHaveLength(0);
  expect(problems).toEqual([]);
});
