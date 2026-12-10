// Every page opens cleanly on a laptop and an iPhone: no crashes or console errors, no missing
// files or images, nothing wider than the screen, and the main heading is showing.
import { test, expect, PAGES, expectNoSidewaysScroll, expectNoBrokenImages } from './helpers';

for (const path of PAGES) {
  test(`${path} opens cleanly`, async ({ page, problems }) => {
    const res = await page.goto(path);
    expect(res?.status(), 'HTTP status').toBeLessThan(400);
    await expect(page.locator('h1').first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expectNoSidewaysScroll(page);
    await expectNoBrokenImages(page);
    expect(problems).toEqual([]);
  });
}

test('unknown pages get the 404 page', async ({ page }) => {
  const res = await page.goto('/this-page-does-not-exist');
  expect(res?.status()).toBe(404);
  // Only Vercel serves the custom 404 page; the local preview sends a bare 404.
  if (process.env.BASE_URL) await expect(page.locator('h1').first()).toHaveText('Wrong turn.');
});

test('home page lists all nine games', async ({ page, problems }) => {
  await page.goto('/');
  await expect(page.locator('a.route-link')).toHaveCount(9);
  for (const link of await page.locator('a.route-link').all()) await expect(link).toHaveAttribute('href', /^\/games\/[a-z-]+$/);
  expect(problems).toEqual([]);
});
