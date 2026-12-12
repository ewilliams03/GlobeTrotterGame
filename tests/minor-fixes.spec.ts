// Small fixes from content/quality/minor-fixes.md, each kept fixed by a test here.
import { test, expect } from './helpers';

test('Flag Forge tool tabs are full tabs on phones and plain groups on laptops', async ({ page, problems }) => {
  await page.goto('/games/flag-forge');
  const tabs = page.locator('#tool-tabs [role="tab"]');
  await expect(tabs).toHaveCount(3);
  const phone = await page.locator('#tool-tabs').isVisible();
  for (const name of ['layout', 'colours', 'symbol']) {
    const tab = page.locator(`#tab-${name}`);
    const panel = page.locator(`#tool-${name}`);
    await expect(tab).toHaveAttribute('aria-controls', `tool-${name}`);
    if (phone) {
      await expect(panel).toHaveAttribute('role', 'tabpanel');
      await expect(panel).toHaveAttribute('aria-labelledby', `tab-${name}`);
    } else {
      // All three tools are on screen at once, so they are not announced as tab panels.
      await expect(panel).not.toHaveAttribute('role', 'tabpanel');
    }
  }
  if (phone) {
    // One tab stop: only the selected tab is in the Tab order, and arrows move the selection.
    await expect(page.locator('#tab-layout')).toHaveAttribute('tabindex', '0');
    await expect(page.locator('#tab-colours')).toHaveAttribute('tabindex', '-1');
    await page.locator('#tab-layout').focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#tab-colours')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#tab-colours')).toHaveAttribute('tabindex', '0');
    await expect(page.locator('#tab-colours')).toBeFocused();
    await expect(page.locator('#tool-colours')).toBeVisible();
    await expect(page.locator('#tool-layout')).toBeHidden();
  }
  expect(problems).toEqual([]);
});

test('How to play still opens and closes where dialog.showModal() is missing', async ({ page, problems }) => {
  await page.addInitScript(() => {
    // As on iPhones before iOS 15.4.
    delete (HTMLDialogElement.prototype as Partial<HTMLDialogElement>).showModal;
  });
  await page.goto('/games/flag-forge');
  const sheet = page.locator('dialog.howto-sheet');
  await expect(sheet).toBeHidden();
  await page.locator('.game-help').click();
  await expect(sheet).toBeVisible();
  await expect(sheet.locator('h2')).toHaveText('How to play');
  await sheet.locator('.gsheet-close').click();
  await expect(sheet).toBeHidden();
  // Let's play and Escape close it too.
  await page.locator('.game-help').click();
  await expect(sheet).toBeVisible();
  await sheet.locator('.gsheet-go').click();
  await expect(sheet).toBeHidden();
  // A tap outside the sheet closes it and never reaches the game underneath.
  await page.locator('.game-help').click();
  await expect(sheet).toBeVisible();
  const before = await page.locator('#tools').getAttribute('data-tab');
  const box = await page.locator('#tool-tabs').isVisible() ? await page.locator('#tab-symbol').boundingBox() : null;
  if (box) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  else await page.mouse.click(5, 5);
  await expect(sheet).toBeHidden();
  await expect(page.locator('#tools')).toHaveAttribute('data-tab', before ?? 'layout');
  // Opened from the keyboard, Escape closes it and hands focus back to the button.
  await page.locator('.game-help').focus();
  await page.keyboard.press('Enter');
  await expect(sheet).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(page.locator('.game-help')).toBeFocused();
  expect(problems).toEqual([]);
});
