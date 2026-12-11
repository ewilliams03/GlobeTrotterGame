// Control (/control): the owner's room for the agent team. Sign in with the admin key, see the team
// map and the pulse numbers, open an agent, leave an instruction, ask the assistant, and send a
// proposed instruction only after tapping Send. Also the agents' check-in form (/control?checkin).
// /api/agents and /api/stats are answered by a fake in the test, so nothing real is read or written.
import type { Page } from '@playwright/test';
import { test, expect, expectNoSidewaysScroll } from './helpers';

const KEY = 'test-admin-key';
const iso = (minsAgo: number) => new Date(Date.now() - minsAgo * 60_000).toISOString();

interface Call { action: string; method: string; body: Record<string, unknown> | null; headers: Record<string, string> }

function roster() {
  const A = (id: string, name: string, title: string, line: string, extra: Record<string, unknown> = {}) => ({
    id, name, title, line, where: 'Claude Code', role: `What ${name} does.`, schedule: 'Daily', status: null, log: [], orders: [], done: [], ...extra,
  });
  return {
    lines: [
      { id: 'growth', name: 'Growth', route: 1 },
      { id: 'quality', name: 'Quality', route: 2 },
      { id: 'content', name: 'Content', route: 3 },
      { id: 'ops', name: 'Operations', route: 4 },
    ],
    team: [
      A('duet', 'Claude Duet', 'Head of growth', 'growth', { head: true, status: { state: 'ok', summary: 'Morning brief sent.', at: iso(90) } }),
      A('growth-lead', 'Growth engineer', 'Site experiments', 'growth', {
        status: { state: 'warn', summary: 'Share card needs your yes.', report: 'Players up 18% on last week.', next: 'Tue 9am', at: iso(60 * 26) },
        orders: [{ id: 'o1', text: 'Build the streak chip.', at: iso(30) }],
      }),
      A('seo', 'Search', 'Evergreen pages', 'growth', { planned: true }),
      A('qa-reviewer', 'QA reviewer', 'Head of quality', 'quality', { head: true }),
      A('question-master', 'Question master', 'Head of content', 'content', { head: true }),
      A('ops', 'Operations', 'Costs and privacy', 'ops', { head: true, planned: true }),
    ],
    setup: { assistant: true, agentKey: true },
  };
}

async function fake(page: Page, opts: { goodKey?: string } = {}) {
  const goodKey = opts.goodKey ?? KEY;
  const calls: Call[] = [];
  const team = roster();
  await page.route('**/api/stats**', (r) => {
    if (r.request().headers()['x-admin-key'] !== goodKey) return r.fulfill({ status: 401, json: { error: 'Wrong key.' } });
    const series = Array.from({ length: 7 }, (_, i) => ({ day: `2026-12-0${i + 1}`, players: 10 + i, games: 20 + i, signups: 1 }));
    return r.fulfill({ json: { summary: { players: 99, games: 250 }, series } });
  });
  await page.route('**/api/agents**', async (r) => {
    const req = r.request();
    const action = new URL(req.url()).searchParams.get('a') ?? '';
    let body: Record<string, unknown> | null = null;
    try {
      body = req.postDataJSON();
    } catch {
      body = null;
    }
    calls.push({ action, method: req.method(), body, headers: req.headers() });
    if (['status', 'orders', 'done'].includes(action)) {
      if (req.headers()['x-agent-key'] !== 'agent-key-123') return r.fulfill({ status: 401, json: { error: 'That agent key is not right.' } });
      if (action === 'orders') return r.fulfill({ json: { orders: [{ id: 'o9', text: 'Pitch the classroom page.', at: iso(5) }] } });
      return r.fulfill({ json: { ok: true } });
    }
    if (req.headers()['x-admin-key'] !== goodKey) return r.fulfill({ status: 401, json: { error: 'Wrong key.' } });
    if (action === 'team') return r.fulfill({ json: team });
    if (action === 'order') {
      const agent = team.team.find((a) => a.id === body?.agent)!;
      (agent.orders as { id: string; text: string; at: string }[]).push({ id: `n${calls.length}`, text: String(body?.text), at: iso(0) });
      return r.fulfill({ json: { order: { id: 'x' } } });
    }
    if (action === 'ask') {
      return r.fulfill({
        json: {
          reply: 'A good week. 99 people finished a game. Want me to ask the QA reviewer to check iPhone?',
          proposals: [{ agent: 'qa-reviewer', instruction: 'Check every game on iPhone and report anything broken.' }],
        },
      });
    }
    return r.fulfill({ status: 400, json: { error: 'Unknown action.' } });
  });
  return calls;
}

