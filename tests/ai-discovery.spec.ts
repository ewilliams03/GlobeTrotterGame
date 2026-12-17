// What search engines and AI assistants read about Trotle: a real gameplay screenshot and link
// preview for every game, the About page's questions and answers, and the app manifest's screenshots.
// (Structured data and llms.txt are only written when SITE_URL is set; `npm run seo-check` covers those.)
import { test, expect, GAMES } from './helpers';

test('every game has a gameplay screenshot and a 1200x630 link preview', async ({ request }) => {
  for (const id of ['home', ...GAMES]) {
    const shot = await request.get(`/screenshots/${id}.png`);
    expect(shot.status(), `/screenshots/${id}.png`).toBe(200);
    expect(shot.headers()['content-type']).toContain('image/png');
  }
  for (const id of GAMES) {
    const og = await request.get(`/og/${id}.png`);
    expect(og.status(), `/og/${id}.png`).toBe(200);
    const png = await og.body();
    // PNG header: width and height are big-endian at bytes 16 and 20.
    expect([png.readUInt32BE(16), png.readUInt32BE(20)], `/og/${id}.png size`).toEqual([1200, 630]);
  }
});

test('the About page answers the questions people ask', async ({ page, problems }) => {
  await page.goto('/about');
  const faq = page.locator('#faq');
  await expect(faq.getByRole('heading', { level: 2 })).toHaveText('Questions people ask');
  await expect(faq.locator('h3')).toHaveCount(7);
  await expect(faq).toContainText('45 seconds');
  await expect(faq.locator('a[href^="/games/"]')).toHaveCount(10);
  expect(problems).toEqual([]);
});

test('the app manifest lists screenshots that exist', async ({ request }) => {
  const manifest = await (await request.get('/manifest.webmanifest')).json();
  expect(manifest.screenshots.length).toBeGreaterThan(0);
  for (const s of manifest.screenshots) expect((await request.get(s.src)).status(), s.src).toBe(200);
});
