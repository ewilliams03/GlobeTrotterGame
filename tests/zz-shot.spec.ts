import { test } from '@playwright/test';
// Scratch screenshots for design review (not part of the suite; skipped unless SHOTS is set).
const SP = process.env.SHOTS ?? '';
const PAGES = (process.env.SHOT_PAGES ?? '/,/games/rank-the-world,/games/mystery-passport').split(',');
for (const p of PAGES) {
  test(`shot ${p}`, async ({ page }, info) => {
    test.skip(!SP);
    await page.goto(p);
    await page.waitForTimeout(1200);
    const name = `${info.project.name}${p === '/' ? '_home' : p.replace(/\//g, '_')}`;
    await page.screenshot({ path: `${SP}/${name}.png` });
    if (process.env.SHOT_FULL) await page.screenshot({ path: `${SP}/${name}-full.png`, fullPage: true });
  });
}
