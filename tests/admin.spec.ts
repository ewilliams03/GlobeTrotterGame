// The owner's dashboard (/admin): the Push health tile says what is wrong with reminders in words,
// so a broken key in Vercel shows up there instead of failing in silence. /api/stats is answered by
// a fake, so nothing real is read.
import { test, expect } from './helpers';

const KEY = 'test-admin-key';

function stats(reach: Record<string, unknown>) {
  const day = { day: '2026-12-14', visitors: 10, players: 8, views: 30, secs: 600, feedback: 0, games: 12, signups: 1, signins: 2 };
  return {
    range: { from: '2026-12-14', to: '2026-12-14', days: 1 },
    summary: { visitors: 10, players: 8, views: 30, games: 12, feedback: 0, secs: 600, visitorDays: 10 },
    series: [day],
    pages: { '/': 30 },
    refs: {},
    devices: {},
    games: [],
    accounts: { total: 5, signups: 1, signins: 2, activeSignedIn: 3 },
    reach: { remindersTurnedOn: 1, remindersSent: 0, streakEmailsSent: 0, devicesWithReminders: 2, emailOptIns: 1, pushFailures: {}, lastReminderRun: null, cronRefused: null, ...reach },
    sources: [],
  };
}

async function open(page: import('@playwright/test').Page, reach: Record<string, unknown>) {
  await page.addInitScript((k) => sessionStorage.setItem('gg-admin-key', k), KEY);
  await page.route('**/api/stats**', (r) => r.fulfill({ json: stats(reach) }));
  await page.goto('/admin');
  return page.locator('.ad-kpi').filter({ has: page.locator('.ad-kpi-label', { hasText: 'Push health' }) });
}

test('Push health names a broken key and the fix', async ({ page, problems }) => {
  const tile = await open(page, { keyProblem: 'VAPID_PRIVATE_KEY is 65 bytes long; a private key is 32. It holds the public key.', pushFailures: { keys: 3 } });
  await expect(tile.locator('.ad-kpi-value')).toHaveText('Keys broken');
  await expect(tile.locator('.ad-kpi-note')).toContainText('It holds the public key. Run npm run keys and paste the new pair into Vercel.');
  await expect(tile.locator('.ad-kpi-note')).toContainText('our keys ×3');
  expect(problems).toEqual([]);
});

test('Push health with working keys reports the daily run', async ({ page, problems }) => {
  const tile = await open(page, { keyProblem: null, lastReminderRun: { at: new Date().toISOString(), checked: 2, due: 1, sent: 1, failed: 0 } });
  await expect(tile.locator('.ad-kpi-value')).toHaveText('OK');
  await expect(tile.locator('.ad-kpi-note')).toContainText('1 due, 1 sent');
  expect(problems).toEqual([]);
});