/** Voice output off, so headless browsers never wait on speech. */
async function quiet(page: Page) {
  await page.addInitScript(() => localStorage.setItem('gg-control-voice', 'off'));
}

test.describe('Control', () => {
  test('a wrong key is refused, the right key opens the room', async ({ page, problems }) => {
    await quiet(page);
    await fake(page);
    await page.goto('/control');
    await expect(page.getByRole('heading', { name: /control/i }).first()).toBeVisible();
    await page.getByLabel(/admin key/i).fill('nope');
    await page.getByRole('button', { name: /open/i }).click();
    await expect(page.locator('#login-error')).toHaveText(/not right/i);
    await page.getByLabel(/admin key/i).fill(KEY);
    await page.getByRole('button', { name: /open/i }).click();
    await expect(page.locator('#room')).toBeVisible();
    await expect(page.locator('.ctl-station')).toHaveCount(6);
    await expect(page.locator('#kpis')).toContainText('99');
    await expect(page.locator('#team-meta')).toContainText('2 of 4 reporting');
    await expect(page.getByRole('button', { name: 'Lock' })).toBeVisible();
    expect(problems).toEqual([]);
  });

  test('open an agent, read its report, and leave an instruction', async ({ page, problems }) => {
    await quiet(page);
    await page.addInitScript((k) => sessionStorage.setItem('gg-admin-key', k), KEY);
    const calls = await fake(page);
    await page.goto('/control');
    await page.locator('[data-agent="growth-lead"]').click();
    const detail = page.locator('#detail');
    await expect(detail).toBeVisible();
    await expect(detail).toContainText('Share card needs your yes.');
    await expect(detail).toContainText('Players up 18%');
    await expect(detail).toContainText('Build the streak chip.');
    await detail.getByRole('textbox').fill('Try a shorter share text.');
    await detail.getByRole('button', { name: 'Send instruction' }).click();
    await expect(detail).toContainText('Try a shorter share text.');
    const order = calls.find((c) => c.action === 'order');
    expect(order?.body).toEqual({ agent: 'growth-lead', text: 'Try a shorter share text.' });
    expect(order?.headers['x-admin-key']).toBe(KEY);
    // Planned agents explain they are not built yet and take no instructions.
    await page.locator('[data-agent="seo"]').click();
    await expect(page.locator('#detail')).toContainText(/not built yet/i);
    await expect(page.locator('#detail textarea')).toHaveCount(0);
    expect(problems).toEqual([]);
  });

  test('ask the assistant; a proposed instruction is only sent after tapping Send', async ({ page, problems }) => {
    await quiet(page);
    await page.addInitScript((k) => sessionStorage.setItem('gg-admin-key', k), KEY);
    const calls = await fake(page);
    await page.goto('/control');
    await page.locator('#say').fill('How did we do this week?');
    await page.locator('#say').press('Enter');
    await expect(page.locator('.ctl-assistant .ctl-text')).toContainText('99 people finished a game');
    const card = page.locator('.ctl-proposal');
    await expect(card).toContainText('Check every game on iPhone');
    expect(calls.filter((c) => c.action === 'order')).toHaveLength(0);
    const ask = calls.find((c) => c.action === 'ask');
    expect(ask?.body).toEqual({ messages: [{ role: 'user', text: 'How did we do this week?' }] });
    await card.getByRole('button', { name: 'Send' }).click();
    await expect(card).toContainText('Sent.');
    expect(calls.find((c) => c.action === 'order')?.body).toEqual({ agent: 'qa-reviewer', text: 'Check every game on iPhone and report anything broken.' });
    // The conversation survives a reload in the same tab.
    await page.reload();
    await expect(page.locator('.ctl-assistant .ctl-text')).toContainText('99 people finished a game');
    expect(problems).toEqual([]);
  });

  test('a suggested question works with one tap', async ({ page }) => {
    await quiet(page);
    await page.addInitScript((k) => sessionStorage.setItem('gg-admin-key', k), KEY);
    await fake(page);
    await page.goto('/control');
    await page.getByRole('button', { name: 'How did we do this week?' }).click();
    await expect(page.locator('.ctl-user')).toHaveText('How did we do this week?');
    await expect(page.locator('.ctl-proposal')).toBeVisible();
  });

  test('without speech recognition the mic explains how to type or dictate instead', async ({ page, problems }) => {
    await quiet(page);
    await page.addInitScript((k) => {
      sessionStorage.setItem('gg-admin-key', k);
      const w = window as unknown as Record<string, unknown>;
      delete w.SpeechRecognition;
      delete w.webkitSpeechRecognition;
    }, KEY);
    await fake(page);
    await page.goto('/control');
    await page.locator('#mic').click();
    await expect(page.locator('.ctl-msg.ctl-note')).toContainText(/can't listen/i);
    await expect(page.locator('#say')).toBeFocused();
    expect(problems).toEqual([]);
  });

  test('Lock signs out and forgets the key and the conversation', async ({ page }) => {
    await quiet(page);
    await page.addInitScript((k) => sessionStorage.setItem('gg-admin-key', k), KEY);
    await fake(page);
    await page.goto('/control');
    await page.locator('#say').fill('How did we do this week?');
    await page.locator('#say').press('Enter');
    await expect(page.locator('.ctl-proposal')).toBeVisible();
    await page.getByRole('button', { name: 'Lock' }).click();
    await expect(page.locator('#login')).toBeVisible();
    await expect(page.locator('#room')).toBeHidden();
    expect(await page.evaluate(() => sessionStorage.getItem('gg-admin-key'))).toBeNull();
    expect(await page.evaluate(() => sessionStorage.getItem('gg-control-convo'))).toBeNull();
    await page.getByLabel(/admin key/i).fill(KEY);
    await page.getByRole('button', { name: /open/i }).click();
    await expect(page.locator('.ctl-empty')).toBeVisible();
    await expect(page.locator('.ctl-user')).toHaveCount(0);
  });

  test('an outage does not open the room, it says Control could not be reached', async ({ page }) => {
    await quiet(page);
    await page.addInitScript((k) => sessionStorage.setItem('gg-admin-key', k), KEY);
    await fake(page);
    await page.route('**/api/agents?a=team', (r) => r.fulfill({ status: 503, json: { error: 'Storage is not connected yet.' } }));
    await page.goto('/control');
    await expect(page.locator('#login-error')).toHaveText('Storage is not connected yet.');
    await expect(page.locator('#room')).toBeHidden();
  });

  test('fits the screen with no sideways scroll', async ({ page }) => {
    await quiet(page);
    await page.addInitScript((k) => sessionStorage.setItem('gg-admin-key', k), KEY);
    await fake(page);
    await page.goto('/control');
    await expect(page.locator('.ctl-station').first()).toBeVisible();
    await expectNoSidewaysScroll(page);
    await page.locator('#say').fill('How did we do this week?');
    await page.locator('#say').press('Enter');
    await expect(page.locator('.ctl-proposal')).toBeVisible();
    await expectNoSidewaysScroll(page);
    // A long link wraps instead of pushing the chat sideways.
    await page.locator('#say').fill(`Look at https://playtrotle.com/?src=reddit&c=${'r-geography-'.repeat(12)}1215`);
    await page.locator('#say').press('Enter');
    await expect(page.locator('.ctl-user')).toHaveCount(2);
    const log = await page.locator('#log').evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
    expect(log.scroll, 'chat scrolls sideways').toBeLessThanOrEqual(log.client + 1);
    await expectNoSidewaysScroll(page);
  });

  test('agents can check in, read their instructions and mark them done', async ({ page, problems }) => {
    const calls = await fake(page);
    await page.goto('/control?checkin');
    await expect(page.locator('#checkin')).toBeVisible();
    await expect(page.locator('#login')).toBeHidden();
    await page.getByLabel(/agent key/i).fill('agent-key-123');
    await page.locator('#ci-agent').selectOption('duet');
    await page.locator('#ci-state').selectOption('warn');
    await page.getByLabel(/summary/i).fill('Two pitches need your yes.');
    await page.getByRole('button', { name: /send report/i }).click();
    await expect(page.locator('#ci-msg')).toContainText('Report sent');
    const status = calls.find((c) => c.action === 'status');
    expect(status?.body).toMatchObject({ agent: 'duet', state: 'warn', summary: 'Two pitches need your yes.' });
    expect(status?.headers['x-agent-key']).toBe('agent-key-123');
    expect(status?.headers['x-admin-key']).toBeUndefined();
    await page.getByRole('button', { name: /instructions/i }).click();
    await expect(page.locator('#ci-orders')).toContainText('Pitch the classroom page.');
    await page.getByRole('button', { name: 'Mark done' }).click();
    await expect.poll(() => calls.find((c) => c.action === 'done')?.body).toEqual({ agent: 'duet', id: 'o9' });
    expect(problems).toEqual([]);
  });
});
